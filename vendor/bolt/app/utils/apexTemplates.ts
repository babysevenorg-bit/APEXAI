/*
 * Apex-owned starter templates.
 *
 * The vendored workbench used to download `blueberry-llm/*` repositories at
 * generation time. Several were pinned to older framework majors, and a blocked
 * or rate-limited GitHub request silently changed the starting project. Apex
 * now ships text-only, locally versioned scaffolds so files exist before the
 * model starts the build and the stack is reproducible offline.
 */
import { APEX_EXPO_MARKETPLACE_TEMPLATES } from './apexExpoMarketplaceTemplates';
import type { ApexTemplateFile } from './expoTemplate';
import { APEX_EXPO_TEMPLATE_FILES } from './expoTemplate';
import { APEX_DESIGN_MD } from '~/lib/common/apexRulebook';

const V = {
  vite: '^8.4.0',
  vite7Compatible: '^7.3.8',
  vite6Compatible: '^6.4.6',
  react: '^19.3.1',
  react18Compatible: '^18.3.1',
  reactTypes: '^19.3.3',
  reactDomTypes: '^19.3.0',
  react18Types: '^18.3.32',
  reactDom18Types: '^18.3.7',
  pluginReact: '^6.3.0',
  typescriptCompatible: '~6.0.3',
  typescriptRemixCompatible: '^5.9.3',
  astro: '^7.4.13',
  astroCheck: '^0.9.12',
  next: '^16.4.6',
  tailwind: '^4.3.5',
  tailwindPostcss: '^4.3.5',
  tailwindVite: '^4.3.5',
  radixSlot: '^1.5.0',
  cva: '^0.7.1',
  clsx: '^2.1.1',
  tailwindMerge: '^3.7.1',
  lucide: '^1.82.0',
  qwik: '^1.20.4',
  qwikCity: '^1.20.4',
  viteTsconfigPaths: '^6.1.1',
  remix: '^2.17.5',
  slidev: '^53.2.0',
  slidevTheme: '^0.25.0',
  svelte: '^5.59.2',
  svelteKit: '^3.4.1',
  svelteAdapterAuto: '^9.0.0',
  sveltePlugin: '^7.3.2',
  svelteCheck: '^4.7.8',
  vue: '^3.5.46',
  vuePlugin: '^6.0.11',
  vueTsc: '^3.3.14',
  angular: '^22.3.0',
  angularBuild: '^22.3.0',
  angularCli: '^22.3.0',
  rxjs: '^7.8.2',
  tslib: '^2.9.1',
  zone: '^0.16.3',
  solid: '^1.9.20',
  solidPlugin: '^2.11.17',
} as const;

const APEX_TEMPLATE_PROMPT = `Apex created these starter files before generation began. Treat them as real files in the active project.

Read the relevant files first, preserve the chosen framework and dependency versions, and implement the user's original request on top of this scaffold. Do not recreate the same scaffold, switch stacks, or replace a working setup unless the user asks. When a starter component is only a placeholder, replace it with the requested feature. Keep the project runnable with the existing dev script.`;

const file = (path: string, content: string): ApexTemplateFile => ({
  name: path.split('/').pop() || path,
  path,
  content,
});

const json = (value: Record<string, unknown>) => `${JSON.stringify(value, null, 2)}\n`;

const withApexInstructions = (files: ApexTemplateFile[], focus: string): ApexTemplateFile[] => {
  const existingPrompt = files.find((item) => item.path === '.bolt/prompt')?.content;
  const existingGitignore = files.find((item) => item.path === '.gitignore')?.content;

  return [
    ...files.filter((item) => !['.bolt/prompt', '.gitignore', 'DESIGN.md'].includes(item.path)),
    file(
      '.bolt/prompt',
      [
        APEX_TEMPLATE_PROMPT,
        'The Apex Design + Engineering Rulebook is in DESIGN.md at the project root. Read it before changing UI or data code and keep it current when tokens change.',
        existingPrompt ? `Starter-specific rules:\n${existingPrompt.trim()}` : '',
        `Starter focus: ${focus}`,
      ]
        .filter(Boolean)
        .join('\n\n') + '\n',
    ),
    file('DESIGN.md', APEX_DESIGN_MD),
    file('.gitignore', existingGitignore ?? 'node_modules\ndist\nbuild\n.env\n.env.local\n.DS_Store\n'),
  ];
};

const reactTsFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-react-app',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite --host',
          build: 'tsc --noEmit && vite build',
          preview: 'vite preview --host',
          typecheck: 'tsc --noEmit',
        },
        dependencies: { react: V.react, 'react-dom': V.react },
        devDependencies: {
          '@types/react': V.reactTypes,
          '@types/react-dom': V.reactDomTypes,
          '@vitejs/plugin-react': V.pluginReact,
          typescript: V.typescriptCompatible,
          vite: V.vite,
        },
      }),
    ),
    file(
      'index.html',
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Apex App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
    ),
    file(
      'tsconfig.json',
      json({
        compilerOptions: {
          target: 'ES2022',
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'react-jsx',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          isolatedModules: true,
          types: ['vite/client'],
        },
        include: ['src', 'vite.config.ts'],
      }),
    ),
    file(
      'vite.config.ts',
      `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({ plugins: [react()] });
`,
    ),
    file(
      'src/main.tsx',
      `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`,
    ),
    file(
      'src/App.tsx',
      `export default function App() {
  return (
    <main className="shell">
      <p className="eyebrow">APEX · SPYRO COMPANIES</p>
      <h1>Build something great.</h1>
      <p>Replace this placeholder with the app you asked Apex to build.</p>
    </main>
  );
}
`,
    ),
    file(
      'src/index.css',
      `:root {
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
  color: #e8ecff;
  background: #0b1020;
}

* { box-sizing: border-box; }

body { margin: 0; min-width: 320px; min-height: 100vh; }

.shell {
  min-height: 100vh;
  display: grid;
  place-content: center;
  gap: 12px;
  padding: 32px;
  text-align: center;
}

.eyebrow { color: #8aa0ff; font-size: 12px; font-weight: 700; letter-spacing: 0.16em; }
h1 { margin: 0; font-size: clamp(2rem, 6vw, 4rem); }
p { margin: 0; color: #c7d0e8; }
`,
    ),
  ],
  'React 19 + Vite 8 + TypeScript. Implement the requested web app in src/.',
);

const shadcnUtils = `import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
`;

const shadcnButton = `import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-indigo-500 text-white hover:bg-indigo-400',
        outline: 'border border-white/20 bg-transparent text-white hover:bg-white/10',
      },
      size: { default: 'h-10 px-4', sm: 'h-8 px-3', lg: 'h-12 px-6' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
  },
);
Button.displayName = 'Button';
`;

const viteShadcnFiles = withApexInstructions(
  [
    ...reactTsFiles
      .filter((f) => f.path !== '.bolt/prompt' && f.path !== '.gitignore')
      .map((f) => {
        if (f.path === 'package.json') {
          const pkg = JSON.parse(f.content) as Record<string, any>;
          pkg.name = 'apex-vite-shadcn';
          pkg.dependencies = {
            ...pkg.dependencies,
            '@radix-ui/react-slot': V.radixSlot,
            'class-variance-authority': V.cva,
            clsx: V.clsx,
            'lucide-react': V.lucide,
            'tailwind-merge': V.tailwindMerge,
          };
          pkg.devDependencies = {
            ...pkg.devDependencies,
            '@tailwindcss/vite': V.tailwindVite,
            tailwindcss: V.tailwind,
          };

          return file(f.path, json(pkg));
        }

        if (f.path === 'vite.config.ts') {
          return file(
            f.path,
            `import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [react(), tailwindcss()] });
`,
          );
        }

        if (f.path === 'src/index.css') {
          return file(f.path, '@import "tailwindcss";\n');
        }

        return f;
      }),
    file('components.json', json({ style: 'new-york', rsc: false, tsx: true, tailwind: { css: 'src/index.css' } })),
    file('src/lib/utils.ts', shadcnUtils),
    file('src/components/ui/button.tsx', shadcnButton),
  ],
  'React 19 + Vite 8 + Tailwind 4 + shadcn/ui. Replace the placeholder page in src/App.tsx.',
);

const astroFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-astro-app',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'astro dev --host',
          build: 'astro build',
          preview: 'astro preview --host',
          check: 'astro check',
        },
        dependencies: { astro: V.astro },
        devDependencies: { '@astrojs/check': V.astroCheck, typescript: V.typescriptCompatible },
      }),
    ),
    file('astro.config.mjs', `import { defineConfig } from 'astro/config';\n\nexport default defineConfig({});\n`),
    file(
      'tsconfig.json',
      json({ extends: 'astro/tsconfigs/strict', include: ['.astro/types.d.ts', '**/*'], exclude: ['dist'] }),
    ),
    file(
      'src/pages/index.astro',
      `---
const title = 'Apex App';
---

<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>{title}</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-content: center; background: #0b1020; color: #e8ecff; font-family: system-ui, sans-serif; text-align: center; }
      .eyebrow { color: #8aa0ff; font-size: 12px; letter-spacing: .16em; }
      h1 { font-size: clamp(2rem, 6vw, 4rem); margin: 12px 0; }
      p { color: #c7d0e8; margin: 0; }
    </style>
  </head>
  <body>
    <main>
      <p class="eyebrow">APEX · SPYRO COMPANIES</p>
      <h1>Build something great.</h1>
      <p>Replace this Astro page with the requested site.</p>
    </main>
  </body>
</html>
`,
    ),
  ],
  'Astro 7. Build pages under src/pages/.',
);

const nextFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-nextjs-app',
        version: '0.0.0',
        private: true,
        scripts: { dev: 'next dev', build: 'next build', start: 'next start' },
        dependencies: {
          next: V.next,
          react: V.react,
          'react-dom': V.react,
          '@radix-ui/react-slot': V.radixSlot,
          'class-variance-authority': V.cva,
          clsx: V.clsx,
          'lucide-react': V.lucide,
          'tailwind-merge': V.tailwindMerge,
        },
        devDependencies: {
          '@tailwindcss/postcss': V.tailwindPostcss,
          '@types/node': '^26.6.11',
          '@types/react': V.reactTypes,
          '@types/react-dom': V.reactDomTypes,
          tailwindcss: V.tailwind,
          typescript: V.typescriptCompatible,
        },
      }),
    ),
    file(
      'next.config.ts',
      `import type { NextConfig } from 'next';\n\nconst config: NextConfig = {};\n\nexport default config;\n`,
    ),
    file('postcss.config.mjs', `export default { plugins: { '@tailwindcss/postcss': {} } };\n`),
    file(
      'tsconfig.json',
      json({
        compilerOptions: {
          target: 'ES2022',
          lib: ['dom', 'dom.iterable', 'esnext'],
          allowJs: true,
          skipLibCheck: true,
          strict: true,
          noEmit: true,
          esModuleInterop: true,
          module: 'esnext',
          moduleResolution: 'bundler',
          resolveJsonModule: true,
          isolatedModules: true,
          jsx: 'preserve',
          incremental: true,
          plugins: [{ name: 'next' }],
          paths: { '@/*': ['./*'] },
        },
        include: ['next-env.d.ts', '**/*.ts', '**/*.tsx', '.next/types/**/*.ts'],
        exclude: ['node_modules'],
      }),
    ),
    file('app/globals.css', '@import "tailwindcss";\n'),
    file(
      'app/layout.tsx',
      `import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Apex App', description: 'Built with Apex' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`,
    ),
    file(
      'app/page.tsx',
      `export default function Home() {
  return (
    <main className="grid min-h-screen place-content-center bg-slate-950 px-8 text-center text-slate-100">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-300">Apex · Spyro Companies</p>
      <h1 className="mt-3 text-4xl font-bold sm:text-6xl">Build something great.</h1>
      <p className="mt-3 text-slate-300">Replace this page with the requested app.</p>
    </main>
  );
}
`,
    ),
    file('components.json', json({ style: 'new-york', rsc: true, tsx: true, tailwind: { css: 'app/globals.css' } })),
    file('lib/utils.ts', shadcnUtils),
    file('components/ui/button.tsx', shadcnButton.replace("'../../lib/utils'", "'@/lib/utils'")),
  ],
  'Next.js 16 App Router + Tailwind 4 + shadcn/ui. Implement the request in app/.',
);

const qwikFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-qwik-app',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite --host',
          build: 'vite build',
          preview: 'vite preview --host',
          typecheck: 'tsc --noEmit',
        },
        dependencies: { '@builder.io/qwik': V.qwik, '@builder.io/qwik-city': V.qwikCity },
        devDependencies: {
          typescript: V.typescriptCompatible,
          vite: V.vite7Compatible,
          'vite-tsconfig-paths': V.viteTsconfigPaths,
        },
      }),
    ),
    file(
      'vite.config.ts',
      `import { defineConfig } from 'vite';
import { qwikCity } from '@builder.io/qwik-city/vite';
import { qwikVite } from '@builder.io/qwik/optimizer';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({ plugins: [qwikCity(), qwikVite(), tsconfigPaths()] });
`,
    ),
    file(
      'tsconfig.json',
      json({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          strict: true,
          noEmit: true,
          jsx: 'preserve',
          jsxImportSource: '@builder.io/qwik',
          types: ['@builder.io/qwik-city/vite', 'vite/client'],
        },
        include: ['src', 'vite.config.ts'],
      }),
    ),
    file(
      'src/root.tsx',
      `import { component$, useStyles$ } from '@builder.io/qwik';
import { Link, useLocation } from '@builder.io/qwik-city';
import globalStyles from './global.css?inline';

export default component$(() => {
  useStyles$(globalStyles);
  const location = useLocation();

  return (
    <main>
      <nav aria-label="Primary">
        <Link href="/">Home</Link>
        <span> / {location.url.pathname}</span>
      </nav>
      <section>
        <p class="eyebrow">APEX · SPYRO COMPANIES</p>
        <h1>Build something great.</h1>
        <p>Replace this Qwik route with the requested app.</p>
      </section>
    </main>
  );
});
`,
    ),
    file(
      'src/routes/index.tsx',
      `import { component$ } from '@builder.io/qwik';

export default component$(() => <h2>Home</h2>);
`,
    ),
    file(
      'src/global.css',
      `body { margin: 0; min-height: 100vh; background: #0b1020; color: #e8ecff; font-family: system-ui, sans-serif; }
main { max-width: 960px; margin: auto; padding: 32px; }
nav { display: flex; gap: 8px; color: #8aa0ff; }
section { display: grid; place-content: center; min-height: 60vh; text-align: center; }
.eyebrow { color: #8aa0ff; font-size: 12px; letter-spacing: .16em; }
`,
    ),
  ],
  'Qwik City 1.20 + Vite 7. Add routes under src/routes/.',
);

const remixFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-remix-app',
        version: '0.0.0',
        private: true,
        type: 'module',
        sideEffects: false,
        scripts: {
          dev: 'remix vite:dev --host',
          build: 'remix vite:build',
          start: 'remix-serve ./build/server/index.js',
          typecheck: 'tsc --noEmit',
        },
        dependencies: {
          '@remix-run/node': V.remix,
          '@remix-run/react': V.remix,
          '@remix-run/serve': V.remix,
          react: V.react18Compatible,
          'react-dom': V.react18Compatible,
        },
        devDependencies: {
          '@remix-run/dev': V.remix,
          '@types/react': V.react18Types,
          '@types/react-dom': V.reactDom18Types,
          typescript: V.typescriptRemixCompatible,
          vite: V.vite6Compatible,
        },
      }),
    ),
    file(
      'vite.config.ts',
      `import { vitePlugin as remix } from '@remix-run/dev';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [remix()] });
`,
    ),
    file(
      'tsconfig.json',
      json({
        compilerOptions: {
          target: 'ES2022',
          lib: ['DOM', 'DOM.Iterable', 'ES2022'],
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'react-jsx',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: ['@remix-run/node'],
        },
        include: ['app', 'vite.config.ts'],
      }),
    ),
    file(
      'app/root.tsx',
      `import { Links, Meta, Outlet, Scripts, ScrollRestoration } from '@remix-run/react';

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body style={{ margin: 0, minHeight: '100vh', background: '#0b1020', color: '#e8ecff', fontFamily: 'system-ui' }}>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}
`,
    ),
    file(
      'app/routes/_index.tsx',
      `export default function Index() {
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', textAlign: 'center', padding: 32 }}>
      <p style={{ color: '#8aa0ff', fontSize: 12, letterSpacing: '.16em' }}>APEX · SPYRO COMPANIES</p>
      <h1 style={{ margin: 0 }}>Build something great.</h1>
      <p style={{ color: '#c7d0e8' }}>Replace this Remix route with the requested app.</p>
    </main>
  );
}
`,
    ),
  ],
  'Remix 2 + Vite 6 + React 18. Implement routes in app/routes/.',
);

const slidevFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-slidev',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'slidev',
          build: 'slidev build',
          export: 'slidev export',
        },
        dependencies: { '@slidev/cli': V.slidev, '@slidev/theme-default': V.slidevTheme },
      }),
    ),
    file(
      'slides.md',
      `---
theme: default
title: Apex Presentation
---

# Build something great.

Apex created this Slidev deck before generation began.

---

# Your turn

Replace these slides with the requested presentation.
`,
    ),
  ],
  'Slidev 53. Write presentation slides in slides.md.',
);

const svelteFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-sveltekit-app',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite dev --host',
          build: 'vite build',
          preview: 'vite preview --host',
          check: 'svelte-kit sync && svelte-check --tsconfig ./tsconfig.json',
        },
        devDependencies: {
          '@sveltejs/adapter-auto': V.svelteAdapterAuto,
          '@sveltejs/kit': V.svelteKit,
          '@sveltejs/vite-plugin-svelte': V.sveltePlugin,
          svelte: V.svelte,
          'svelte-check': V.svelteCheck,
          typescript: V.typescriptCompatible,
          vite: V.vite,
        },
      }),
    ),
    file(
      'vite.config.ts',
      `import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [sveltekit({ adapter: adapter() })] });
`,
    ),
    file(
      'tsconfig.json',
      json({
        extends: '$app/tsconfig',
        include: ['src', 'test', '*'],
        exclude: ['src/service-worker'],
      }),
    ),
    file(
      'src/app.html',
      `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    %sveltekit.head%\n  </head>\n  <body data-sveltekit-preload-data="hover">\n    <div style="display: contents">%sveltekit.body%</div>\n  </body>\n</html>\n`,
    ),
    file('src/app.d.ts', `declare global {\n  namespace App {}\n}\n\nexport {};\n`),
    file(
      'src/routes/+page.svelte',
      `<svelte:head>
  <title>Apex App</title>
</svelte:head>

<main>
  <p class="eyebrow">APEX · SPYRO COMPANIES</p>
  <h1>Build something great.</h1>
  <p>Replace this SvelteKit page with the requested app.</p>
</main>

<style>
  :global(body) { margin: 0; background: #0b1020; color: #e8ecff; font-family: system-ui, sans-serif; }
  main { min-height: 100vh; display: grid; place-content: center; text-align: center; padding: 32px; }
  .eyebrow { color: #8aa0ff; font-size: 12px; letter-spacing: .16em; }
  h1 { font-size: clamp(2rem, 6vw, 4rem); margin: 12px 0; }
  p:last-child { color: #c7d0e8; }
</style>
`,
    ),
  ],
  'SvelteKit 3 + Svelte 5. Implement pages in src/routes/.',
);

const vanillaViteFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-vanilla-vite',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: { dev: 'vite --host', build: 'vite build', preview: 'vite preview --host' },
        devDependencies: { vite: V.vite },
      }),
    ),
    file(
      'index.html',
      `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Apex App</title>\n    <link rel="stylesheet" href="/src/style.css" />\n  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.js"></script>\n  </body>\n</html>\n`,
    ),
    file('vite.config.js', `import { defineConfig } from 'vite';\n\nexport default defineConfig({});\n`),
    file(
      'src/main.js',
      `document.querySelector('#app').innerHTML = \`
  <main>
    <p class="eyebrow">APEX · SPYRO COMPANIES</p>
    <h1>Build something great.</h1>
    <p>Replace this page with the requested app.</p>
  </main>
\`;
`,
    ),
    file(
      'src/style.css',
      `body { margin: 0; min-height: 100vh; background: #0b1020; color: #e8ecff; font-family: system-ui, sans-serif; }
main { min-height: 100vh; display: grid; place-content: center; text-align: center; padding: 32px; }
.eyebrow { color: #8aa0ff; font-size: 12px; letter-spacing: .16em; }
h1 { font-size: clamp(2rem, 6vw, 4rem); margin: 12px 0; }
p:last-child { color: #c7d0e8; }
`,
    ),
  ],
  'Vanilla JavaScript + Vite 8. Implement the page with DOM APIs in src/.',
);

const viteTsFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-vite-ts',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite --host',
          build: 'tsc --noEmit && vite build',
          preview: 'vite preview --host',
          typecheck: 'tsc --noEmit',
        },
        devDependencies: { typescript: V.typescriptCompatible, vite: V.vite },
      }),
    ),
    file(
      'index.html',
      `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Apex App</title>\n    <link rel="stylesheet" href="/src/style.css" />\n  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`,
    ),
    file(
      'tsconfig.json',
      json({
        compilerOptions: {
          target: 'ES2022',
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          module: 'ESNext',
          moduleResolution: 'bundler',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
        },
        include: ['src', 'vite.config.ts'],
      }),
    ),
    file('vite.config.ts', `import { defineConfig } from 'vite';\n\nexport default defineConfig({});\n`),
    file(
      'src/main.ts',
      `const root = document.querySelector<HTMLDivElement>('#app');

if (root) {
  root.innerHTML = \`
    <main>
      <p class="eyebrow">APEX · SPYRO COMPANIES</p>
      <h1>Build something great.</h1>
      <p>Replace this page with the requested TypeScript app.</p>
    </main>
  \`;
}
`,
    ),
    file(
      'src/style.css',
      `body { margin: 0; min-height: 100vh; background: #0b1020; color: #e8ecff; font-family: system-ui, sans-serif; }
main { min-height: 100vh; display: grid; place-content: center; text-align: center; padding: 32px; }
.eyebrow { color: #8aa0ff; font-size: 12px; letter-spacing: .16em; }
h1 { font-size: clamp(2rem, 6vw, 4rem); margin: 12px 0; }
p:last-child { color: #c7d0e8; }
`,
    ),
  ],
  'TypeScript + Vite 8 with no UI framework. Keep the project dependency-light.',
);

const vueFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-vue-app',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite --host',
          build: 'vue-tsc --noEmit && vite build',
          preview: 'vite preview --host',
          typecheck: 'vue-tsc --noEmit',
        },
        dependencies: { vue: V.vue },
        devDependencies: {
          '@vitejs/plugin-vue': V.vuePlugin,
          typescript: V.typescriptCompatible,
          vite: V.vite,
          'vue-tsc': V.vueTsc,
        },
      }),
    ),
    file(
      'index.html',
      `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Apex App</title>\n  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`,
    ),
    file(
      'vite.config.ts',
      `import vue from '@vitejs/plugin-vue';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({ plugins: [vue()] });\n`,
    ),
    file(
      'tsconfig.json',
      json({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          jsx: 'preserve',
          types: ['vite/client'],
        },
        include: ['src/**/*.ts', 'src/**/*.vue', 'vite.config.ts'],
      }),
    ),
    file(
      'src/main.ts',
      `import { createApp } from 'vue';
import App from './App.vue';
import './style.css';

createApp(App).mount('#app');
`,
    ),
    file(
      'src/App.vue',
      `<script setup lang="ts"></script>

<template>
  <main>
    <p class="eyebrow">APEX · SPYRO COMPANIES</p>
    <h1>Build something great.</h1>
    <p>Replace this Vue component with the requested app.</p>
  </main>
</template>

<style>
body { margin: 0; background: #0b1020; color: #e8ecff; font-family: system-ui, sans-serif; }
main { min-height: 100vh; display: grid; place-content: center; text-align: center; padding: 32px; }
.eyebrow { color: #8aa0ff; font-size: 12px; letter-spacing: .16em; }
h1 { font-size: clamp(2rem, 6vw, 4rem); margin: 12px 0; }
p:last-child { color: #c7d0e8; }
</style>
`,
    ),
    file('src/style.css', ''),
  ],
  'Vue 3 + Vite 8 + TypeScript. Replace src/App.vue with the requested UI.',
);

const angularFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-angular-app',
        version: '0.0.0',
        private: true,
        scripts: { dev: 'ng serve --host 0.0.0.0', build: 'ng build', start: 'ng serve --host 0.0.0.0' },
        dependencies: {
          '@angular/common': V.angular,
          '@angular/compiler': V.angular,
          '@angular/core': V.angular,
          '@angular/forms': V.angular,
          '@angular/platform-browser': V.angular,
          rxjs: V.rxjs,
          tslib: V.tslib,
          'zone.js': V.zone,
        },
        devDependencies: {
          '@angular/build': V.angularBuild,
          '@angular/cli': V.angularCli,
          '@angular/compiler-cli': V.angular,
          typescript: V.typescriptCompatible,
        },
      }),
    ),
    file(
      'angular.json',
      json({
        $schema: './node_modules/@angular/cli/lib/config/schema.json',
        version: 1,
        newProjectRoot: 'projects',
        projects: {
          app: {
            projectType: 'application',
            root: '',
            sourceRoot: 'src',
            architect: {
              build: {
                builder: '@angular/build:application',
                options: {
                  browser: 'src/main.ts',
                  index: 'src/index.html',
                  tsConfig: 'tsconfig.app.json',
                  outputPath: 'dist/apex-angular-app',
                },
              },
              serve: { builder: '@angular/build:dev-server', options: { buildTarget: 'app:build' } },
            },
          },
        },
      }),
    ),
    file(
      'tsconfig.json',
      json({
        compileOnSave: false,
        compilerOptions: {
          outDir: './dist/out-tsc',
          strict: true,
          noImplicitOverride: true,
          noPropertyAccessFromIndexSignature: true,
          noImplicitReturns: true,
          noFallthroughCasesInSwitch: true,
          skipLibCheck: true,
          esModuleInterop: true,
          sourceMap: true,
          declaration: false,
          experimentalDecorators: true,
          moduleResolution: 'bundler',
          importHelpers: true,
          target: 'ES2022',
          module: 'ES2022',
          lib: ['ES2022', 'dom'],
        },
        angularCompilerOptions: { enableI18nLegacyMessageIdFormat: false, strictInjectionParameters: true },
      }),
    ),
    file(
      'tsconfig.app.json',
      json({
        extends: './tsconfig.json',
        compilerOptions: { outDir: './out-tsc/app' },
        files: ['src/main.ts'],
        include: ['src/**/*.d.ts'],
      }),
    ),
    file(
      'src/index.html',
      `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <title>Apex App</title>\n    <base href="/" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n  </head>\n  <body>\n    <app-root></app-root>\n  </body>\n</html>\n`,
    ),
    file(
      'src/main.ts',
      `import { bootstrapApplication } from '@angular/platform-browser';
import { provideZoneChangeDetection } from '@angular/core';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, {
  providers: [provideZoneChangeDetection({ eventCoalescing: true })],
}).catch((error) => console.error(error));
`,
    ),
    file(
      'src/app/app.component.ts',
      `import { Component } from '@angular/core';

@Component({
  selector: 'app-root',
  standalone: true,
  template: \`
    <main>
      <p class="eyebrow">APEX · SPYRO COMPANIES</p>
      <h1>Build something great.</h1>
      <p>Replace this Angular component with the requested app.</p>
    </main>
  \`,
  styles: [
    \`
      body { margin: 0; background: #0b1020; color: #e8ecff; font-family: system-ui, sans-serif; }
      main { min-height: 100vh; display: grid; place-content: center; text-align: center; padding: 32px; }
      .eyebrow { color: #8aa0ff; font-size: 12px; letter-spacing: .16em; }
      h1 { font-size: clamp(2rem, 6vw, 4rem); margin: 12px 0; }
      p:last-child { color: #c7d0e8; }
    \`,
  ],
})
export class AppComponent {}
`,
    ),
  ],
  'Angular 22 standalone + TypeScript 6. Implement components under src/app/.',
);

