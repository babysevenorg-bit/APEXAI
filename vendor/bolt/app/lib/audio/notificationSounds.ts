export type ApexSoundName = 'commandDone' | 'commandError' | 'agentDone' | 'agentAttention';

interface ToneSpec {
  frequency: number;
  start: number;
  duration: number;
}

const SOUND_PROFILES: Record<ApexSoundName, ToneSpec[]> = {
  commandDone: [
    { frequency: 660, start: 0, duration: 0.08 },
    { frequency: 880, start: 0.08, duration: 0.12 },
  ],
  commandError: [
    { frequency: 240, start: 0, duration: 0.14 },
    { frequency: 170, start: 0.12, duration: 0.18 },
  ],
  agentDone: [
    { frequency: 523, start: 0, duration: 0.08 },
    { frequency: 784, start: 0.07, duration: 0.13 },
  ],
  agentAttention: [
    { frequency: 494, start: 0, duration: 0.1 },
    { frequency: 740, start: 0.1, duration: 0.1 },
    { frequency: 988, start: 0.2, duration: 0.14 },
  ],
};

let audioContext: AudioContext | undefined;

function readStoredSetting(key: string): Record<string, unknown> | undefined {
  try {
    const storage = globalThis.localStorage;

    if (!storage) {
      return undefined;
    }

    const raw = storage.getItem(key);

    if (!raw) {
      return undefined;
    }

    const parsed = JSON.parse(raw);

    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

export function areApexSoundsEnabled(): boolean {
  const profile = readStoredSetting('apex_user_profile');
  const settings = readStoredSetting('settings');

  if (profile?.soundEnabled === false || settings?.soundEnabled === false) {
    return false;
  }

  if (profile?.notifications === false || settings?.notifications === false) {
    return false;
  }

  return true;
}

function getAudioContextConstructor(): (new () => AudioContext) | undefined {
  const candidate = (
    globalThis as { AudioContext?: new () => AudioContext; webkitAudioContext?: new () => AudioContext }
  ).AudioContext;

  return candidate ?? (globalThis as { webkitAudioContext?: new () => AudioContext }).webkitAudioContext;
}

function getAudioContext(audioContextConstructor: new () => AudioContext): AudioContext {
  if (!audioContext) {
    audioContext = new audioContextConstructor();
  }

  return audioContext;
}

export function playApexSound(name: ApexSoundName): void {
  if (!areApexSoundsEnabled()) {
    return;
  }

  const audioContextConstructor = getAudioContextConstructor();

  if (!audioContextConstructor) {
    return;
  }

  try {
    const context = getAudioContext(audioContextConstructor);

    if (context.state === 'suspended') {
      void context.resume();
    }

    const now = context.currentTime;

    for (const tone of SOUND_PROFILES[name]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = now + tone.start;
      const end = start + tone.duration;

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(tone.frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.06, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(end);
    }
  } catch {
    // Audio is a non-critical enhancement; never interrupt the underlying action.
  }
}

export const playCommandDoneSound = () => playApexSound('commandDone');
export const playCommandErrorSound = () => playApexSound('commandError');
export const playAgentDoneSound = () => playApexSound('agentDone');
export const playAgentAttentionSound = () => playApexSound('agentAttention');
