import { defaultDesignScheme, type DesignScheme, type DesignSchemeMode } from './design-scheme';
import { designPalettePresets } from './designPaletteCatalog';

export type { DesignSchemeMode } from './design-scheme';

export interface DesignPalettePreset {
  id: string;
  name: string;
  family: string;
  mode: DesignSchemeMode;
  description: string;
  source: string;
  sourceUrl: string;
  license: string;
  palette: Record<string, string>;
  features: string[];
  font: string[];
}

export const DESIGN_PALETTE_ROLE_KEYS = Object.keys(defaultDesignScheme.palette);

/** Representative presets the assistant offers in the apex_ask_question design popup. */
export const DESIGN_QUESTION_PRESET_IDS = [
  'primer-dark',
  'primer-light',
  'geist-dark',
  'geist-light',
  'shadcn-zinc-dark',
  'shadcn-slate-light',
  'linear-dark',
  'stripe-light',
  'radix-violet-dark',
  'material-3-light',
  'cyber-neon-dark',
  'apex-nebula-dark',
  'glinui-glass-violet-dark',
  'blurssism-crema-light',
  'aoleme-cyber-dashboard-dark',
] as const;

const presetsById = new Map(designPalettePresets.map((preset) => [preset.id, preset]));

export function getDesignPalettePreset(id: string | undefined): DesignPalettePreset | undefined {
  return id ? presetsById.get(id) : undefined;
}

export function designSchemeFromPreset(preset: DesignPalettePreset, overrides?: Partial<DesignScheme>): DesignScheme {
  return {
    palette: { ...defaultDesignScheme.palette, ...preset.palette },
    features: [...preset.features],
    font: [...preset.font],
    presetId: preset.id,
    presetName: preset.name,
    family: preset.family,
    source: preset.source,
    sourceUrl: preset.sourceUrl,
    license: preset.license,
    mode: preset.mode,
    ...overrides,
  };
}

export function searchDesignPalettes(query: string, mode?: DesignSchemeMode | 'all'): DesignPalettePreset[] {
  const normalized = query.trim().toLowerCase();

  return designPalettePresets.filter((preset) => {
    if (mode && mode !== 'all' && preset.mode !== mode) {
      return false;
    }

    if (!normalized) {
      return true;
    }

    return [preset.id, preset.name, preset.family, preset.description, preset.source, preset.mode]
      .join(' ')
      .toLowerCase()
      .includes(normalized);
  });
}

export function groupDesignPalettes(
  presets: DesignPalettePreset[],
): Array<{ family: string; presets: DesignPalettePreset[] }> {
  const groups = new Map<string, DesignPalettePreset[]>();

  for (const preset of presets) {
    const existing = groups.get(preset.family) ?? [];
    existing.push(preset);
    groups.set(preset.family, existing);
  }

  return [...groups.entries()].map(([family, familyPresets]) => ({ family, presets: familyPresets }));
}

/** Compact catalog for system prompts: exact values let the model reuse curated palettes. */
export function designPaletteCatalogPrompt(ids?: string[]): string {
  const presets = ids?.length
    ? ids.map((id) => presetsById.get(id)).filter((preset): preset is DesignPalettePreset => Boolean(preset))
    : designPalettePresets;

  return presets
    .map(
      (preset) =>
        `- ${preset.id} (${preset.name}, ${preset.family}, ${preset.mode}): ${JSON.stringify({
          ...defaultDesignScheme.palette,
          ...preset.palette,
          source: preset.source,
          sourceUrl: preset.sourceUrl,
          license: preset.license,
        })}`,
    )
    .join('\n');
}
