"use client";

interface PluginsPanelProps {
  workbenchUrl: string;
}

const PLUGINS = [
  {
    title: "AI providers",
    body: "Connect NVIDIA NIM, OpenAI-compatible endpoints, and other model providers from the workbench settings.",
    href: "apex-docs/index.html"
  },
  {
    title: "Source control",
    body: "Authenticate with GitHub or GitLab, publish projects, and manage repositories from the workbench.",
    href: "apex-docs/hosting.html"
  },
  {
    title: "Data & backend",
    body: "Attach Supabase or other services to generated projects and keep credentials on the server.",
    href: "apex-docs/supabase.html"
  },
  {
    title: "Deployment",
    body: "Review hosting workflows for Netlify and other static or serverless targets.",
    href: "apex-docs/netlify.html"
  },
  {
    title: "Community catalog",
    body: "Browse the bundled plugin catalog and learn how to extend the workbench locally.",
    href: "apex-docs/plugins.html"
  }
];

export default function PluginsPanel({ workbenchUrl }: PluginsPanelProps) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <span className="step">EXT</span>
          <h2>Plugins & integrations</h2>
        </div>
        <a className="pill pill-link" href={`${workbenchUrl}/apex-docs/plugins.html`} target="_blank" rel="noreferrer">
          Plugin guide ↗
        </a>
      </div>
      <p className="muted">
        Apex keeps the full plugin manager inside the workbench so credentials stay in the local app. Use these
        shortcuts to jump to the right setup guide, then open the workbench to configure the integration.
      </p>

      <div className="plugin-grid">
        {PLUGINS.map((plugin) => (
          <article className="plugin-card" key={plugin.title}>
            <h3>{plugin.title}</h3>
            <p>{plugin.body}</p>
            <a href={`${workbenchUrl}/${plugin.href}`} target="_blank" rel="noreferrer">
              Open guide ↗
            </a>
          </article>
        ))}
      </div>

      <div className="notice plugin-cta">
        <strong>Ready to configure?</strong>
        <span> Open the full workbench, then select the gear icon to manage providers and plugins.</span>
        <a href={workbenchUrl} target="_blank" rel="noreferrer">Launch workbench ↗</a>
      </div>
    </section>
  );
}
