"use client";

import { useCallback, useEffect, useState } from "react";
import AppNav, { type ViewId } from "@/components/AppNav";
import BuildPanel from "@/components/BuildPanel";
import DocsPanel from "@/components/DocsPanel";
import KeyPanel from "@/components/KeyPanel";
import ModelPanel from "@/components/ModelPanel";
import PluginsPanel from "@/components/PluginsPanel";
import SettingsPanel, { type DensityChoice, type ThemeChoice } from "@/components/SettingsPanel";
import Workbench from "@/components/workbench/Workbench";
import type { BuildResultView, CredentialStatus, ModelsResponse } from "@/lib/client-types";

const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";
const WORKBENCH_URL = process.env.NEXT_PUBLIC_WORKBENCH_URL ?? "http://localhost:5173";

const VIEW_META: Record<ViewId, { kicker: string; title: string; description: string }> = {
  overview: {
    kicker: "Foundation release",
    title: "Turn a phrase into a real application.",
    description:
      "Apex by Spyro Companies discovers the models your key can access, assigns each pipeline stage to the right model, and builds a deterministic project — locally on Windows, macOS, or Linux."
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
    title: "API & Keys",
    description: "Use the shared free NVIDIA key or add your own. Keys stay on the Apex server and are never sent back."
  },
  models: {
    kicker: "Configure",
    title: "NVIDIA models",
    description: "Review the verified chat model catalog available to the current Apex server configuration."
  },
  plugins: {
    kicker: "Configure",
    title: "Plugins & integrations",
    description: "Jump to the workbench guides for providers, source control, backend services, and deployment."
  },
  settings: {
    kicker: "Configure",
    title: "Apex settings",
    description: "Manage local dashboard preferences, review API settings, and inspect this Apex build."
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
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URL);
  const [status, setStatus] = useState<CredentialStatus | null>(null);
  const [models, setModels] = useState<ModelsResponse | null>(null);
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<BuildResultView | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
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

  const loadStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/credentials", { cache: "no-store" });
      if (!response.ok) return;
      const payload = (await response.json()) as CredentialStatus;
      setStatus(payload);
      setBaseUrl(payload.baseUrl ?? DEFAULT_BASE_URL);
      if (payload.configured) {
        await loadModels();
      } else {
        setModels(null);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [loadModels]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const saveKey = async () => {
    setKeyBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey, baseUrl })
      });
      if (!response.ok) throw new Error(await readError(response));
      setApiKey("");
      await loadStatus();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setKeyBusy(false);
    }
  };

  const removeKey = async () => {
    setKeyBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/credentials", { method: "DELETE" });
      if (!response.ok) throw new Error(await readError(response));
      setResult(null);
      await loadStatus();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setKeyBusy(false);
    }
  };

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

  const keyLabel =
    status?.source === "apex" && !status.userConfigured
      ? "Free key"
      : status?.configured
        ? "BYO key"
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
                <span>03</span><strong>Manage API key</strong><small>Use the free key or add your own NVIDIA key.</small>
              </button>
              <button type="button" className="quick-card" onClick={() => navigate("docs")}>
                <span>04</span><strong>Read the docs</strong><small>Offline guides bundled with Apex.</small>
              </button>
            </div>

            <div className="grid">
              <KeyPanel
                apiKey={apiKey}
                baseUrl={baseUrl}
                status={status}
                busy={keyBusy}
                onApiKeyChange={setApiKey}
                onBaseUrlChange={setBaseUrl}
                onSave={() => void saveKey()}
                onRemove={() => void removeKey()}
              />
              <ModelPanel models={models} loading={modelsLoading} />
            </div>
          </>
        );

      case "api":
        return (
          <>
            {heading}
            <div className="settings-stack">
              <KeyPanel
                apiKey={apiKey}
                baseUrl={baseUrl}
                status={status}
                busy={keyBusy}
                onApiKeyChange={setApiKey}
                onBaseUrlChange={setBaseUrl}
                onSave={() => void saveKey()}
                onRemove={() => void removeKey()}
              />
              <section className="panel">
                <div className="panel-heading">
                  <div><span className="step">NOTE</span><h2>How Apex handles keys</h2></div>
                  <span className="pill">Server-side only</span>
                </div>
                <p className="muted">
                  The shared Apex key is enabled by default and never appears in the browser. If you add your own key,
                  it is encrypted on this machine and only a masked preview is returned to the dashboard.
                </p>
                <button type="button" className="ghost setting-action" onClick={() => navigate("models")}>
                  View available models
                </button>
              </section>
            </div>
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
              baseUrl={baseUrl}
              status={status}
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
          <span>Windows · macOS · Linux · NVIDIA NIM · BYO API key</span>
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
