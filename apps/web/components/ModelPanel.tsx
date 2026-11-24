"use client";

import type { AgentRole, ModelsResponse } from "@/lib/client-types";

interface ModelPanelProps {
  models: ModelsResponse | null;
  loading: boolean;
}

const ROLE_LABELS: Record<AgentRole, string> = {
  classifier: "Classifier",
  planner: "Planner",
  coder: "Coder",
  repair: "Repair",
  summarizer: "Summarizer",
  vision: "Vision"
};

export default function ModelPanel({ models, loading }: ModelPanelProps) {
  return (
    <section className="panel model-panel">
      <div className="panel-heading">
        <div>
          <span className="step">02</span>
          <h2>Adaptive model routing</h2>
        </div>
        {models ? <span className="pill">{models.usable}/{models.total} usable</span> : null}
      </div>

      {loading ? <p className="muted">Reading your NVIDIA model catalog...</p> : null}

      {!loading && !models ? (
        <div className="empty">Save an API key to discover available models.</div>
      ) : null}

      {models ? (
        <>
          <div className="route-grid">
            {(Object.entries(models.recommendations) as Array<[AgentRole, string]>).map(([role, modelId]) => (
              <div className="route" key={role}>
                <span>{ROLE_LABELS[role]}</span>
                <strong title={modelId}>{modelId}</strong>
              </div>
            ))}
          </div>

          <details className="catalog">
            <summary>Show discovered catalog</summary>
            <div className="catalog-list">
              {models.models.map((model) => (
                <div className="catalog-row" key={model.id}>
                  <span className={`tier ${model.tier}`}>{model.tier}</span>
                  <code>{model.id}</code>
                  {model.capabilities.code ? <span className="tag">code</span> : null}
                  {model.capabilities.vision ? <span className="tag">vision</span> : null}
                  {model.capabilities.reasoning ? <span className="tag">reasoning</span> : null}
                  {!model.usable ? <span className="tag blocked">{model.rejectReason}</span> : null}
                </div>
              ))}
            </div>
          </details>
        </>
      ) : null}
    </section>
  );
}
