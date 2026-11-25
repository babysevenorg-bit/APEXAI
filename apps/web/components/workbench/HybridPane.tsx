/**
 * Hybrid helper UI: dyad-inspired snapshots and a chef-inspired
 * view / edit / verify tool loop. Apex core implements both locally;
 * no upstream control plane or pro code is used.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  BuildResultView,
  HybridInfoView,
  HybridRunView,
  SnapshotView
} from "@/lib/client-types";

interface HybridPaneProps {
  result: BuildResultView;
  onFilesChange: (files: BuildResultView["files"]) => void;
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? `Request failed (${response.status}).`;
}

export default function HybridPane({ result, onFilesChange }: HybridPaneProps) {
  const projectId = result.projectId;
  const [info, setInfo] = useState<HybridInfoView | null>(null);
  const [toolCall, setToolCall] = useState('<tool name="view_project">{}</tool>');
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInfo = useCallback(async () => {
    if (!projectId) return;
    const response = await fetch(`/api/hybrid?projectId=${encodeURIComponent(projectId)}`, {
      cache: "no-store"
    });
    if (!response.ok) throw new Error(await readError(response));
    setInfo((await response.json()) as HybridInfoView);
  }, [projectId]);

  useEffect(() => {
    setInfo(null);
    setOutput("");
    setError(null);
    void loadInfo().catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : String(caught));
    });
  }, [loadInfo, projectId]);

  const runToolCall = async () => {
    if (!projectId) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/hybrid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, toolCall })
      });
      if (!response.ok) throw new Error(await readError(response));
      const payload = (await response.json()) as HybridRunView;
      setOutput(payload.output);
      if (payload.files) onFilesChange(payload.files);
      await loadInfo();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (snapshot: SnapshotView) => {
    if (!projectId) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/hybrid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, action: "restore", snapshotId: snapshot.id })
      });
      if (!response.ok) throw new Error(await readError(response));
      const payload = (await response.json()) as HybridRunView;
      setOutput(payload.output);
      if (payload.files) onFilesChange(payload.files);
      await loadInfo();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  if (!projectId) {
    return <div className="empty">Run a build to register its local snapshots and hybrid tools.</div>;
  }

  return (
    <div className="hybrid-pane">
      <section>
        <div className="hybrid-heading">
          <h3>Snapshots</h3>
          <span>dyad-inspired local rollback</span>
        </div>
        {!info ? (
          <p className="muted">Loading hybrid helpers…</p>
        ) : info.snapshots.length === 0 ? (
          <p className="muted">No snapshots registered for this project.</p>
        ) : (
          <div className="hybrid-list">
            {info.snapshots.map((snapshot) => (
              <div className="hybrid-row" key={snapshot.id}>
                <div>
                  <strong>{snapshot.label}</strong>
                  <small>
                    {snapshot.checksum} · {snapshot.fileCount} files ·{" "}
                    {new Date(snapshot.createdAt).toLocaleTimeString()}
                  </small>
                </div>
                <button type="button" className="ghost" disabled={busy} onClick={() => void restore(snapshot)}>
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="hybrid-heading">
          <h3>Tool loop</h3>
          <span>chef-inspired view → edit → verify</span>
        </div>
        {info?.tools.length ? (
          <div className="hybrid-tools">
            {info.tools.map((tool) => (
              <div className="hybrid-tool" key={tool.name}>
                <code>{tool.name}</code>
                <span>{tool.description}</span>
              </div>
            ))}
          </div>
        ) : null}
        <div className="hybrid-quick-actions">
          <button type="button" className="ghost" disabled={busy} onClick={() => setToolCall('<tool name="view_project">{}</tool>')}>
            View files
          </button>
          <button type="button" className="ghost" disabled={busy} onClick={() => setToolCall('<tool name="verify_project">{}</tool>')}>
            Verify
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => setToolCall('<tool name="lookup_docs">{"topic":"backend"}</tool>')}
          >
            Backend docs
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => setToolCall('<tool name="deploy_prep">{"target":"node"}</tool>')}
          >
            Deploy prep
          </button>
        </div>
        <label htmlFor="hybrid-tool-call">Tool call</label>
        <textarea
          id="hybrid-tool-call"
          rows={4}
          value={toolCall}
          spellCheck={false}
          onChange={(event) => setToolCall(event.target.value)}
        />
        <button
          type="button"
          className="primary"
          disabled={busy || !toolCall.trim()}
          onClick={() => void runToolCall()}
        >
          {busy ? "Running..." : "Run tool"}
        </button>
        {output ? <pre className="hybrid-output">{output}</pre> : null}
      </section>

      {error ? <div className="error-banner">{error}</div> : null}
    </div>
  );
}
