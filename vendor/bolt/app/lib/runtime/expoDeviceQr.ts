import type { FileMap } from '~/lib/stores/files';
import { expoUrlAtom } from '~/lib/stores/qrCodeStore';

const REQUEST_TIMEOUT_MS = 600_000;
const POLL_INTERVAL_MS = 1_000;

export interface ExpoDeviceStatus {
  phase: 'idle' | 'installing' | 'starting' | 'running' | 'error';
  expoUrl: string | null;
  error: string | null;
  logTail: string;
}

export function projectFilesForExpo(fileMap: FileMap): Record<string, string> {
  const files: Record<string, string> = {};

  for (const [filePath, entry] of Object.entries(fileMap)) {
    if (entry?.type === 'file' && !entry.isBinary) {
      files[filePath] = entry.content;
    }
  }

  return files;
}

export function isExpoProjectFiles(files: Record<string, string>): boolean {
  const packageJson = files['package.json'];

  if (!packageJson) {
    return false;
  }

  try {
    const parsed = JSON.parse(packageJson) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    return Boolean(
      parsed.dependencies?.expo ||
      parsed.devDependencies?.expo ||
      parsed.dependencies?.['expo-router'] ||
      parsed.devDependencies?.['expo-router'],
    );
  } catch {
    return false;
  }
}

/**
 * Ask packaged Apex to run the current project on the host machine, where Expo
 * can print a LAN exp:// URL that a phone can actually reach. The URL is stored
 * in the shared atom so BaseChat and Preview open the real QR modal.
 */
export async function startExpoDeviceQr(
  files: Record<string, string>,
  { signal }: { signal?: AbortSignal } = {},
): Promise<ExpoDeviceStatus> {
  if (!isExpoProjectFiles(files)) {
    throw new Error('The active project is not an Expo React Native project.');
  }

  const started = await fetch('/apex-api/expo/device', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ files }),
    signal,
  });

  if (!started.ok) {
    throw new Error('Apex could not start Expo device preview. Use the packaged Apex desktop app.');
  }

  const deadline = Date.now() + REQUEST_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (signal?.aborted) {
      throw signal.reason ?? new Error('Expo device preview was cancelled.');
    }

    const response = await fetch('/apex-api/expo/device/status', { signal });

    if (!response.ok) {
      throw new Error('Apex could not read Expo device preview status.');
    }

    const status = (await response.json()) as ExpoDeviceStatus;

    if (status.expoUrl) {
      expoUrlAtom.set(status.expoUrl);

      return status;
    }

    if (status.phase === 'error') {
      throw new Error(status.error || 'Expo device preview failed.');
    }

    await new Promise<void>((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  throw new Error('Timed out waiting for Expo to print a device URL. Check Apex Terminal for details.');
}
