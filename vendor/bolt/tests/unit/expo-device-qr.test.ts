import { describe, expect, it } from 'vitest';
import type { FileMap } from '~/lib/stores/files';
import { isExpoProjectFiles, projectFilesForExpo } from '~/lib/runtime/expoDeviceQr';

const packageJson = JSON.stringify({
  name: 'apex-expo-app',
  dependencies: { expo: '~58.0.26', 'expo-router': '~58.0.32' },
});

describe('Expo device QR project files', () => {
  it('normalizes absolute workbench paths so the Expo project is recognized', () => {
    const files = projectFilesForExpo({
      '/home/project/package.json': { type: 'file', content: packageJson, isBinary: false },
      '/home/project/app/(tabs)/index.tsx': { type: 'file', content: 'export default function Home() {}', isBinary: false },
      '/home/project/README.md': { type: 'file', content: '# Apex', isBinary: false },
    } as FileMap);

    expect(files).toEqual({
      'package.json': packageJson,
      'app/(tabs)/index.tsx': 'export default function Home() {}',
      'README.md': '# Apex',
    });
    expect(isExpoProjectFiles(files)).toBe(true);
  });

  it('keeps already-relative project paths', () => {
    const files = projectFilesForExpo({
      'package.json': { type: 'file', content: packageJson, isBinary: false },
      './app/_layout.tsx': { type: 'file', content: 'export default function Layout() {}', isBinary: false },
    } as FileMap);

    expect(files).toEqual({
      'package.json': packageJson,
      'app/_layout.tsx': 'export default function Layout() {}',
    });
    expect(isExpoProjectFiles(files)).toBe(true);
  });

  it('ignores binary files and paths outside the workbench project', () => {
    const files = projectFilesForExpo({
      '/home/project/package.json': { type: 'file', content: packageJson, isBinary: false },
      '/home/project/icon.png': { type: 'file', content: 'YmluYXJ5', isBinary: true },
      '/tmp/package.json': { type: 'file', content: '{"dependencies":{"expo":"58"}}', isBinary: false },
      '/home/project/../package.json': { type: 'file', content: '{"dependencies":{"expo":"58"}}', isBinary: false },
    } as FileMap);

    expect(files).toEqual({ 'package.json': packageJson });
  });
});
