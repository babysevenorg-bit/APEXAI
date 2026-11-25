"use client";

import type { ActiveProviderView, ProviderStatusView } from "@/lib/client-types";

export type ThemeChoice = "dark" | "light" | "system";
export type DensityChoice = "comfortable" | "compact";

interface SettingsPanelProps {
  theme: ThemeChoice;
  density: DensityChoice;
  providers: ProviderStatusView[];
  active: ActiveProviderView | null;
  onThemeChange: (theme: ThemeChoice) => void;
  onDensityChange: (density: DensityChoice) => void;
  onOpenApi: () => void;
  onReset: () => void;
}

const THEMES: Array<{ id: ThemeChoice; label: string }> = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "system", label: "System" }
];

const DENSITIES: Array<{ id: DensityChoice; label: string }> = [
  { id: "comfortable", label: "Comfortable" },
  { id: "compact", label: "Compact" }
];

export default function SettingsPanel({
  theme,
  density,
  providers,
  active,
  onThemeChange,
  onDensityChange,
  onOpenApi,
  onReset
}: SettingsPanelProps) {
  const connected = providers.filter((item) => item.configured).length;

  return (
    <div className="settings-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="step">KEY</span>
            <h2>Apex API Keys</h2>
          </div>
          <span className={`pill${active ? " good" : ""}`}>
            {active ? "Model active" : `${connected}/${providers.length || 2} connected`}
          </span>
        </div>
        <p className="muted">
          Add NVIDIA and OpenRouter keys, pull models, test one, then activate it for the workbench. The shared free
          NVIDIA key stays enabled until you activate a different model.
        </p>
        <div className="setting-detail">
          <span>Active model</span>
          <code title={active?.model}>{active ? `${active.provider} · ${active.model}` : "Shared NVIDIA default"}</code>
        </div>
        <button type="button" className="primary setting-action wide" onClick={onOpenApi}>
          Open Apex API Keys
        </button>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="step">PREF</span>
            <h2>Appearance</h2>
          </div>
          <span className="pill">Stored locally</span>
        </div>
        <p className="muted">Choose how the Apex dashboard looks on this device.</p>

        <div className="setting-block">
          <span className="setting-label">Theme</span>
          <div className="choice-row">
            {THEMES.map((choice) => (
              <button
                key={choice.id}
                type="button"
                className={`choice${theme === choice.id ? " active" : ""}`}
                onClick={() => onThemeChange(choice.id)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-block">
          <span className="setting-label">Density</span>
          <div className="choice-row">
            {DENSITIES.map((choice) => (
              <button
                key={choice.id}
                type="button"
                className={`choice${density === choice.id ? " active" : ""}`}
                onClick={() => onDensityChange(choice.id)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="ghost setting-reset" onClick={onReset}>
          Reset dashboard preferences
        </button>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="step">SYS</span>
            <h2>About this build</h2>
          </div>
          <span className="pill">Foundation release</span>
        </div>
        <p className="muted">
          Apex runs locally on Windows, macOS, and Linux. The full Apex workbench provides the editor, terminal,
          preview, provider setup, and plugin catalog.
        </p>
        <div className="about-grid">
          <div><span>Platforms</span><strong>Windows · macOS · Linux</strong></div>
          <div><span>Providers</span><strong>NVIDIA NIM · OpenRouter</strong></div>
          <div><span>Keys</span><strong>Shared free key · optional BYO</strong></div>
          <div><span>Editor</span><strong>Full Apex workbench</strong></div>
        </div>
      </section>
    </div>
  );
}
