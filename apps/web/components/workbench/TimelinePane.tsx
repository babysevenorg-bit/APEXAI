/**
 * Action timeline for the Apex workbench.
 * Layout adapted from bolt.diy's MIT-licensed chat/action timeline.
 * See THIRD_PARTY_NOTICES.md for attribution and license boundaries.
 */

"use client";

import type { BuildResultView } from "@/lib/client-types";

interface TimelinePaneProps {
  result: BuildResultView;
}

export default function TimelinePane({ result }: TimelinePaneProps) {
  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div>
        <h3 style={{ fontSize: 13, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
          Build trace
        </h3>
        <ol className="trace">
          {result.trace.map((event, index) => (
            <li key={`${event.stage}-${index}`} className={event.status}>
              <strong>{event.stage}</strong>
              <span>{event.message}</span>
              {event.modelId ? <code>{event.modelId}</code> : null}
            </li>
          ))}
        </ol>
      </div>

      <div>
        <h3 style={{ fontSize: 13, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
          Selected models
        </h3>
        <div className="route-grid">
          {Object.entries(result.selectedModels).map(([role, model]) => (
            <div className="route" key={role}>
              <span>{role}</span>
              <strong>{model}</strong>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 style={{ fontSize: 13, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
          Commands
        </h3>
        <div className="commands">
          {result.commands.map((command) => (
            <div key={command.command}>
              <span>{command.label}</span>
              <code>{command.command}</code>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 style={{ fontSize: 13, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
          Verification
        </h3>
        <div className="checks">
          {result.verification.checks.map((check) => (
            <div key={check.name}>
              <span className={check.ok ? "good-text" : "bad-text"}>{check.ok ? "✓" : "✕"}</span>
              <strong>{check.name}</strong>
              <small>{check.output}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
