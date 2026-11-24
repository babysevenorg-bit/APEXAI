/**
 * Diff review for the Apex workbench.
 * Interaction pattern adapted from bolt.diy's MIT-licensed diff view.
 * See THIRD_PARTY_NOTICES.md for attribution and license boundaries.
 */

"use client";

import { diffLines } from "./diff";

interface DiffPaneProps {
  files: Array<{ path: string; content: string }>;
  drafts: Record<string, string>;
  activePath: string;
}

export default function DiffPane({ files, drafts, activePath }: DiffPaneProps) {
  const changed = files.filter((file) => drafts[file.path] !== undefined && drafts[file.path] !== file.content);
  const target = changed.find((file) => file.path === activePath) ?? changed[0];

  if (!target) {
    return (
      <div className="wb-empty">
        No local edits yet. Edit a file in the Code tab and its diff appears here.
      </div>
    );
  }

  const rows = diffLines(target.content, drafts[target.path]);
  const additions = rows.filter((row) => row.type === "add").length;
  const removals = rows.filter((row) => row.type === "remove").length;

  return (
    <div>
      <div className="wb-file-header">
        <strong>{target.path}</strong>
        <span>
          <span style={{ color: "var(--accent)" }}>+{additions}</span>{" "}
          <span style={{ color: "var(--danger)" }}>-{removals}</span>
        </span>
      </div>
      <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
        {rows.map((row, index) => (
          <div key={index} className={`diff-line ${row.type}`}>
            <span className="n">{row.newNumber ?? row.oldNumber ?? ""}</span>
            <span>{row.type === "add" ? "+ " : row.type === "remove" ? "- " : "  "}{row.text || " "}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
