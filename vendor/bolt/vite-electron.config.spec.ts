import { describe, expect, it } from 'vitest';
import config from './vite-electron.config';

describe('electron build configuration', () => {
  it('never exposes the local provider key through Vite env inlining', async () => {
    const resolved = await (config as (env: { command: 'build'; mode: string }) => Promise<{ envPrefix?: string[] }>)({
      command: 'build',
      mode: 'production',
    });

    expect(resolved.envPrefix).toContain('VITE_');
    expect(resolved.envPrefix).not.toContain('OPENAI_LIKE_API_KEY');
  });
});
