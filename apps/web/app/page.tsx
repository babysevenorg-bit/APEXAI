"use client";

import { useCallback, useEffect, useState } from "react";
import AppNav, { type ViewId } from "@/components/AppNav";
import BuildPanel from "@/components/BuildPanel";
import DocsPanel from "@/components/DocsPanel";
import KeyPanel from "@/components/KeyPanel";
import ModelPanel from "@/components/ModelPanel";
import PluginsPanel from "@/components/PluginsPanel";
import ProviderManager from "@/components/ProviderManager";
import SettingsPanel, { type DensityChoice, type ThemeChoice } from "@/components/SettingsPanel";
import Workbench from "@/components/workbench/Workbench";
import type {
  ActiveProviderView,
  BuildResultView,
  ModelsResponse,
  ProviderStatusView,
  ProvidersResponse
} from "@/lib/client-types";

const WORKBENCH_URL = process.env.NEXT_PUBLIC_WORKBENCH_URL ?? "http://localhost:5173";

const VIEW_META: Record<ViewId, { kicker: string; title: string; description: string }> = {
  overview: {
    kicker: "Foundation release",
    title: "Turn a phrase into a real application.",
    description:
      "Apex by Spyro Companies discovers the models your keys can access, assigns each pipeline stage to the right model, and builds a deterministic project — locally on Windows, macOS, or Linux."
  },
  build: {
    kicker: "Workspace",
    title: "Build an app",
    description: "Describe the result you want. Apex creates a typed spec, a blueprint, files, and a verification report."
  },
  workbench: {
    kicker: "Workspace",
    title: "Workbench",
    description: "Inspect generated files, diffs, previews, and hybrid helpers without leaving the Apex dashboard."
  },
  api: {
    kicker: "Configure",
    title: "Apex API Keys",
    description: "Add NVIDIA or OpenRouter keys, pull their models, test one, then activate it for the workbench."
  },
  models: {
    kicker: "Configure",
    title: "NVIDIA model routing",
    description: "Review the verified NVIDIA chat catalog and the role assignments used by the shared free key."
  },
  plugins: {
    kicker: "Configure",
    title: "Plugins & integrations",
    description: "Jump to the workbench guides for providers, source control, backend services, and deployment."
  },
  settings: {
    kicker: "Configure",
    title: "Apex settings",
    description: "Open Apex API Keys, manage local dashboard preferences, and inspect this Apex build."
  },
  docs: {
    kicker: "Resources",
    title: "Bundled documentation",
    description: "Offline guides ship with the workbench, including setup, prompting, hosting, and bug reports."
  }
};

const THEME_CHOICES: readonly ThemeChoice[] = ["dark", "light", "system"];
const DENSITY_CHOICES: readonly DensityChoice[] = ["comfortable", "compact"];

function readPreference<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  if (typeof window === "undefined") return fallback;
  const value = window.localStorage.getItem(key) as T | null;
  return value && allowed.includes(value) ? value : fallback;
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? `Request failed (${response.status}).`;
}

