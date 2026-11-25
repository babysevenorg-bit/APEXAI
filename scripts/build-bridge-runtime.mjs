#!/usr/bin/env node

/**
 * Copy the Next.js standalone bridge into the vendored Electron app.
 *
 * The bridge is packaged without .env.local or any secret material. NVIDIA keys
 * are supplied at runtime by the environment or by the Electron first-run key
 * window and stay server-side.
 */

import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

const standaloneDir = path.join(root, 'apps', 'web', '.next', 'standalone');
const staticDir = path.join(root, 'apps', 'web', '.next', 'static');
const publicDir = path.join(root, 'apps', 'web', 'public');
const targetDir = path.join(root, 'vendor', 'bolt', 'resources', 'bridge');

const SECRET_LIKE = /(?:nvapi-[A-Za-z0-9_-]{20,}|sk-or-[A-Za-z0-9_-]{20,})/;
const SKIP_DIRS = new Set(['node_modules', '.cache']);
const SKIP_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.icns', '.woff', '.woff2',
  '.ttf', '.otf', '.mp4', '.webm', '.zip', '.gz', '.br', '.pdf', '.so', '.dylib', '.dll'
]);

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function assertNoSecret(dir) {
  const pending = [dir];

  while (pending.length > 0) {
    const current = pending.pop();
    const entries = await readdir(current, { withFileTypes: true });

    for (const entry of entries) {
      const full = path.join(current, entry.name);

      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          pending.push(full);
        }

        continue;
      }

      if (!entry.isFile() || SKIP_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        continue;
      }

      const info = await stat(full);

      if (info.size > 2_000_000) {
        continue;
      }

      const contents = await readFile(full, 'utf8').catch(() => '');

      if (SECRET_LIKE.test(contents)) {
        throw new Error(`Refusing to package bridge: secret-like string found in ${path.relative(root, full)}`);
      }
    }
  }
}

async function main() {
  if (!(await exists(standaloneDir))) {
    throw new Error('Missing apps/web/.next/standalone. Run `pnpm build` first.');
  }

  if (!(await exists(staticDir))) {
    throw new Error('Missing apps/web/.next/static. Run `pnpm build` first.');
  }

  await rm(targetDir, { recursive: true, force: true });
  await mkdir(path.dirname(targetDir), { recursive: true });
  await cp(standaloneDir, targetDir, { recursive: true });
  await cp(staticDir, path.join(targetDir, 'apps', 'web', '.next', 'static'), { recursive: true });

  if (await exists(publicDir)) {
    await cp(publicDir, path.join(targetDir, 'apps', 'web', 'public'), { recursive: true });
  }

  await assertNoSecret(targetDir);

  await writeFile(
    path.join(targetDir, 'APEX_RUNTIME.txt'),
    [
      'Apex bridge runtime (generated).',
      'Do not edit by hand. Do not place API keys in this directory.',
      `Generated: ${new Date().toISOString()}`,
      ''
    ].join('\n')
  );

  console.log(`Copied standalone Apex bridge to ${path.relative(root, targetDir)}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
