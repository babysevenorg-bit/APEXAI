import { defaultDesignScheme, type DesignScheme } from '~/types/design-scheme';
import { designSchemeFromPreset, getDesignPalettePreset } from '~/types/designPalettes';

export type DesignGuideDirection = 'clean' | 'developer' | 'focus' | 'fintech' | 'bold';
export type DesignGuideAppearance = 'dark' | 'light';
export type DesignGuideFinish = 'sharp' | 'soft' | 'glass' | 'gradient' | 'depth';
export type DesignGuideTypography = 'sans' | 'serif' | 'mono';

export interface DesignGuideAnswers {
  direction: DesignGuideDirection;
  appearance: DesignGuideAppearance;
  finish: DesignGuideFinish;
  typography: DesignGuideTypography;
}

export const DEFAULT_DESIGN_GUIDE_ANSWERS: DesignGuideAnswers = {
  direction: 'clean',
  appearance: 'dark',
  finish: 'soft',
  typography: 'sans',
};

const DIRECTION_PRESETS: Record<DesignGuideDirection, Record<DesignGuideAppearance, string>> = {
  clean: { dark: 'primer-dark', light: 'primer-light' },
  developer: { dark: 'geist-dark', light: 'geist-light' },
  focus: { dark: 'linear-dark', light: 'shadcn-slate-light' },
  fintech: { dark: 'apex-nebula-dark', light: 'stripe-light' },
  bold: { dark: 'cyber-neon-dark', light: 'material-3-light' },
};

const FINISH_FEATURES: Record<DesignGuideFinish, string[]> = {
  sharp: [],
  soft: ['rounded', 'shadow'],
  glass: ['rounded', 'frosted-glass', 'shadow'],
  gradient: ['rounded', 'gradient'],
  depth: ['rounded', 'border', 'shadow'],
};

const TYPOGRAPHY_FONTS: Record<DesignGuideTypography, string[]> = {
  sans: ['sans-serif'],
  serif: ['serif'],
  mono: ['monospace'],
};

/** Converts the palette-dialog design questions into a concrete Apex scheme. */
export function resolveDesignGuide(answers: DesignGuideAnswers): DesignScheme | null {
  const presetId = DIRECTION_PRESETS[answers.direction]?.[answers.appearance];
  const preset = getDesignPalettePreset(presetId);

  if (!preset) {
    return null;
  }

  return designSchemeFromPreset(preset, {
    palette: { ...defaultDesignScheme.palette, ...preset.palette },
    features: [...(FINISH_FEATURES[answers.finish] ?? preset.features)],
    font: [...(TYPOGRAPHY_FONTS[answers.typography] ?? preset.font)],
  });
}
