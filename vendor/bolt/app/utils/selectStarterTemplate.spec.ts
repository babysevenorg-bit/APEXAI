import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTemplates, selectStarterTemplate } from './selectStarterTemplate';

describe('getTemplates', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the local Apex scaffold and instructs the model to implement the original request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await getTemplates('Vite React', 'Kanban board');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result?.files.some((file) => file.path === 'package.json')).toBe(true);
    expect(result?.files.some((file) => file.path === 'src/App.tsx')).toBe(true);
    expect(result?.userMessage).toContain('Do not stop after a plan');
    expect(result?.userMessage).toContain('ask whether to proceed');
    expect(result?.userMessage).toContain('install dependencies if needed, start the app, and run relevant checks');
    expect(result?.userMessage).toContain('Apex created these starter files before generation began');
    expect(result?.assistantMessage).toContain('<boltArtifact id="imported-files"');
    expect(result?.setupMessage).toContain('<boltArtifact id="project-setup"');
    expect(result?.setupMessage).toContain('<boltAction type="shell">npm install --no-audit --no-fund</boltAction>');
    expect(result?.setupMessage).toContain('<boltAction type="start">npm run dev</boltAction>');
  });
});

describe('selectStarterTemplate', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(['Find food near 26003', 'Find food near 26003 using browser use', 'Explain how React hooks work'])(
    'does not initialize a project for the information request %s',
    async (message) => {
      expect((await selectStarterTemplate({ message })).template).toBe('blank');
    },
  );

  it('keeps a starter when research is part of a build request', async () => {
    expect(
      (await selectStarterTemplate({ message: 'Research local restaurants and build a React food finder' })).template,
    ).toBe('Vite React');
  });

  it.each([
    ['Make a React kanban board', 'Vite React'],
    ['Make a hello world blog using Astro', 'Basic Astro'],
  ])('selects the explicitly requested framework for %s without a model call', async (message, template) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await selectStarterTemplate({
      message,
      model: 'free-model',
      provider: { name: 'OpenRouter', staticModels: [] },
    });

    expect(result.template).toBe(template);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
