"use client";

import type { CredentialStatus } from "@/lib/client-types";

interface KeyPanelProps {
  apiKey: string;
  baseUrl: string;
  status: CredentialStatus | null;
  busy: boolean;
  onApiKeyChange: (value: string) => void;
  onBaseUrlChange: (value: string) => void;
  onSave: () => void;
  onRemove: () => void;
}

export default function KeyPanel({
  apiKey,
  baseUrl,
  status,
  busy,
  onApiKeyChange,
  onBaseUrlChange,
  onSave,
  onRemove
}: KeyPanelProps) {
  const usingFreeKey = status?.source === "apex" && !status.userConfigured;
  const pillLabel = usingFreeKey
    ? "Apex free key"
    : status?.configured
      ? "Your key active"
      : "Not connected";

  return (
    <section className="panel key-panel">
      <div className="panel-heading">
        <div>
          <span className="step">01</span>
          <h2>NVIDIA model access</h2>
        </div>
        <span className={`pill ${status?.configured ? "good" : ""}`}>{pillLabel}</span>
      </div>

      <p className="muted">
        {usingFreeKey
          ? "Apex is running on a shared free NVIDIA key. Add your own key anytime to override it."
          : "Add your own NVIDIA NIM key. It is encrypted server-side and never sent back to the browser."}
      </p>

      <details className="key-details">
        <summary>{status?.userConfigured ? "Update your key" : "Use your own key (optional)"}</summary>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
        >
          <label htmlFor="api-key">API key</label>
          <input
            id="api-key"
            type="password"
            autoComplete="off"
            placeholder="nvapi-..."
            value={apiKey}
            onChange={(event) => onApiKeyChange(event.target.value)}
          />

          <label htmlFor="base-url">NIM base URL</label>
          <input
            id="base-url"
            type="url"
            value={baseUrl}
            onChange={(event) => onBaseUrlChange(event.target.value)}
            placeholder="https://integrate.api.nvidia.com/v1"
          />

          <div className="row">
            <button className="primary" type="submit" disabled={busy || !apiKey.trim()}>
              {busy ? "Verifying..." : "Save and discover models"}
            </button>
            {status?.userConfigured ? (
              <button className="ghost" type="button" onClick={onRemove} disabled={busy}>
                Remove
              </button>
            ) : null}
          </div>
        </form>
      </details>

      {status?.configured ? (
        <div className="status-line">
          <span>Active key: {status.maskedApiKey}</span>
          <span>
            {status.source === "apex"
              ? "Free Apex key"
              : status.productionSecret
                ? "Encrypted at rest"
                : "Development secret"}
          </span>
        </div>
      ) : (
        <div className="notice">
          No key available. Add a key from <strong>build.nvidia.com</strong> or set{" "}
          <code>NVIDIA_API_KEY</code> server-side.
        </div>
      )}
    </section>
  );
}
