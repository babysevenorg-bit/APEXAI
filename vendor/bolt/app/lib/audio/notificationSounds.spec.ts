import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadSounds() {
  vi.resetModules();
  return import('./notificationSounds');
}

function stubStorage(values: Record<string, unknown>) {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key in values ? JSON.stringify(values[key]) : null),
    setItem: () => undefined,
    removeItem: () => undefined,
  });
}

function stubAudioContext(frequencies: number[]) {
  class MockAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};

    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime: (value: number) => frequencies.push(value) },
        connect: () => undefined,
        start: () => undefined,
        stop: () => undefined,
      };
    }

    createGain() {
      return {
        gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
        connect: () => undefined,
      };
    }

    resume() {
      return Promise.resolve();
    }
  }

  vi.stubGlobal('AudioContext', MockAudioContext);
}

describe('Apex notification sounds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('can be disabled through the user profile', async () => {
    stubStorage({ apex_user_profile: { soundEnabled: false }, settings: { notifications: true } });

    const { areApexSoundsEnabled, playApexSound } = await loadSounds();

    expect(areApexSoundsEnabled()).toBe(false);

    const frequencies: number[] = [];
    stubAudioContext(frequencies);
    playApexSound('commandDone');

    expect(frequencies).toEqual([]);
  });

  it('can be disabled when notifications are off', async () => {
    stubStorage({ apex_user_profile: { soundEnabled: true, notifications: false } });

    const { areApexSoundsEnabled } = await loadSounds();

    expect(areApexSoundsEnabled()).toBe(false);
  });

  it('plays a distinct tone pattern for every notification type', async () => {
    stubStorage({ apex_user_profile: { soundEnabled: true } });

    const signatures: number[][] = [];

    for (const name of ['commandDone', 'commandError', 'agentDone', 'agentAttention'] as const) {
      const frequencies: number[] = [];
      stubAudioContext(frequencies);

      const { playApexSound } = await loadSounds();
      playApexSound(name);
      signatures.push([...frequencies]);
    }

    expect(new Set(signatures.map((signature) => signature.join(','))).size).toBe(4);
    expect(signatures[0]).toEqual([660, 880]);
    expect(signatures[1]).toEqual([240, 170]);
    expect(signatures[2]).toEqual([523, 784]);
    expect(signatures[3]).toEqual([494, 740, 988]);
  });
});