const solidFiles = withApexInstructions(
  [
    file(
      'package.json',
      json({
        name: 'apex-solid-app',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: {
          dev: 'vite --host',
          build: 'tsc --noEmit && vite build',
          preview: 'vite preview --host',
          typecheck: 'tsc --noEmit',
        },
        dependencies: { 'solid-js': V.solid },
        devDependencies: {
          '@tailwindcss/vite': V.tailwindVite,
          tailwindcss: V.tailwind,
          typescript: V.typescriptCompatible,
          vite: V.vite,
          'vite-plugin-solid': V.solidPlugin,
        },
      }),
    ),
    file(
      'vite.config.ts',
      `import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({ plugins: [solid(), tailwindcss()] });
`,
    ),
    file(
      'tsconfig.json',
      json({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'preserve',
          jsxImportSource: 'solid-js',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: ['vite/client'],
        },
        include: ['src', 'vite.config.ts'],
      }),
    ),
    file(
      'index.html',
      `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Apex App</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/index.tsx"></script>\n  </body>\n</html>\n`,
    ),
    file(
      'src/index.tsx',
      `import { render } from 'solid-js/web';
import App from './App';
import './index.css';

render(() => <App />, document.getElementById('root')!);
`,
    ),
    file(
      'src/App.tsx',
      `export default function App() {
  return (
    <main class="grid min-h-screen place-content-center bg-slate-950 px-8 text-center text-slate-100">
      <p class="text-xs font-bold uppercase tracking-[0.2em] text-indigo-300">Apex · Spyro Companies</p>
      <h1 class="mt-3 text-4xl font-bold sm:text-6xl">Build something great.</h1>
      <p class="mt-3 text-slate-300">Replace this Solid component with the requested app.</p>
    </main>
  );
}
`,
    ),
    file('src/index.css', '@import "tailwindcss";\n'),
  ],
  'SolidJS 1.9 + Tailwind 4 + Vite 8. Replace src/App.tsx with the requested UI.',
);

/** Every user-facing starter now resolves to a local Apex-owned scaffold. */
export const APEX_LOCAL_TEMPLATES: Record<string, ApexTemplateFile[]> = {
  ...APEX_EXPO_MARKETPLACE_TEMPLATES,
  'local:apex-expo-sdk-58': withApexInstructions(
    APEX_EXPO_TEMPLATE_FILES,
    'Expo SDK 58 + Expo Router 58. Add screens under app/.',
  ),
  'local:apex-astro-7': astroFiles,
  'local:apex-nextjs-16-shadcn': nextFiles,
  'local:apex-vite-8-shadcn': viteShadcnFiles,
  'local:apex-qwik-1': qwikFiles,
  'local:apex-remix-2': remixFiles,
  'local:apex-slidev-53': slidevFiles,
  'local:apex-sveltekit-3': svelteFiles,
  'local:apex-vite-8-vanilla': vanillaViteFiles,
  'local:apex-vite-8-react-ts': reactTsFiles,
  'local:apex-vite-8-ts': viteTsFiles,
  'local:apex-vue-3': vueFiles,
  'local:apex-angular-22': angularFiles,
  'local:apex-solid-2-tailwind': solidFiles,
};

export const APEX_DEFAULT_LOCAL_TEMPLATE = 'local:apex-vite-8-react-ts';
