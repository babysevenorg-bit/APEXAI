import { afterEach, describe, expect, it, vi } from 'vitest';

const state = { url: null as string | null };

vi.mock('~/lib/stores/qrCodeStore', () => ({
  expoUrlAtom: {
    get: () => state.url,
    set: (value: string | null) => {
      state.url = value;
    },
  },
}));

const { detectExpoUrl } = await import('../../app/lib/runtime/projectMcp');

describe('Expo QR URL detection', () => {
  afterEach(() => {
    state.url = null;
  });

  it('detects a plain Metro exp:// URL', () => {
    detectExpoUrl('› Metro: exp://192.168.8.3:8081');
    expect(state.url).toBe('exp://192.168.8.3:8081');
  });

  it('detects an exp:// URL with ANSI colour codes', () => {
    detectExpoUrl('\x1b[4mexp://10.0.0.5:8081\x1b[0m');
    expect(state.url).toBe('exp://10.0.0.5:8081');
  });

  it('ignores output without an exp:// URL', () => {
    detectExpoUrl('Waiting on http://localhost:8081');
    expect(state.url).toBeNull();
  });

  it('rejects localhost-only exp:// URLs because phones cannot reach them', () => {
    detectExpoUrl('exp://localhost:8081');
    expect(state.url).toBeNull();

    detectExpoUrl('exp://127.0.0.1:8081');
    expect(state.url).toBeNull();
  });

  it('detects a URL split across terminal chunks when given accumulated output', () => {
    const first = 'Starting Metro Bundler\r\n\x1b[4mexp://192.168';
    const second = '.8.3:8081\x1b[0m';

    detectExpoUrl(first);
    expect(state.url).toBeNull();

    detectExpoUrl(first + second);
    expect(state.url).toBe('exp://192.168.8.3:8081');
  });
});
