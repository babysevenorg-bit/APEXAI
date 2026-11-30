import { resolve } from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: resolve('electron/main/index.ts'),
      formats: ['es'],
    },
    rollupOptions: {
      external: [
        'vite',
        'electron',
        ...[
          'electron-log',

          // electron-log uses fs internally
          'fs',
          'util',
        ],

        // Add all Node.js built-in modules as external
        'node:fs',
        'node:os',
        'node:path',
        'node:url',
        'node:util',
        'node:child_process',
        'node:crypto',
        'node:http',
        'node:stream',
        'node:events',
        'electron-store',
        '@react-router/node',
        'react-router',

        // "mime", // NOTE: don't enable. not working if it's external.
        'electron-updater',
      ],
      output: {
        dir: 'build/electron',
        entryFileNames: 'main/[name].mjs',
        format: 'esm',
      },
    },
    minify: false,
    emptyOutDir: false,
  },
});
