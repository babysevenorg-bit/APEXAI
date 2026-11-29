"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ClipboardEvent } from "react";
import type {
  ActiveProviderView,
  ProviderId,
  ProviderModelView,
  ProviderStatusView,
  ProviderTestResult
} from "@/lib/client-types";

interface ProviderManagerProps {
  providers: ProviderStatusView[];
  active: ActiveProviderView | null;
  onChanged: () => void | Promise<void>;
}

interface TestState {
  model: string;
  ok: boolean;
  message: string;
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? `Request failed (${response.status}).`;
}

export default function ProviderManager({ providers, active, onChanged }: ProviderManagerProps) {
  const initialProvider: ProviderId = active?.provider ?? providers.find((item) => item.configured)?.id ?? "nvidia";
  const [selected, setSelected] = useState<ProviderId>(initialProvider);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(() => providers.find((item) => item.id === initialProvider)?.baseUrl ?? "");
  const [awsRegion, setAwsRegion] = useState("");
  const [awsAccessKeyId, setAwsAccessKeyId] = useState("");
  const [awsSecretAccessKey, setAwsSecretAccessKey] = useState("");
  const [awsSessionToken, setAwsSessionToken] = useState("");
  const [models, setModels] = useState<ProviderModelView[]>([]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [activating, setActivating] = useState<string | null>(null);
  const [testState, setTestState] = useState<TestState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [autoConnect, setAutoConnect] = useState(true);
  const [autoRunning, setAutoRunning] = useState(false);

  const status = useMemo(
    () => providers.find((item) => item.id === selected) ?? null,
    [providers, selected]
  );
  const isAwsProvider = status?.credentialKind === "aws";

  const loadModels = useCallback(
    async (provider: ProviderId, options?: { silent?: boolean }) => {
      setModelsLoading(true);
      if (!options?.silent) setNotice(null);
      try {
        const response = await fetch(`/api/providers/models?provider=${provider}`, { cache: "no-store" });
        if (!response.ok) {
          setModels([]);
          setModelsLoaded(false);
          if (!options?.silent && response.status !== 401) setNotice(await readError(response));
          return;
        }
        const payload = (await response.json()) as { models: ProviderModelView[] };
        setModels(payload.models);
        setModelsLoaded(true);
      } catch (caught) {
        if (!options?.silent) {
          setNotice(caught instanceof Error ? caught.message : String(caught));
        }
      } finally {
        setModelsLoading(false);
      }
    },
    []
  );

  const runAutoSetup = useCallback(
    async (provider: ProviderId) => {
      setAutoRunning(true);
      setNotice(null);
      try {
        const response = await fetch("/api/providers/auto", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider })
        });
        const payload = (await response.json()) as {
          ok?: boolean;
          model?: string;
          source?: "user" | "apex";
          tried?: string[];
          error?: string;
        };
        if (!response.ok || !payload.ok || !payload.model) {
          throw new Error(payload.error ?? await readError(response));
        }
        await onChanged();
        setTestState({
          model: payload.model,
          ok: true,
          message: `OK · auto-detected after ${payload.tried?.length ?? 1} attempt(s)`
        });
        const keyNote = payload.source === "apex" ? " using the free Apex key" : " using your key";
        setNotice(
          `Auto-selected ${payload.model}${keyNote}. You can still test and activate any other model above.`
        );
        return true;
      } catch (caught) {
        setNotice(caught instanceof Error ? caught.message : String(caught));
        return false;
      } finally {
        setAutoRunning(false);
      }
    },
    [onChanged]
  );

  useEffect(() => {
    const providerStatus = providers.find((item) => item.id === selected);
    setBaseUrl(providerStatus?.baseUrl ?? "");
    setApiKey("");
    setAwsRegion("");
    setAwsAccessKeyId("");
    setAwsSecretAccessKey("");
    setAwsSessionToken("");
    setModels([]);
    setModelsLoaded(false);
    setTestState(null);
    if (providerStatus?.configured) void loadModels(selected, { silent: true });
  }, [selected, providers, loadModels]);

  const chooseProvider = (provider: ProviderId) => {
    setSelected(provider);
    setNotice(null);
  };

  const saveKey = async (keyOverride?: string) => {
    const key = (keyOverride ?? apiKey).trim();
    const body = isAwsProvider
      ? {
          provider: selected,
          region: awsRegion.trim(),
          accessKeyId: awsAccessKeyId.trim(),
          secretAccessKey: awsSecretAccessKey.trim(),
          sessionToken: awsSessionToken.trim()
        }
      : { provider: selected, apiKey: key, baseUrl };

    if (isAwsProvider ? !awsAccessKeyId.trim() || !awsSecretAccessKey.trim() : !key) {
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!response.ok) throw new Error(await readError(response));
      setApiKey("");
      setAwsSecretAccessKey("");
      await onChanged();
      setNotice("Credentials verified and saved on the Apex server. Pulling models...");
      await loadModels(selected);
      if (autoConnect) {
        await runAutoSetup(selected);
      }
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  };

  const handleKeyPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text").trim();

    if (
      !autoConnect ||
      saving ||
      autoRunning ||
      isAwsProvider ||
      (status?.baseUrlRequired && !baseUrl.trim()) ||
      pasted.length < 12 ||
      /\s/.test(pasted)
    ) {
      return;
    }

    event.preventDefault();
    setApiKey(pasted);
    void saveKey(pasted);
  };

  const removeKey = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/providers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: selected })
      });
      if (!response.ok) throw new Error(await readError(response));
      setModels([]);
      setModelsLoaded(false);
      setTestState(null);
      await onChanged();
      setNotice("Stored credentials removed. A shared Apex key may still be active.");
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  };

  const testModel = async (model: string) => {
    setTesting(model);
    setNotice(null);
    setTestState({ model, ok: false, message: "Testing..." });
    try {
      const response = await fetch("/api/providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: selected, model })
      });
      const payload = (await response.json()) as ProviderTestResult;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? await readError(response));
      }
      setTestState({
        model,
        ok: true,
        message: `OK · ${payload.latencyMs ?? 0} ms · ${payload.content ?? ""}`.slice(0, 220)
      });
    } catch (caught) {
      setTestState({
        model,
        ok: false,
        message: caught instanceof Error ? caught.message : String(caught)
      });
    } finally {
      setTesting(null);
    }
  };

  const activateModel = async (model: string) => {
    setActivating(model);
    setNotice(null);
    try {
      const response = await fetch("/api/providers/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: selected,
          model,
          tested: testState?.model === model && testState.ok
        })
      });
      if (!response.ok) throw new Error(await readError(response));
      await onChanged();
      setNotice(`${model} is now active. The workbench will use it for new chats.`);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setActivating(null);
    }
  };

  const clearActive = async () => {
    setNotice(null);
    try {
      const response = await fetch("/api/providers/active", { method: "DELETE" });
      if (!response.ok) throw new Error(await readError(response));
      await onChanged();
      setNotice("Activation cleared. The workbench is back to the shared Apex key.");
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const activeLabel = active
    ? `${providers.find((item) => item.id === active.provider)?.shortLabel ?? active.provider} · ${active.model}${
        active.credentialSource === "apex" ? " · free key" : ""
      }`
    : "None";

  return (
    <section className="panel provider-manager">
      <div className="panel-heading">
        <div>
          <span className="step">KEY</span>
          <h2>Apex API Keys</h2>
        </div>
        <span className={`pill${active ? " good" : ""}`}>{active ? "Model active" : "No active model"}</span>
      </div>

      <p className="muted">
        Add a provider key or AWS credentials and Apex will pull the catalog and auto-pick the first model that answers.
        You stay free to test and activate any model in the list. Credentials stay encrypted on the Apex server; only
        masked previews come back here.
      </p>

      <div className="active-provider">
        <span>Active for workbench</span>
        <code title={active?.model}>{activeLabel}</code>
        {active ? (
          <button type="button" className="ghost small" onClick={() => void clearActive()}>
            Clear
          </button>
        ) : null}
      </div>

      <div className="provider-tabs" role="tablist" aria-label="Apex providers">
        {providers.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected === item.id}
            className={`provider-tab${selected === item.id ? " active" : ""}`}
            disabled={autoRunning || saving}
            onClick={() => chooseProvider(item.id)}
          >
            <strong>{item.shortLabel}</strong>
            <small>{item.configured ? (item.source === "apex" ? "Free key" : "Connected") : "Not connected"}</small>
          </button>
        ))}
      </div>

      {status ? (
        <>
          <div className="provider-status-row">
            <span>Active credentials</span>
            <code>{status.maskedApiKey ?? "None"}</code>
            <a href={status.docsUrl} target="_blank" rel="noreferrer">Get a key ↗</a>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveKey();
            }}
          >
            {isAwsProvider ? (
              <>
                <label htmlFor={`provider-region-${selected}`}>AWS region</label>
                <input
                  id={`provider-region-${selected}`}
                  value={awsRegion}
                  onChange={(event) => setAwsRegion(event.target.value)}
                  placeholder="us-east-1"
                />

                <label htmlFor={`provider-access-key-${selected}`}>Access key ID</label>
                <input
                  id={`provider-access-key-${selected}`}
                  autoComplete="off"
                  spellCheck={false}
                  value={awsAccessKeyId}
                  onChange={(event) => setAwsAccessKeyId(event.target.value)}
                  placeholder="AKIA..."
                />

                <label htmlFor={`provider-secret-key-${selected}`}>Secret access key</label>
                <input
                  id={`provider-secret-key-${selected}`}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={awsSecretAccessKey}
                  onChange={(event) => setAwsSecretAccessKey(event.target.value)}
                  placeholder="AWS secret access key"
                />

                <label htmlFor={`provider-session-token-${selected}`}>Session token (optional)</label>
                <input
                  id={`provider-session-token-${selected}`}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={awsSessionToken}
                  onChange={(event) => setAwsSessionToken(event.target.value)}
                  placeholder="For temporary credentials"
                />
              </>
            ) : (
              <>
                <label htmlFor={`provider-key-${selected}`}>
                  {status.userConfigured ? "Replace API key" : "API key"}
                </label>
                <input
                  id={`provider-key-${selected}`}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={status.keyPlaceholder}
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  onPaste={handleKeyPaste}
                />

                <label htmlFor={`provider-url-${selected}`}>Base URL</label>
                <input
                  id={`provider-url-${selected}`}
                  type="url"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder={status.baseUrlRequired ? "https://.../v1" : undefined}
                />
              </>
            )}

            <label className="auto-toggle">
              <input
                type="checkbox"
                checked={autoConnect}
                disabled={autoRunning || saving}
                onChange={(event) => setAutoConnect(event.target.checked)}
              />
              <span>Auto-connect on paste and pick a working model</span>
            </label>

            <div className="row">
              <button
                className="primary"
                type="submit"
                disabled={
                  saving ||
                  (isAwsProvider
                    ? !awsAccessKeyId.trim() || !awsSecretAccessKey.trim()
                    : !apiKey.trim() || (status.baseUrlRequired && !baseUrl.trim()))
                }
              >
                {saving ? "Verifying..." : "Save & pull models"}
              </button>
              <button
                className="ghost"
                type="button"
                disabled={modelsLoading || !status.configured}
                onClick={() => void loadModels(selected)}
              >
                {modelsLoading ? "Pulling..." : "Pull models"}
              </button>
              <button
                className="ghost"
                type="button"
                disabled={autoRunning || saving || !status.configured}
                onClick={() => void runAutoSetup(selected)}
              >
                {autoRunning ? "Detecting..." : "Auto-pick working model"}
              </button>
              {status.userConfigured ? (
                <button className="ghost" type="button" onClick={() => void removeKey()} disabled={saving}>
                  Remove key
                </button>
              ) : null}
            </div>
          </form>
        </>
      ) : null}

      {notice ? (
        <div className={notice.startsWith("Key") || notice.startsWith("Auto-") ? "notice" : "notice warn"}>
          {notice}
        </div>
      ) : null}

      <div className="model-section">
        <div className="hybrid-heading">
          <h3>Pulled models</h3>
          <span>{modelsLoaded ? `${models.filter((model) => model.usable).length}/${models.length} usable` : "Not loaded"}</span>
        </div>

        {modelsLoading ? <p className="muted">Pulling the model catalog from {selected}...</p> : null}

        {!modelsLoading && !modelsLoaded ? (
          <div className="empty">Save a key or press “Pull models” to see available models.</div>
        ) : null}

        {!modelsLoading && modelsLoaded && models.length === 0 ? (
          <div className="empty">No models were returned by this provider.</div>
        ) : null}

        {models.length > 0 ? (
          <div className="model-list">
            {models.map((model) => {
              const isActive = active?.provider === selected && active.model === model.id;
              const passedTest = testState?.model === model.id && testState.ok;
              return (
                <div className="model-row" key={model.id}>
                  <div className="model-info">
                    <code title={model.id}>{model.id}</code>
                    <div className="model-tags">
                      <span className={`tier ${model.tier}`}>{model.tier}</span>
                      <span className="tag">{model.vendor}</span>
                      {model.capabilities.code ? <span className="tag">code</span> : null}
                      {model.capabilities.tools ? <span className="tag">tools</span> : null}
                      {model.capabilities.reasoning ? <span className="tag">reasoning</span> : null}
                      {!model.usable ? <span className="tag blocked">{model.rejectReason}</span> : null}
                      {isActive ? <span className="tag active">active</span> : null}
                      {passedTest ? <span className="tag tested">tested</span> : null}
                    </div>
                    {testState?.model === model.id ? (
                      <div className={`test-result${testState.ok ? " good-text" : " bad-text"}`}>
                        {testState.message}
                      </div>
                    ) : null}
                  </div>
                  <div className="model-actions">
                    <button
                      type="button"
                      className="ghost small"
                      disabled={testing !== null || !model.usable}
                      onClick={() => void testModel(model.id)}
                    >
                      {testing === model.id ? "Testing..." : "Test"}
                    </button>
                    <button
                      type="button"
                      className="primary small"
                      disabled={activating !== null || isActive || (!model.usable && !isActive) || !passedTest}
                      title={passedTest || isActive ? undefined : "Test this model first"}
                      onClick={() => void activateModel(model.id)}
                    >
                      {activating === model.id ? "Activating..." : isActive ? "Active" : "Activate"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}
