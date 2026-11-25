import type { AppSpec, GeneratedProject } from "@apex/core";
import { agentInstructions, file, jsonFile, project, readme, slugify } from "./shared";

function dashboardConfig(spec: AppSpec) {
  return {
    name: spec.name,
    summary: spec.summary,
    theme: spec.theme,
    entities: spec.entities.map((entity) => ({
      name: entity.name,
      slug: slugify(entity.name),
      description: entity.description,
      fields: entity.fields
    })),
    widgets: spec.features.map((feature) => ({
      title: feature.name,
      value: "—",
      description: feature.description
    }))
  };
}

export function generateDashboard(spec: AppSpec): GeneratedProject {
  const commands = [
    { label: "Install", command: "npm install" },
    { label: "Develop", command: "npm run dev" },
    { label: "Build", command: "npm run build" }
  ];

  return project(
    [
      file(
        "package.json",
        `${JSON.stringify(
          {
            name: slugify(spec.name),
            private: true,
            scripts: { dev: "next dev", build: "next build", start: "next start" },
            dependencies: { next: "^15.0.0", react: "^19.0.0", "react-dom": "^19.0.0" },
            devDependencies: { typescript: "^5.7.0", "@types/node": "^22.10.0", "@types/react": "^19.0.0" }
          },
          null,
          2
        )}\n`,
        "json"
      ),
      file("tsconfig.json", `${JSON.stringify({ compilerOptions: { target: "ES2022", lib: ["dom", "dom.iterable", "esnext"], strict: true, module: "esnext", moduleResolution: "bundler", jsx: "preserve", resolveJsonModule: true, noEmit: true }, include: ["**/*.ts", "**/*.tsx"] }, null, 2)}\n`, "json"),
      file("next.config.mjs", "const nextConfig = {};\nexport default nextConfig;\n", "javascript"),
      jsonFile("dashboard.config.json", dashboardConfig(spec)),
      file(
        "app/layout.tsx",
        [
          "import \"./globals.css\";",
          "",
          "export default function RootLayout({ children }: { children: React.ReactNode }) {",
          "  return <html lang=\"en\"><body>{children}</body></html>;",
          "}",
          ""
        ].join("\n"),
        "tsx"
      ),
      file(
        "app/page.tsx",
        [
          "import config from \"../dashboard.config.json\";",
          "",
          "export default function Dashboard() {",
          "  return (",
          "    <div className=\"shell\">",
          "      <aside><strong>{config.name}</strong><nav>{config.entities.map((entity) => <a key={entity.slug} href={`#${entity.slug}`}>{entity.name}</a>)}</nav></aside>",
          "      <main>",
          "        <header><h1>{config.name}</h1><p>{config.summary}</p></header>",
          "        <section className=\"widgets\">{config.widgets.map((widget) => <article key={widget.title}><span>{widget.title}</span><strong>{widget.value}</strong><small>{widget.description}</small></article>)}</section>",
          "        {config.entities.map((entity) => (",
          "          <section key={entity.slug} id={entity.slug}>",
          "            <h2>{entity.name}</h2>",
          "            <p>{entity.description || `Manage ${entity.name.toLowerCase()} records.`}</p>",
          "            <table><thead><tr>{entity.fields.map((field) => <th key={field.name}>{field.name}</th>)}</tr></thead>",
          "              <tbody><tr>{entity.fields.map((field) => <td key={field.name}>—</td>)}</tr></tbody></table>",
          "          </section>",
          "        ))}",
          "      </main>",
          "    </div>",
          "  );",
          "}",
          ""
        ].join("\n"),
        "tsx"
      ),
      file(
        "app/globals.css",
        [
          `:root { --primary: ${spec.theme.primary}; --accent: ${spec.theme.accent}; --ink: #0f172a; --muted: #64748b; --bg: #f1f5f9; }`,
          "* { box-sizing: border-box; }",
          "body { margin: 0; font-family: Inter, system-ui, sans-serif; background: var(--bg); color: var(--ink); }",
          ".shell { display: grid; grid-template-columns: 240px 1fr; min-height: 100vh; }",
          "aside { background: #0f172a; color: white; padding: 28px; }",
          "aside nav { display: grid; gap: 12px; margin-top: 32px; }",
          "aside a { color: #cbd5e1; text-decoration: none; }",
          "main { padding: 40px; width: min(1200px, 100%); }",
          "header p, section p { color: var(--muted); }",
          ".widgets { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin: 28px 0; }",
          "article, section { background: white; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; margin-bottom: 20px; }",
          "article { display: grid; gap: 8px; }",
          "article span, article small { color: var(--muted); }",
          "article strong { font-size: 30px; color: var(--primary); }",
          "table { width: 100%; border-collapse: collapse; }",
          "th, td { text-align: left; padding: 12px; border-bottom: 1px solid #e2e8f0; }",
          ""
        ].join("\n"),
        "css"
      ),
      readme(spec.name, "Next.js dashboard", commands.map((command) => command.command)),
      agentInstructions(spec.name, "Next.js dashboard", commands.map((command) => command.command))
    ],
    commands,
    ["Entities and widgets are generated from the typed spec, so data models stay consistent."]
  );
}
