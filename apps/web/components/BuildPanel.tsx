"use client";

import type { BuildResultView } from "@/lib/client-types";
import Workbench from "@/components/workbench/Workbench";

interface BuildPanelProps {
  prompt: string;
  busy: boolean;
  result: BuildResultView | null;
  onPromptChange: (value: string) => void;
  onBuild: () => void;
}

const EXAMPLES = [
  "A landing page for an AI coding school with pricing, testimonials, FAQ, and contact",
  "An internal dashboard for a delivery company with drivers, vehicles, and jobs",
  "A Python API for a book club with books, members, meetings, and reviews"
];

export default function BuildPanel({ prompt, busy, result, onPromptChange, onBuild }: BuildPanelProps) {
  return (
    <section className="panel build-panel">
      <div className="panel-heading">
        <div>
          <span className="step">03</span>
          <h2>Build an app</h2>
        </div>
        <span className="pill">Spec → blueprint → verify</span>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          onBuild();
        }}
      >
        <label htmlFor="prompt">What should we build?</label>
        <textarea
          id="prompt"
          rows={4}
          value={prompt}
          placeholder="Describe the app, website, dashboard, or API..."
          onChange={(event) => onPromptChange(event.target.value)}
        />
        <div className="examples">
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="example" onClick={() => onPromptChange(example)}>
              {example.length > 58 ? `${example.slice(0, 58)}...` : example}
            </button>
          ))}
        </div>
        <button className="primary wide" type="submit" disabled={busy || !prompt.trim()}>
          {busy ? "Building..." : "Generate application"}
        </button>
      </form>

      {!result ? (
        <div className="empty large">Your generated spec, files, and verification report will appear here.</div>
      ) : (
        <div className="result">
          <div className="result-summary">
            <div>
              <span>Spec</span>
              <strong>{result.spec.name}</strong>
              <p>{result.spec.summary}</p>
            </div>
            <div>
              <span>Kind</span>
              <strong>{result.spec.kind}</strong>
              <p>{result.spec.audience}</p>
            </div>
            <div>
              <span>Verification</span>
              <strong className={result.verification.ok ? "good-text" : "bad-text"}>
                {result.verification.ok ? "Passed" : "Issues"}
              </strong>
              <p>{result.verification.checks.filter((check) => check.ok).length}/{result.verification.checks.length} checks</p>
            </div>
          </div>

          <Workbench result={result} />
        </div>
      )}
    </section>
  );
}
