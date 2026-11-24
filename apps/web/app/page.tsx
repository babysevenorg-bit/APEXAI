"use client";

import { useCallback, useEffect, useState } from "react";
import BuildPanel from "@/components/BuildPanel";
import KeyPanel from "@/components/KeyPanel";
import ModelPanel from "@/components/ModelPanel";
import type { BuildResultView, CredentialStatus, ModelsResponse } from "@/lib/client-types";

const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? `Request failed (${response.status}).`;
}

export default function Home() {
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
          Windows · macOS · Linux · NVIDIA NIM · BYO API key
        </nav>
      </header>

      <main className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Foundation release</span>
          <h1>Turn a phrase into a real application.</h1>
          <p>
            Apex by Spyro Companies discovers the models your key can access, assigns each pipeline stage
            to the right model, generates a typed spec, and builds a deterministic project — locally on
            Windows, macOS, or Linux.
          </p>
        </div>
        <div className="hero-card">
          <div><span>Input</span><strong>Idea</strong></div>
          <div className="arrow">→</div>
          <div><span>Model layer</span><strong>Routing</strong></div>
          <div className="arrow">→</div>
          <div><span>Output</span><strong>Verified app</strong></div>
        </div>
      </main>

      {error ? <div className="error-banner">{error}</div> : null}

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

      <BuildPanel
        prompt={prompt}
        busy={buildBusy}
        result={result}
        onPromptChange={setPrompt}
        onBuild={() => void build()}
      />

      <footer className="footer">
        Apex by Spyro Companies · NVIDIA-powered hybrid builder · Windows · macOS · Linux
      </footer>
    </div>
  );
}
