import React, { useEffect, useMemo, useState } from 'react';
import { Button } from './Button';
import { Dialog, DialogTitle, DialogDescription, DialogRoot } from './Dialog';
import { IconButton } from './IconButton';
import {
  DEFAULT_DESIGN_GUIDE_ANSWERS,
  resolveDesignGuide,
  type DesignGuideAnswers,
  type DesignGuideAppearance,
  type DesignGuideDirection,
  type DesignGuideFinish,
  type DesignGuideTypography,
} from '~/lib/common/apexDesignGuide';
import type { DesignScheme } from '~/types/design-scheme';
import { defaultDesignScheme, designFeatures, designFonts, paletteRoles } from '~/types/design-scheme';
import {
  getDesignPalettePreset,
  groupDesignPalettes,
  searchDesignPalettes,
  type DesignPalettePreset,
  type DesignSchemeMode,
} from '~/types/designPalettes';

export interface ColorSchemeDialogProps {
  designScheme?: DesignScheme;
  setDesignScheme?: (scheme: DesignScheme) => void;
}

type DesignSection = 'presets' | 'guide' | 'colors' | 'typography' | 'features';

const DIRECTION_OPTIONS: Array<{ value: DesignGuideDirection; label: string; description: string }> = [
  { value: 'clean', label: 'Clean & professional', description: 'GitHub Primer / shadcn' },
  { value: 'developer', label: 'Developer tools', description: 'Geist / Vercel monochrome' },
  { value: 'focus', label: 'Focus & productivity', description: 'Linear-style calm contrast' },
  { value: 'fintech', label: 'Fintech & conversion', description: 'Indigo accents on bright surfaces' },
  { value: 'bold', label: 'Bold & expressive', description: 'Neon or Material 3 personality' },
];

const APPEARANCE_OPTIONS: Array<{ value: DesignGuideAppearance; label: string; description: string }> = [
  { value: 'dark', label: 'Dark first', description: 'Low-glare, high-contrast surfaces' },
  { value: 'light', label: 'Light first', description: 'Bright, document-friendly surfaces' },
];

const FINISH_OPTIONS: Array<{ value: DesignGuideFinish; label: string; description: string }> = [
  { value: 'sharp', label: 'Sharp & minimal', description: 'No decorative extras' },
  { value: 'soft', label: 'Soft & rounded', description: 'Rounded cards with gentle shadows' },
  { value: 'glass', label: 'Frosted glass', description: 'Layered translucency and blur' },
  { value: 'gradient', label: 'Gradient accents', description: 'Color-rich calls to action' },
  { value: 'depth', label: 'Depth & borders', description: 'Crisp outlines and stacked shadows' },
];

const TYPOGRAPHY_OPTIONS: Array<{ value: DesignGuideTypography; label: string; description: string }> = [
  { value: 'sans', label: 'Modern sans', description: 'Clean UI default' },
  { value: 'serif', label: 'Editorial serif', description: 'Warm, publication feel' },
  { value: 'mono', label: 'Technical mono', description: 'Developer and data focus' },
];

function mergedPalette(palette: DesignScheme['palette'] | undefined): Record<string, string> {
  return { ...defaultDesignScheme.palette, ...(palette ?? {}) };
}

