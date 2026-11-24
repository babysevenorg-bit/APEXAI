"use client";

interface DocsPanelProps {
  workbenchUrl: string;
}

const DOCS = [
  { title: "Apex manual", href: "apex-docs/index.html", body: "Start here: local setup, first build, and the Apex workflow." },
  { title: "Prompting effectively", href: "apex-docs/prompting-effectively.html", body: "Write prompts that produce clean, reviewable projects." },
  { title: "Hosting", href: "apex-docs/hosting.html", body: "Run Apex on Windows, macOS, Linux, and server hosts." },
  { title: "Plugins", href: "apex-docs/plugins.html", body: "Extend the workbench with local and community integrations." },
  { title: "Token efficiency", href: "apex-docs/token-efficiency.html", body: "Keep model costs and output quality predictable." },
  { title: "Browser notes", href: "apex-docs/browser-notes.html", body: "Browser requirements for WebContainer preview and terminal." },
  { title: "Mobile apps", href: "apex-docs/mobile-apps.html", body: "Notes on building mobile targets from the workbench." },
  { title: "Release notes", href: "apex-docs/releases.html", body: "What changed in the current Apex foundation release." },
  { title: "Bug report", href: "apex-docs/bug-report.html", body: "Collect local diagnostics and report an Apex issue." }
];

export default function DocsPanel({ workbenchUrl }: DocsPanelProps) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <span className="step">DOC</span>
          <h2>Bundled documentation</h2>
        </div>
        <span className="pill">Offline-ready</span>
      </div>
      <p className="muted">
        These guides ship with Apex and open from the local workbench. No external support site is required.
      </p>

      <div className="docs-grid">
        {DOCS.map((doc) => (
          <a className="doc-card" href={`${workbenchUrl}/${doc.href}`} target="_blank" rel="noreferrer" key={doc.title}>
            <strong>{doc.title}</strong>
            <span>{doc.body}</span>
            <small>Open guide ↗</small>
          </a>
        ))}
      </div>
    </section>
  );
}
