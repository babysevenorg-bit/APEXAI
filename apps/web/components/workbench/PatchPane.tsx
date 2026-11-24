/**
 * Quick patch UI powered by bolt.diy's MIT-licensed replaceProjectText helper.
 * See apps/web/lib/bolt/project-file-patch.ts and THIRD_PARTY_NOTICES.md.
 */

"use client";

import { useState } from "react";
import { replaceProjectText } from "@/lib/bolt/project-file-patch";

interface PatchPaneProps {
  path: string;
  value: string;
  onApply: (next: string) => void;
}

export default function PatchPane({ path, value, onApply }: PatchPaneProps) {
  const [oldText, setOldText] = useState("");
  const [newText, setNewText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const apply = () => {
    setError(null);
    try {
      onApply(replaceProjectText(value, oldText, newText));
      setOldText("");
      setNewText("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <p className="muted">
        Exact-match patching in <strong>{path}</strong>, using Apex&apos;s pure patch helper. The match must be unique.
      </p>
      <label htmlFor="patch-find">Find</label>
      <textarea
        id="patch-find"
        rows={5}
        value={oldText}
        placeholder="Exact text to replace"
        onChange={(event) => setOldText(event.target.value)}
      />
      <label htmlFor="patch-replace">Replace with</label>
      <textarea
        id="patch-replace"
        rows={5}
        value={newText}
        placeholder="New text"
        onChange={(event) => setNewText(event.target.value)}
      />
      <button
        type="button"
        className="primary"
        disabled={!oldText}
        onClick={apply}
        style={{ justifySelf: "start" }}
      >
        Apply patch
      </button>
      {error ? <div className="error-banner">{error}</div> : null}
    </div>
  );
}
