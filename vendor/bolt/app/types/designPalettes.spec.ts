import { describe, expect, it } from 'vitest';
import { defaultDesignScheme } from './design-scheme';
import { designPalettePresets } from './designPaletteCatalog';
import {
  DESIGN_PALETTE_ROLE_KEYS,
  DESIGN_QUESTION_PRESET_IDS,
  designPaletteCatalogPrompt,
  designSchemeFromPreset,
  getDesignPalettePreset,
  groupDesignPalettes,
  searchDesignPalettes,
} from './designPalettes';
import {
  DEFAULT_DESIGN_GUIDE_ANSWERS,
  resolveDesignGuide,
  type DesignGuideAnswers,
  type DesignGuideAppearance,
  type DesignGuideDirection,
  type DesignGuideFinish,
  type DesignGuideTypography,
} from '~/lib/common/apexDesignGuide';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function relativeLuminance(color: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = Number.parseInt(color.slice(start, start + 2), 16) / 255;

    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrastRatio(first: string, second: string): number {
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second));
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second));

  return (lighter + 0.05) / (darker + 0.05);
}

describe('Apex design palette catalog', () => {
  it('offers a broad, uniquely identified catalog', () => {
    expect(designPalettePresets.length).toBeGreaterThanOrEqual(35);
    expect(new Set(designPalettePresets.map((preset) => preset.id)).size).toBe(designPalettePresets.length);
  });

  it.each(designPalettePresets)('gives $id complete, valid colors and attribution', (preset) => {
    for (const role of DESIGN_PALETTE_ROLE_KEYS) {
      expect(preset.palette[role], `${preset.id}:${role}`).toMatch(HEX_COLOR);
    }

    expect(preset.source).toBeTruthy();
    expect(preset.sourceUrl).toMatch(/^https:\/\//);
    expect(preset.license).toBeTruthy();
    expect(preset.features).toBeTruthy();
    expect(preset.font.length).toBeGreaterThan(0);
  });

  it.each(designPalettePresets)('keeps primary text readable on $id backgrounds', (preset) => {
    expect(contrastRatio(preset.palette.text, preset.palette.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(preset.palette.textSecondary, preset.palette.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(preset.palette.text, preset.palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(preset.palette.textSecondary, preset.palette.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('finds, groups, and converts curated presets', () => {
    const preset = getDesignPalettePreset('primer-dark')!;

    expect(preset.family).toBe('GitHub Primer');
    expect(searchDesignPalettes('primer', 'dark').map((entry) => entry.id)).toContain('primer-dark');
    expect(searchDesignPalettes('primer', 'light').map((entry) => entry.id)).toContain('primer-light');
    expect(groupDesignPalettes([preset])).toEqual([{ family: 'GitHub Primer', presets: [preset] }]);

    const scheme = designSchemeFromPreset(preset);

    expect(scheme).toMatchObject({
      presetId: 'primer-dark',
      presetName: 'Primer Dark',
      family: 'GitHub Primer',
      sourceUrl: 'https://github.com/primer/primitives',
      license: 'MIT',
      mode: 'dark',
    });
    expect(scheme.palette).toEqual({ ...defaultDesignScheme.palette, ...preset.palette });
  });

  it('builds an exact prompt catalog for the design popup choices', () => {
    const catalog = designPaletteCatalogPrompt([...DESIGN_QUESTION_PRESET_IDS]);

    for (const id of DESIGN_QUESTION_PRESET_IDS) {
      const preset = getDesignPalettePreset(id)!;
      expect(catalog).toContain(`- ${id} (${preset.name}`);
      expect(catalog).toContain(`"primary":"${preset.palette.primary}"`);
      expect(catalog).toContain(`"source":"${preset.source}"`);
      expect(catalog).toContain(`"license":"${preset.license}"`);
    }

    for (const id of DESIGN_QUESTION_PRESET_IDS) {
      expect(getDesignPalettePreset(id)).toBeDefined();
    }
  });

  it('includes researched glass, crema and cyber dashboard presets', () => {
    const researchedIds = ['glinui-glass-violet-dark', 'blurssism-crema-light', 'aoleme-cyber-dashboard-dark'];

    for (const id of researchedIds) {
      const preset = getDesignPalettePreset(id);
      expect(preset, id).toBeDefined();
      expect(preset?.sourceUrl).toMatch(/^https:\/\/github\.com\//);
      expect(preset?.license).toMatch(/MIT/);
      expect(DESIGN_QUESTION_PRESET_IDS).toContain(id as (typeof DESIGN_QUESTION_PRESET_IDS)[number]);
    }
  });

  it('resolves every design-guide answer combination to a curated scheme', () => {
    const directions: DesignGuideDirection[] = ['clean', 'developer', 'focus', 'fintech', 'bold'];
    const appearances: DesignGuideAppearance[] = ['dark', 'light'];
    const finishes: DesignGuideFinish[] = ['sharp', 'soft', 'glass', 'gradient', 'depth'];
    const typographies: DesignGuideTypography[] = ['sans', 'serif', 'mono'];

    for (const direction of directions) {
      for (const appearance of appearances) {
        for (const finish of finishes) {
          for (const typography of typographies) {
            const answers: DesignGuideAnswers = { direction, appearance, finish, typography };
            const scheme = resolveDesignGuide(answers);

            expect(scheme, `${direction}/${appearance}`).not.toBeNull();
            expect(scheme?.mode).toBe(appearance);
            expect(scheme?.presetId).toBeTruthy();
            expect(scheme?.font).toEqual([
              typography === 'sans' ? 'sans-serif' : typography === 'mono' ? 'monospace' : 'serif',
            ]);
            expect(scheme?.features.length).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }

    expect(resolveDesignGuide(DEFAULT_DESIGN_GUIDE_ANSWERS)?.presetId).toBe('primer-dark');
  });
});
