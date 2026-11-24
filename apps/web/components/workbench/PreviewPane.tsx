"use client";

import type { BuildResultView } from "@/lib/client-types";

interface PreviewPaneProps {
  result: BuildResultView;
}

function Section({ kind, name }: { kind: string; name: string }) {
  switch (kind) {
    case "header":
      return (
        <div className="preview-hero" style={{ padding: 14, borderRadius: 10 }}>
          <strong>{name}</strong>
        </div>
      );
    case "hero":
      return (
        <div className="preview-hero">
          <h1 style={{ color: "white" }}>{name}</h1>
          <p>AI-generated hero section from your typed app specification.</p>
          <span className="preview-badge" style={{ background: "rgba(255,255,255,0.16)", color: "white" }}>
            Built with Apex
          </span>
        </div>
      );
    case "features":
      return (
        <div className="preview-grid">
          {["Fast by default", "Adaptive models", "Verified output"].map((feature) => (
            <div className="preview-card" key={feature}>
              <strong>{feature}</strong>
              <span>Generated from the features in your spec.</span>
            </div>
          ))}
        </div>
      );
    case "pricing":
      return (
        <div className="preview-grid">
          {["Starter", "Pro", "Team"].map((plan, index) => (
            <div className="preview-card" key={plan}>
              <strong>{plan}</strong>
              <span>{index === 1 ? "$49/month" : index === 2 ? "$149/month" : "Free"}</span>
            </div>
          ))}
        </div>
      );
    case "testimonials":
      return (
        <div className="preview-grid">
          {["“Shipped in a day.”", "“Better than our old workflow.”"].map((quote) => (
            <div className="preview-card" key={quote}>
              <span>{quote}</span>
            </div>
          ))}
        </div>
      );
    case "faq":
      return (
        <div className="preview-card">
          <strong>FAQ</strong>
          <span>Questions generated from your app audience.</span>
        </div>
      );
    case "contact":
      return (
        <div className="preview-card">
          <strong>Contact</strong>
          <span>Name · Email · Message · Send</span>
        </div>
      );
    case "footer":
      return <p style={{ fontSize: 12 }}>© {new Date().getFullYear()} {name}</p>;
    default:
      return (
        <div className="preview-card">
          <strong>{name}</strong>
          <span>Section: {kind}</span>
        </div>
      );
  }
}

export default function PreviewPane({ result }: PreviewPaneProps) {
  const page = result.spec.pages[0];

  return (
    <div className="preview-shell">
      <div className="preview-bar">
        <span className="preview-dot" />
        <span className="preview-dot" />
        <span className="preview-dot" />
        <span className="preview-url">
          apex://preview/{result.spec.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
        </span>
      </div>
      <div className="preview-page">
        <span className="preview-badge">{result.spec.kind} · static preview</span>
        {page ? (
          <>
            <h1 style={{ marginTop: 16 }}>{page.name}</h1>
            <p>{result.spec.summary}</p>
            <div style={{ display: "grid", gap: 16, marginTop: 18 }}>
              {page.sections.map((section, index) => (
                <Section key={`${section}-${index}`} kind={section} name={page.name} />
              ))}
            </div>
          </>
        ) : (
          <>
            <h1 style={{ marginTop: 16 }}>{result.spec.name}</h1>
            <p>{result.spec.summary}</p>
            <div className="preview-grid">
              {result.spec.entities.map((entity) => (
                <div className="preview-card" key={entity.name}>
                  <strong>{entity.name}</strong>
                  <span>{entity.fields.map((field) => field.name).join(" · ")}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
