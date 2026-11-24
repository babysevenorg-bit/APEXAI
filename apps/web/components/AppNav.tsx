"use client";

export type ViewId =
  | "overview"
  | "build"
  | "workbench"
  | "api"
  | "models"
  | "plugins"
  | "settings"
  | "docs";

interface AppNavProps {
  active: ViewId;
  onSelect: (view: ViewId) => void;
  workbenchUrl: string;
  keyLabel: string;
}

type IconName =
  | "grid"
  | "sparkles"
  | "layers"
  | "key"
  | "cpu"
  | "plug"
  | "sliders"
  | "book";

const GROUPS: Array<{
  label: string;
  items: Array<{ id: ViewId; label: string; icon: IconName; hint?: string }>;
}> = [
  {
    label: "Workspace",
    items: [
      { id: "overview", label: "Overview", icon: "grid" },
      { id: "build", label: "Build an app", icon: "sparkles" },
      { id: "workbench", label: "Workbench", icon: "layers" }
    ]
  },
  {
    label: "Configure",
    items: [
      { id: "api", label: "API & Keys", icon: "key" },
      { id: "models", label: "Models", icon: "cpu" },
      { id: "plugins", label: "Plugins", icon: "plug" },
      { id: "settings", label: "Settings", icon: "sliders" }
    ]
  },
  {
    label: "Resources",
    items: [{ id: "docs", label: "Documentation", icon: "book" }]
  }
];

function NavIcon({ name }: { name: IconName }) {
  const common = {
    width: 17,
    height: 17,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true
  };

  switch (name) {
    case "grid":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "sparkles":
      return (
        <svg {...common}>
          <path d="M12 3l1.7 4.8L18.5 9.5 13.7 11.2 12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z" />
          <path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8L19 15Z" />
        </svg>
      );
    case "layers":
      return (
        <svg {...common}>
          <path d="m12 3 9 5-9 5-9-5 9-5Z" />
          <path d="m3 13 9 5 9-5" />
        </svg>
      );
    case "key":
      return (
        <svg {...common}>
          <circle cx="8" cy="15" r="4" />
          <path d="m11 12 8-8 2 2-2 2 2 2-3 3-2-2-2 2" />
        </svg>
      );
    case "cpu":
      return (
        <svg {...common}>
          <rect x="6" y="6" width="12" height="12" rx="2" />
          <path d="M9 1v4m6-4v4M9 19v4m6-4v4M1 9h4m-4 6h4m14-6h4m-4 6h4" />
        </svg>
      );
    case "plug":
      return (
        <svg {...common}>
          <path d="M9 3v5m6-5v5M7 8h10v3a5 5 0 0 1-10 0V8Zm5 8v5" />
        </svg>
      );
    case "sliders":
      return (
        <svg {...common}>
          <path d="M4 6h10m4 0h2M4 12h4m4 0h8M4 18h12m4 0h0" />
          <circle cx="16" cy="6" r="2" />
          <circle cx="10" cy="12" r="2" />
          <circle cx="18" cy="18" r="2" />
        </svg>
      );
    case "book":
      return (
        <svg {...common}>
          <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22.5V4.5Z" />
          <path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20" />
        </svg>
      );
  }
}

export default function AppNav({ active, onSelect, workbenchUrl, keyLabel }: AppNavProps) {
  return (
    <aside className="app-nav" aria-label="Apex navigation">
      {GROUPS.map((group) => (
        <div className="nav-group" key={group.label}>
          <h2>{group.label}</h2>
          <div className="nav-items">
            {group.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-item${active === item.id ? " active" : ""}`}
                onClick={() => onSelect(item.id)}
                aria-current={active === item.id ? "page" : undefined}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}</span>
                {item.id === "api" ? <small className="nav-badge">{keyLabel}</small> : null}
              </button>
            ))}
          </div>
        </div>
      ))}

      <a className="nav-external" href={workbenchUrl} target="_blank" rel="noreferrer">
        <NavIcon name="layers" />
        <span>Open full workbench</span>
        <b aria-hidden="true">↗</b>
      </a>

      <p className="nav-footnote">Apex by Spyro Companies · local NVIDIA builder</p>
    </aside>
  );
}