export const ColorSchemeDialog: React.FC<ColorSchemeDialogProps> = ({ setDesignScheme, designScheme }) => {
  const [palette, setPalette] = useState<Record<string, string>>(() => mergedPalette(designScheme?.palette));
  const [features, setFeatures] = useState<string[]>(designScheme?.features || defaultDesignScheme.features);
  const [font, setFont] = useState<string[]>(designScheme?.font || defaultDesignScheme.font);
  const [activePresetId, setActivePresetId] = useState<string | undefined>(designScheme?.presetId);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<DesignSection>('presets');
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteMode, setPaletteMode] = useState<DesignSchemeMode | 'all'>('all');
  const [guide, setGuide] = useState<DesignGuideAnswers>(DEFAULT_DESIGN_GUIDE_ANSWERS);

  useEffect(() => {
    setPalette(mergedPalette(designScheme?.palette));
    setFeatures(designScheme?.features || defaultDesignScheme.features);
    setFont(designScheme?.font || defaultDesignScheme.font);
    setActivePresetId(designScheme?.presetId);
  }, [designScheme]);

  const filteredPresets = useMemo(() => searchDesignPalettes(paletteQuery, paletteMode), [paletteQuery, paletteMode]);
  const groupedPresets = useMemo(() => groupDesignPalettes(filteredPresets), [filteredPresets]);
  const guidedScheme = useMemo(() => resolveDesignGuide(guide), [guide]);

  const applyPreset = (preset: DesignPalettePreset) => {
    setPalette(mergedPalette(preset.palette));
    setFeatures([...preset.features]);
    setFont([...preset.font]);
    setActivePresetId(preset.id);
  };

  const handleColorChange = (role: string, value: string) => {
    setPalette((previous) => ({ ...previous, [role]: value }));
    setActivePresetId(undefined);
  };

  const handleFeatureToggle = (key: string) => {
    setFeatures((previous) => (previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key]));
  };

  const handleFontToggle = (key: string) => {
    setFont((previous) => (previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key]));
  };

  const handleSave = () => {
    const preset = getDesignPalettePreset(activePresetId);

    setDesignScheme?.({
      palette,
      features,
      font,
      ...(preset
        ? {
            presetId: preset.id,
            presetName: preset.name,
            family: preset.family,
            source: preset.source,
            sourceUrl: preset.sourceUrl,
            license: preset.license,
            mode: preset.mode,
          }
        : {}),
    });
    setIsDialogOpen(false);
  };

  const handleReset = () => {
    setPalette(defaultDesignScheme.palette);
    setFeatures(defaultDesignScheme.features);
    setFont(defaultDesignScheme.font);
    setActivePresetId(getDesignPalettePreset('apex-nebula-dark')?.id);
  };

  const applyGuide = () => {
    if (!guidedScheme) {
      return;
    }

    setPalette(guidedScheme.palette);
    setFeatures(guidedScheme.features);
    setFont(guidedScheme.font);
    setActivePresetId(guidedScheme.presetId);
    setActiveSection('presets');
  };

  const guideQuestion = <T extends keyof DesignGuideAnswers>(
    title: string,
    field: T,
    options: Array<{ value: DesignGuideAnswers[T]; label: string; description: string }>,
  ) => (
    <fieldset>
      <legend className="text-sm font-medium text-bolt-elements-textPrimary">{title}</legend>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const selected = guide[field] === option.value;

          return (
            <button
              key={String(option.value)}
              type="button"
              onClick={() => setGuide((current) => ({ ...current, [field]: option.value }))}
              className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                selected
                  ? 'border-bolt-elements-borderColorActive bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                  : 'border-bolt-elements-borderColor text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-2'
              }`}
            >
              <span className="block font-medium">{option.label}</span>
              <span className="mt-0.5 block text-[11px]">{option.description}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );

  const renderPresetsSection = () => (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-2">
          <span className="i-ph:magnifying-glass text-sm text-bolt-elements-textSecondary" />
          <input
            aria-label="Search design palettes"
            value={paletteQuery}
            onChange={(event) => setPaletteQuery(event.target.value)}
            placeholder="Search by name, family, source, or color family…"
            className="w-full bg-transparent text-sm text-bolt-elements-textPrimary outline-none placeholder:text-bolt-elements-textTertiary"
          />
        </div>
        <select
          aria-label="Filter palettes by appearance"
          value={paletteMode}
          onChange={(event) => setPaletteMode(event.target.value as DesignSchemeMode | 'all')}
          className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-2 text-sm text-bolt-elements-textPrimary"
        >
          <option value="all">All appearances</option>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </div>

      <div className="text-xs text-bolt-elements-textSecondary">
        {filteredPresets.length} curated palettes from current open-source design systems
      </div>

      <div className="max-h-80 space-y-5 overflow-y-auto pr-2 custom-scrollbar">
        {groupedPresets.map((group) => (
          <div key={group.family} className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-bolt-elements-textTertiary">
              {group.family}
            </h4>
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              {group.presets.map((preset) => {
                const selected = preset.id === activePresetId;

                const swatches = [
                  preset.palette.primary,
                  preset.palette.secondary,
                  preset.palette.accent,
                  preset.palette.background,
                  preset.palette.surface,
                ];

                return (
                  <div
                    key={preset.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      selected
                        ? 'border-bolt-elements-borderColorActive bg-bolt-elements-item-backgroundAccent'
                        : 'border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 hover:bg-bolt-elements-bg-depth-2'
                    }`}
                  >
                    <button type="button" onClick={() => applyPreset(preset)} className="w-full text-left">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="flex -space-x-1">
                            {swatches.map((color, index) => (
                              <span
                                key={`${preset.id}-${index}`}
                                className="h-5 w-5 rounded-full border border-bolt-elements-borderColor"
                                style={{ backgroundColor: color }}
                              />
                            ))}
                          </div>
                          <span className="truncate text-sm font-semibold text-bolt-elements-textPrimary">
                            {preset.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-bolt-elements-bg-depth-1 px-2 py-0.5 text-[10px] uppercase text-bolt-elements-textSecondary">
                            {preset.mode}
                          </span>
                          {selected && <span className="i-ph:check text-sm text-bolt-elements-item-contentAccent" />}
                        </div>
                      </div>
                      <p className="mt-2 line-clamp-2 text-xs text-bolt-elements-textSecondary">{preset.description}</p>
                    </button>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-bolt-elements-textTertiary">
                      <span>{preset.source}</span>
                      <span>·</span>
                      <span>{preset.license}</span>
                      <a
                        href={preset.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-bolt-elements-item-contentAccent hover:underline"
                      >
                        Source
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderGuideSection = () => (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold text-bolt-elements-textPrimary">Design questions</h3>
        <p className="text-xs text-bolt-elements-textSecondary">
          Answer four short questions and Apex will pick a curated palette, finish, and type style. You can still
          fine-tune every color afterward.
        </p>
      </div>

      <div className="max-h-80 space-y-4 overflow-y-auto pr-2 custom-scrollbar">
        {guideQuestion('1. What should the app feel like?', 'direction', DIRECTION_OPTIONS)}
        {guideQuestion('2. Which appearance do you want?', 'appearance', APPEARANCE_OPTIONS)}
        {guideQuestion('3. Choose a visual finish.', 'finish', FINISH_OPTIONS)}
        {guideQuestion('4. Choose a type style.', 'typography', TYPOGRAPHY_OPTIONS)}
      </div>

      {guidedScheme && (
        <div className="rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium text-bolt-elements-textPrimary">
              {guidedScheme.presetName ?? 'Custom Apex scheme'}
            </div>
            <div className="flex -space-x-1">
              {['primary', 'secondary', 'accent', 'background', 'surface'].map((role) => (
                <span
                  key={role}
                  className="h-5 w-5 rounded-full border border-bolt-elements-borderColor"
                  style={{ backgroundColor: guidedScheme.palette[role] }}
                />
              ))}
            </div>
          </div>
          <Button variant="secondary" className="mt-3" onClick={applyGuide}>
            Use this design
          </Button>
        </div>
      )}
    </div>
  );

  const renderColorSection = () => (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold text-bolt-elements-textPrimary flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-bolt-elements-item-contentAccent"></div>
          Color Palette
        </h3>
        <button
          onClick={handleReset}
          className="text-sm bg-transparent hover:bg-bolt-elements-bg-depth-2 text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary rounded-lg flex items-center gap-2 transition-all duration-200"
        >
          <span className="i-ph:arrow-clockwise text-sm" />
          Reset
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-2 custom-scrollbar">
        {paletteRoles.map((role) => (
          <div
            key={role.key}
            className="group flex items-center gap-4 p-4 rounded-xl bg-bolt-elements-bg-depth-3 hover:bg-bolt-elements-bg-depth-2 border border-transparent hover:border-bolt-elements-borderColor transition-all duration-200"
          >
            <div className="relative flex-shrink-0">
              <div
                className="w-12 h-12 rounded-xl shadow-md cursor-pointer transition-all duration-200 hover:scale-110 ring-2 ring-transparent hover:ring-bolt-elements-borderColorActive"
                style={{ backgroundColor: palette[role.key] }}
                onClick={() => document.getElementById(`color-input-${role.key}`)?.click()}
                role="button"
                tabIndex={0}
                aria-label={`Change ${role.label} color`}
              />
              <input
                id={`color-input-${role.key}`}
                type="color"
                value={palette[role.key]}
                onChange={(event) => handleColorChange(role.key, event.target.value)}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                tabIndex={-1}
              />
              <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-bolt-elements-bg-depth-1 rounded-full flex items-center justify-center shadow-sm">
                <span className="i-ph:pencil-simple text-xs text-bolt-elements-textSecondary" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-bolt-elements-textPrimary transition-colors">{role.label}</div>
              <div className="text-sm text-bolt-elements-textSecondary line-clamp-2 leading-relaxed">
                {role.description}
              </div>
              <div className="text-xs text-bolt-elements-textTertiary font-mono mt-1 px-2 py-1 bg-bolt-elements-bg-depth-1 rounded-md inline-block">
                {palette[role.key]}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderTypographySection = () => (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-bolt-elements-textPrimary flex items-center gap-2">
        <div className="w-2 h-2 rounded-full bg-bolt-elements-item-contentAccent"></div>
        Typography
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-2 custom-scrollbar">
        {designFonts.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => handleFontToggle(f.key)}
            className={`group p-4 rounded-xl border-2 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-bolt-elements-borderColorActive ${
              font.includes(f.key)
                ? 'bg-bolt-elements-item-backgroundAccent border-bolt-elements-borderColorActive shadow-lg'
                : 'bg-bolt-elements-background-depth-3 border-bolt-elements-borderColor hover:border-bolt-elements-borderColorActive hover:bg-bolt-elements-bg-depth-2'
            }`}
          >
            <div className="text-center space-y-2">
              <div
                className={`text-2xl font-medium transition-colors ${
                  font.includes(f.key) ? 'text-bolt-elements-item-contentAccent' : 'text-bolt-elements-textPrimary'
                }`}
                style={{ fontFamily: f.key }}
              >
                {f.preview}
              </div>
              <div
                className={`text-sm font-medium transition-colors ${
                  font.includes(f.key) ? 'text-bolt-elements-item-contentAccent' : 'text-bolt-elements-textSecondary'
                }`}
              >
                {f.label}
              </div>
              {font.includes(f.key) && (
                <div className="w-6 h-6 mx-auto bg-bolt-elements-item-contentAccent rounded-full flex items-center justify-center">
                  <span className="i-ph:check text-white text-sm" />
                </div>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  const renderFeaturesSection = () => (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-bolt-elements-textPrimary flex items-center gap-2">
        <div className="w-2 h-2 rounded-full bg-bolt-elements-item-contentAccent"></div>
        Design Features
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-80 overflow-y-auto pr-2 custom-scrollbar">
        {designFeatures.map((f) => {
          const isSelected = features.includes(f.key);

          return (
            <div key={f.key} className="feature-card-container p-2">
              <button
                type="button"
                onClick={() => handleFeatureToggle(f.key)}
                className={`group relative w-full p-6 text-sm font-medium transition-all duration-200 bg-bolt-elements-background-depth-3 text-bolt-elements-item-textSecondary ${
                  f.key === 'rounded' ? (isSelected ? 'rounded-3xl' : 'rounded-xl') : 'rounded-xl'
                } ${
                  f.key === 'border'
                    ? isSelected
                      ? 'border-3 border-bolt-elements-borderColorActive bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                      : 'border-2 border-bolt-elements-borderColor hover:border-bolt-elements-borderColorActive text-bolt-elements-textSecondary'
                    : f.key === 'gradient'
                      ? ''
                      : isSelected
                        ? 'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent shadow-lg'
                        : 'bg-bolt-elements-bg-depth-3 hover:bg-bolt-elements-bg-depth-2 text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary'
                } ${f.key === 'shadow' ? (isSelected ? 'shadow-xl' : 'shadow-lg') : 'shadow-md'}`}
                style={{
                  ...(f.key === 'gradient' && {
                    background: isSelected
                      ? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
                      : 'var(--bolt-elements-bg-depth-3)',
                    color: isSelected ? 'white' : 'var(--bolt-elements-textSecondary)',
                  }),
                }}
              >
                <div className="flex flex-col items-center gap-4">
                  <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-bolt-elements-bg-depth-1 bg-opacity-20">
                    {f.key === 'rounded' && (
                      <div
                        className={`w-6 h-6 bg-current transition-all duration-200 ${
                          isSelected ? 'rounded-full' : 'rounded'
                        } opacity-80`}
                      />
                    )}
                    {f.key === 'border' && (
                      <div
                        className={`w-6 h-6 rounded-lg transition-all duration-200 ${
                          isSelected ? 'border-3 border-current opacity-90' : 'border-2 border-current opacity-70'
                        }`}
                      />
                    )}
                    {f.key === 'gradient' && (
                      <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-purple-400 via-pink-400 to-indigo-400 opacity-90" />
                    )}
                    {f.key === 'shadow' && (
                      <div className="relative">
                        <div
                          className={`w-6 h-6 bg-current rounded-lg transition-all duration-200 ${
                            isSelected ? 'opacity-90' : 'opacity-70'
                          }`}
                        />
                        <div
                          className={`absolute top-1 left-1 w-6 h-6 bg-current rounded-lg transition-all duration-200 ${
                            isSelected ? 'opacity-40' : 'opacity-30'
                          }`}
                        />
                      </div>
                    )}
                    {f.key === 'frosted-glass' && (
                      <div className="relative">
                        <div
                          className={`w-6 h-6 rounded-lg transition-all duration-200 backdrop-blur-sm bg-white/20 border border-white/30 ${
                            isSelected ? 'opacity-90' : 'opacity-70'
                          }`}
                        />
                        <div
                          className={`absolute inset-0 w-6 h-6 rounded-lg transition-all duration-200 backdrop-blur-md bg-gradient-to-br from-white/10 to-transparent ${
                            isSelected ? 'opacity-60' : 'opacity-40'
                          }`}
                        />
                      </div>
                    )}
                  </div>

                  <div className="text-center">
                    <div className="font-semibold">{f.label}</div>
                    {isSelected && <div className="mt-2 w-8 h-1 bg-current rounded-full mx-auto opacity-60" />}
                  </div>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div>
      <IconButton title="Design Palette" className="transition-all" onClick={() => setIsDialogOpen(!isDialogOpen)}>
        <div className="i-ph:palette text-xl"></div>
      </IconButton>

      <DialogRoot open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <Dialog>
          <div className="py-4 px-4 min-w-[480px] max-w-[90vw] max-h-[85vh] flex flex-col gap-6 overflow-hidden">
            <div className="">
              <DialogTitle className="text-2xl font-bold text-bolt-elements-textPrimary">
                Design Palette & Features
              </DialogTitle>
              <DialogDescription className="text-bolt-elements-textSecondary leading-relaxed">
                Choose a curated open-source palette, answer a few design questions, or fine-tune every color yourself.
                These preferences guide the AI while it builds.
              </DialogDescription>
            </div>

            <div className="flex gap-1 p-1 bg-bolt-elements-bg-depth-3 rounded-xl">
              {[
                { key: 'presets', label: 'Palettes', icon: 'i-ph:palette' },
                { key: 'guide', label: 'Ask me', icon: 'i-ph:question' },
                { key: 'colors', label: 'Colors', icon: 'i-ph:color-swatch' },
                { key: 'typography', label: 'Typography', icon: 'i-ph:text-aa' },
                { key: 'features', label: 'Features', icon: 'i-ph:magic-wand' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveSection(tab.key as DesignSection)}
                  className={`flex-1 flex items-center justify-center gap-1 rounded-lg px-2 py-3 text-xs font-medium transition-all duration-200 sm:text-sm ${
                    activeSection === tab.key
                      ? 'bg-bolt-elements-background-depth-3 text-bolt-elements-textPrimary shadow-md'
                      : 'bg-bolt-elements-background-depth-2 text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary hover:bg-bolt-elements-bg-depth-2'
                  }`}
                >
                  <span className={`${tab.icon} text-base`} />
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="min-h-92 overflow-y-auto">
              {activeSection === 'presets' && renderPresetsSection()}
              {activeSection === 'guide' && renderGuideSection()}
              {activeSection === 'colors' && renderColorSection()}
              {activeSection === 'typography' && renderTypographySection()}
              {activeSection === 'features' && renderFeaturesSection()}
            </div>

            <div className="flex justify-between items-center">
              <div className="text-sm text-bolt-elements-textSecondary">
                {getDesignPalettePreset(activePresetId)?.name ?? 'Custom palette'} · {Object.keys(palette).length}{' '}
                colors · {font.length} fonts · {features.length} features
              </div>
              <div className="flex gap-3">
                <Button variant="secondary" onClick={() => setIsDialogOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="ghost"
                  onClick={handleSave}
                  className="bg-bolt-elements-button-primary-background hover:bg-bolt-elements-button-primary-backgroundHover text-bolt-elements-button-primary-text"
                >
                  Save Changes
                </Button>
              </div>
            </div>
          </div>
        </Dialog>
      </DialogRoot>

      <style>{`
        .custom-scrollbar {
          scrollbar-width: thin;
          scrollbar-color: var(--bolt-elements-textTertiary) transparent;
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background-color: var(--bolt-elements-textTertiary);
          border-radius: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background-color: var(--bolt-elements-textSecondary);
        }
        .line-clamp-2 {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .feature-card-container {
          min-height: 140px;
          display: flex;
          align-items: stretch;
        }
        .feature-card-container button {
          flex: 1;
        }
      `}</style>
    </div>
  );
};