export default function Home() {
  const [view, setView] = useState<ViewId>("overview");
  const [providers, setProviders] = useState<ProviderStatusView[]>([]);
  const [active, setActive] = useState<ActiveProviderView | null>(null);
  const [models, setModels] = useState<ModelsResponse | null>(null);
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<BuildResultView | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [buildBusy, setBuildBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeChoice>(() => readPreference("apex_core_theme", "dark", THEME_CHOICES));
  const [density, setDensity] = useState<DensityChoice>(() =>
    readPreference("apex_core_density", "comfortable", DENSITY_CHOICES)
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const applyTheme = () => {
      const resolved =
        theme === "system"
          ? window.matchMedia("(prefers-color-scheme: light)").matches
            ? "light"
            : "dark"
          : theme;
      root.dataset.apexTheme = resolved;
      try {
        window.localStorage.setItem("apex_core_theme", theme);
      } catch {}
    };

    applyTheme();
    if (theme !== "system") return;

    const query = window.matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", applyTheme);
    return () => query.removeEventListener("change", applyTheme);
  }, [theme]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.dataset.apexDensity = density;
    try {
      window.localStorage.setItem("apex_core_density", density);
    } catch {}
  }, [density]);

  const loadProviders = useCallback(async () => {
    try {
      const response = await fetch("/api/providers", { cache: "no-store" });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const payload = (await response.json()) as ProvidersResponse;
      setProviders(payload.providers);
      setActive(payload.active);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, []);

  const loadModels = useCallback(async () => {
    setModelsLoading(true);
    try {
      const response = await fetch("/api/models", { cache: "no-store" });
      if (!response.ok) {
        if (response.status !== 401) setError(await readError(response));
        return;
      }
      setModels((await response.json()) as ModelsResponse);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProviders();
    void loadModels();
  }, [loadProviders, loadModels]);

  const build = async () => {
    setBuildBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt })
      });
      if (!response.ok) throw new Error(await readError(response));
      setResult((await response.json()) as BuildResultView);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBuildBusy(false);
    }
  };

  const navigate = (next: ViewId) => {
    setView(next);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const resetPreferences = () => {
    setTheme("dark");
    setDensity("comfortable");
  };

  const activeProviderLabel = providers.find((item) => item.id === active?.provider)?.shortLabel;
  const keyLabel = active
    ? `${activeProviderLabel ?? active.provider} active`
    : providers.some((item) => item.configured)
      ? "Keys ready"
      : "No key";

  const meta = VIEW_META[view];
  const heading = (
    <div className={view === "overview" ? "hero-copy" : "view-heading"}>
      <span className="eyebrow">{meta.kicker}</span>
      <h1>{meta.title}</h1>
      <p>{meta.description}</p>
    </div>
  );

  const renderView = () => {
    switch (view) {
      case "overview":
        return (
          <>
            <main className="hero">
              {heading}
              <div className="hero-card">
                <div><span>Input</span><strong>Idea</strong></div>
                <div className="arrow">→</div>
                <div><span>Model layer</span><strong>Routing</strong></div>
                <div className="arrow">→</div>
                <div><span>Output</span><strong>Verified app</strong></div>
              </div>
            </main>

            <div className="quick-grid">
              <button type="button" className="quick-card" onClick={() => navigate("build")}>
                <span>01</span><strong>Build an app</strong><small>Generate a spec, files, and verification.</small>
              </button>
              <button type="button" className="quick-card" onClick={() => navigate("workbench")}>
                <span>02</span><strong>Open workbench</strong><small>Review code, diffs, previews, and patches.</small>
              </button>
              <button type="button" className="quick-card" onClick={() => navigate("api")}>
                <span>03</span><strong>Manage Apex API keys</strong><small>NVIDIA, OpenRouter, pull, test, activate.</small>
              </button>
              <button type="button" className="quick-card" onClick={() => navigate("docs")}>
                <span>04</span><strong>Read the docs</strong><small>Offline guides bundled with Apex.</small>
              </button>
            </div>

            <div className="grid">
              <KeyPanel providers={providers} active={active} onOpen={() => navigate("api")} />
              <ModelPanel models={models} loading={modelsLoading} />
            </div>
          </>
        );

      case "api":
        return (
          <>
            {heading}
            <ProviderManager providers={providers} active={active} onChanged={loadProviders} />
            <section className="panel">
              <div className="panel-heading">
                <div><span className="step">NOTE</span><h2>How Apex handles keys</h2></div>
                <span className="pill">Server-side only</span>
              </div>
              <p className="muted">
                The shared Apex NVIDIA key is enabled by default and never appears in the browser. Keys you add are
                encrypted with AES-256-GCM on this device, and only masked previews are returned here. A tested and
                activated model is used by the workbench through the local Apex bridge.
              </p>
              <button type="button" className="ghost setting-action" onClick={() => navigate("models")}>
                View NVIDIA routing
              </button>
            </section>
          </>
        );

      case "models":
        return (
          <>
            {heading}
            <ModelPanel models={models} loading={modelsLoading} />
          </>
        );

      case "build":
        return (
          <>
            {heading}
            <BuildPanel
              prompt={prompt}
              busy={buildBusy}
              result={result}
              onPromptChange={setPrompt}
              onBuild={() => void build()}
            />
          </>
        );

      case "workbench":
        return (
          <>
            {heading}
            {result ? (
              <Workbench result={result} />
            ) : (
              <section className="panel">
                <div className="empty large">
                  Generate an application first, or open the full workbench to start a new project.
                  <div className="empty-actions">
                    <button type="button" className="primary" onClick={() => navigate("build")}>Build an app</button>
                    <a className="ghost button-link" href={WORKBENCH_URL} target="_blank" rel="noreferrer">
                      Open full workbench ↗
                    </a>
                  </div>
                </div>
              </section>
            )}
          </>
        );

      case "plugins":
        return (
          <>
            {heading}
            <PluginsPanel workbenchUrl={WORKBENCH_URL} />
          </>
        );

      case "settings":
        return (
          <>
            {heading}
            <SettingsPanel
              theme={theme}
              density={density}
              providers={providers}
              active={active}
              onThemeChange={setTheme}
              onDensityChange={setDensity}
              onOpenApi={() => navigate("api")}
              onReset={resetPreferences}
            />
          </>
        );

      case "docs":
        return (
          <>
            {heading}
            <DocsPanel workbenchUrl={WORKBENCH_URL} />
          </>
        );
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="mark">A</div>
          <div>
            <strong>APEX</strong>
            <span>by Spyro Companies</span>
          </div>
        </div>
        <nav>
          <span className="nav-dot" />
          <span>Windows · macOS · Linux · NVIDIA NIM · OpenRouter · BYO API keys</span>
          <a className="topbar-link" href={WORKBENCH_URL} target="_blank" rel="noreferrer">Workbench ↗</a>
        </nav>
      </header>

      <div className="app-layout">
        <AppNav active={view} onSelect={navigate} workbenchUrl={WORKBENCH_URL} keyLabel={keyLabel} />
        <div className="app-main">
          {error ? <div className="error-banner">{error}</div> : null}
          {renderView()}
        </div>
      </div>

      <footer className="footer">
        Apex by Spyro Companies · NVIDIA-powered hybrid builder · Windows · macOS · Linux
      </footer>
    </div>
  );
}
