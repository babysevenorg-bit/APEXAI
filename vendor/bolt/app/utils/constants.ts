import { APEX_EXPO_MARKETPLACE_STARTERS } from './apexExpoMarketplaceTemplates';
import { LLMManager } from '~/lib/modules/llm/manager';
import type { Template } from '~/types/template';

export const WORK_DIR_NAME = 'project';
export const WORK_DIR = `/home/${WORK_DIR_NAME}`;
export const MODIFICATIONS_TAG_NAME = 'bolt_file_modifications';
export const MODEL_REGEX = /^\[Model: (.*?)\]\n\n/;
export const PROVIDER_REGEX = /\[Provider: (.*?)\]\n\n/;

// Apex local patch: allow the vendored workbench to boot on a verified free NIM.
export const DEFAULT_MODEL =
  (typeof import.meta.env.VITE_APEX_DEFAULT_MODEL === 'string' && import.meta.env.VITE_APEX_DEFAULT_MODEL.trim()) ||
  'claude-3-5-sonnet-latest';
export const PROMPT_COOKIE_KEY = 'cachedPrompt';
export const TOOL_EXECUTION_APPROVAL = {
  APPROVE: 'Yes, approved.',
  REJECT: 'No, rejected.',
} as const;
export const TOOL_NO_EXECUTE_FUNCTION = 'Error: No execute function found on tool';
export const TOOL_EXECUTION_DENIED = 'Error: User denied access to tool execution';
export const TOOL_EXECUTION_ERROR = 'Error: An error occured while calling tool';

const llmManager = LLMManager.getInstance(import.meta.env);

export const PROVIDER_LIST = llmManager.getAllProviders();
export const DEFAULT_PROVIDER = llmManager.getDefaultProvider();

export const providerBaseUrlEnvKeys: Record<string, { baseUrlKey?: string; apiTokenKey?: string }> = {};
PROVIDER_LIST.forEach((provider) => {
  providerBaseUrlEnvKeys[provider.name] = {
    baseUrlKey: provider.config.baseUrlKey,
    apiTokenKey: provider.config.apiTokenKey,
  };
});

// starter Templates

export const STARTER_TEMPLATES: Template[] = [
  ...APEX_EXPO_MARKETPLACE_STARTERS,
  {
    name: 'Expo App',
    label: 'Expo App',
    description: 'Apex Expo SDK 58 + Expo Router starter for cross-platform mobile apps',
    githubRepo: 'local:apex-expo-sdk-58',
    tags: ['mobile', 'expo', 'mobile-app', 'android', 'iphone'],
    icon: 'i-bolt:expo',
  },
  {
    name: 'Basic Astro',
    label: 'Astro Basic',
    description: 'Apex Astro 7 starter for fast static websites, shipped locally before generation starts',
    githubRepo: 'local:apex-astro-7',
    tags: ['astro', 'blog', 'performance'],
    icon: 'i-bolt:astro',
  },
  {
    name: 'NextJS Shadcn',
    label: 'Next.js with shadcn/ui',
    description: 'Apex Next.js 16 App Router starter with Tailwind 4 and shadcn/ui, shipped locally',
    githubRepo: 'local:apex-nextjs-16-shadcn',
    tags: ['nextjs', 'react', 'typescript', 'shadcn', 'tailwind'],
    icon: 'i-bolt:nextjs',
  },
  {
    name: 'Vite Shadcn',
    label: 'Vite with shadcn/ui',
    description: 'Apex React 19 + Vite 8 starter with Tailwind 4 and shadcn/ui, shipped locally',
    githubRepo: 'local:apex-vite-8-shadcn',
    tags: ['vite', 'react', 'typescript', 'shadcn', 'tailwind'],
    icon: 'i-bolt:shadcn',
  },
  {
    name: 'Qwik Typescript',
    label: 'Qwik TypeScript',
    description: 'Apex Qwik City 1.20 starter with TypeScript and Vite 7, shipped locally',
    githubRepo: 'local:apex-qwik-1',
    tags: ['qwik', 'typescript', 'performance', 'resumable'],
    icon: 'i-bolt:qwik',
  },
  {
    name: 'Remix Typescript',
    label: 'Remix TypeScript',
    description: 'Apex Remix 2 + Vite 6 TypeScript full-stack starter, shipped locally',
    githubRepo: 'local:apex-remix-2',
    tags: ['remix', 'typescript', 'fullstack', 'react'],
    icon: 'i-bolt:remix',
  },
  {
    name: 'Slidev',
    label: 'Slidev Presentation',
    description: 'Apex Slidev 53 Markdown presentation starter, shipped locally',
    githubRepo: 'local:apex-slidev-53',
    tags: ['slidev', 'presentation', 'markdown'],
    icon: 'i-bolt:slidev',
  },
  {
    name: 'Sveltekit',
    label: 'SvelteKit',
    description: 'Apex SvelteKit 3 + Svelte 5 starter, shipped locally',
    githubRepo: 'local:apex-sveltekit-3',
    tags: ['svelte', 'sveltekit', 'typescript'],
    icon: 'i-bolt:svelte',
  },
  {
    name: 'Vanilla Vite',
    label: 'Vanilla + Vite',
    description: 'Apex minimal vanilla JavaScript + Vite 8 starter, shipped locally',
    githubRepo: 'local:apex-vite-8-vanilla',
    tags: ['vite', 'vanilla-js', 'minimal'],
    icon: 'i-bolt:vite',
  },
  {
    name: 'Vite React',
    label: 'React + Vite + typescript',
    description: 'Apex default web starter: React 19 + Vite 8 + TypeScript, shipped locally',
    githubRepo: 'local:apex-vite-8-react-ts',
    tags: ['react', 'vite', 'frontend', 'website', 'app'],
    icon: 'i-bolt:react',
  },
  {
    name: 'Vite Typescript',
    label: 'Vite + TypeScript',
    description: 'Apex framework-free TypeScript + Vite 8 starter, shipped locally',
    githubRepo: 'local:apex-vite-8-ts',
    tags: ['vite', 'typescript', 'minimal'],
    icon: 'i-bolt:typescript',
  },
  {
    name: 'Vue',
    label: 'Vue.js',
    description: 'Apex Vue 3 + Vite 8 TypeScript starter, shipped locally',
    githubRepo: 'local:apex-vue-3',
    tags: ['vue', 'typescript', 'frontend'],
    icon: 'i-bolt:vue',
  },
  {
    name: 'Angular',
    label: 'Angular Starter',
    description: 'Apex Angular 22 standalone starter with TypeScript 6, shipped locally',
    githubRepo: 'local:apex-angular-22',
    tags: ['angular', 'typescript', 'frontend', 'spa'],
    icon: 'i-bolt:angular',
  },
  {
    name: 'SolidJS',
    label: 'SolidJS Tailwind',
    description: 'Apex SolidJS 1.9 + Tailwind 4 starter with Vite 8, shipped locally',
    githubRepo: 'local:apex-solid-2-tailwind',
    tags: ['solidjs'],
    icon: 'i-bolt:solidjs',
  },
];
