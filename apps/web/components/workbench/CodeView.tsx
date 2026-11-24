/**
 * Code editor surface for the Apex workbench.
 * Layout adapted from bolt.diy's MIT-licensed editor panel.
 * See THIRD_PARTY_NOTICES.md for attribution and license boundaries.
 */

"use client";

interface CodeViewProps {
  path: string;
  value: string;
  edited: boolean;
  onChange: (value: string) => void;
  onReset: () => void;
}

export default function CodeView({ path, value, edited, onChange, onReset }: CodeViewProps) {
  const lines = value.split("\n").length;

  return (
    <div>
      <div className="wb-file-header">
        <strong>{path}</strong>
        <span>
          {lines} lines {edited ? "· edited" : ""}
          {edited ? (
            <button type="button" className="ghost" style={{ marginLeft: 10, padding: "4px 8px" }} onClick={onReset}>
              Reset
            </button>
          ) : null}
        </span>
      </div>
      <div className="code-editor">
        <div className="code-lines" aria-hidden="true">
          {Array.from({ length: lines }, (_, index) => (
            <div key={index}>{index + 1}</div>
          ))}
        </div>
        <textarea
          aria-label={`Edit ${path}`}
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
