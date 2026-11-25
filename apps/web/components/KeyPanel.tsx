"use client";

import type { ActiveProviderView, ProviderStatusView } from "@/lib/client-types";

interface KeyPanelProps {
  providers: ProviderStatusView[];
  active: ActiveProviderView | null;
  onOpen: () => void;
}

export default function KeyPanel({ providers, active, onOpen }: KeyPanelProps) {
  const connected = providers.filter((item) => item.configured).length;

  return (
    <section className="panel key-panel">
      <div className="panel-heading">
        <div>
          <span className="step">01</span>
          <h2>Apex API keys</h2>
        </div>
        <span className={`pill${active ? " good" : ""}`}>
          {active ? "Model active" : `${connected}/${providers.length || 2} connected`}
        </span>
      </div>

      <p className="muted">
        Add NVIDIA or OpenRouter keys, pull their models, test one, and activate it. Keys are encrypted on the Apex
        server and never returned to the browser.
      </p>

      <div className="provider-mini-list">
        {providers.map((item) => (
          <div className="provider-mini" key={item.id}>
            <span>{item.shortLabel}</span>
            <code>{item.maskedApiKey ?? "None"}</code>
            <small>{item.source === "apex" ? "Free key" : item.configured ? "Connected" : "Not connected"}</small>
          </div>
        ))}
      </div>

      {active ? (
        <div className="active-provider compact">
          <span>Active model</span>
          <code title={active.model}>{active.model}</code>
        </div>
      ) : null}

      <button type="button" className="primary setting-action wide" onClick={onOpen}>
        Open Apex API Keys
      </button>
    </section>
  );
}
