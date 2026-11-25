/**
 * Hybrid helper UI: dyad-inspired snapshots and a chef-inspired
 * view / edit / verify tool loop. OpenCode-inspired capability modes,
 * skills, and commands are adapted here with Apex branding. Apex core
 * implements all of this locally; no upstream control plane or pro code is used.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  ApexAgentModeView,
  BuildResultView,
  HybridCapabilitiesView,
  HybridInfoView,
  HybridPrepareView,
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
  const [mode, setMode] = useState<ApexAgentModeView>("build");
  const [capabilities, setCapabilities] = useState<HybridCapabilitiesView | null>(null);
  const [toolCall, setToolCall] = useState('<tool name="view_project">{}</tool>');
  const [prompt, setPrompt] = useState("/plan ");
  const [prepared, setPrepared] = useState<HybridPrepareView | null>(null);
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInfo = useCallback(async () => {
    if (!projectId) return;
    const response = await fetch(`/api/hybrid?projectId=${encodeURIComponent(projectId)}`, {
      cache: "no-store"
    });
    if (!response.ok) throw new Error(await readError(response));
    const payload = (await response.json()) as HybridInfoView;
    setInfo(payload);
    setMode(payload.mode);
    setCapabilities(payload.capabilities);
  }, [projectId]);

  useEffect(() => {
    setInfo(null);
    setCapabilities(null);
    setPrepared(null);
    setOutput("");
    setError(null);
    void loadInfo().catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : String(caught));
    });
  }, [loadInfo, projectId]);

  const changeMode = async (next: ApexAgentModeView) => {
    if (!projectId || next === mode) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/hybrid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, action: "mode", mode: next })
      });
      if (!response.ok) throw new Error(await readError(response));
      const payload = (await response.json()) as { mode: ApexAgentModeView; capabilities: HybridCapabilitiesView };
      setMode(payload.mode);
      setCapabilities(payload.capabilities);
      setPrepared(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const preparePrompt = async () => {
    if (!projectId || !prompt.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/hybrid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, action: "prepare", prompt, mode })
      });
      if (!response.ok) throw new Error(await readError(response));
      setPrepared((await response.json()) as HybridPrepareView);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const runToolCall = async () => {
    if (!projectId) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/hybrid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, toolCall, mode })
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

  const activeProfile = capabilities?.profiles.find((profile) => profile.id === mode);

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
          <h3>Agent capabilities</h3>
          <span>opencode-inspired modes, skills, and commands</span>
        </div>
        <div className="hybrid-modes">
          {(capabilities?.profiles ?? []).map((profile) => (
            <button
              key={profile.id}
              type="button"
              className={`ghost ${mode === profile.id ? "active" : ""}`}
              disabled={busy}
              aria-pressed={mode === profile.id}
              onClick={() => void changeMode(profile.id)}
            >
              {profile.label}
            </button>
          ))}
        </div>
        {activeProfile ? <p className="muted">{activeProfile.description}</p> : null}
        {capabilities?.commands.length ? (
          <div className="hybrid-tools">
            {capabilities.commands.map((command) => (
              <div className="hybrid-tool" key={command.name}>
                <code>/{command.name}</code>
                <span>{command.description}</span>
              </div>
            ))}
          </div>
        ) : null}
        <label htmlFor="hybrid-prompt">Command or skill</label>
        <textarea
          id="hybrid-prompt"
          rows={3}
          value={prompt}
          spellCheck={false}
          placeholder="/review src/App.tsx @apex-review"
          onChange={(event) => setPrompt(event.target.value)}
        />
        <button type="button" className="ghost" disabled={busy || !prompt.trim()} onClick={() => void preparePrompt()}>
          {busy ? "Preparing..." : "Prepare prompt"}
        </button>
        {prepared ? (
          <div className="hybrid-output">
            <strong>Mode: {prepared.mode}</strong>
            {prepared.command ? <p>Command: /{prepared.command.name}</p> : null}
            {prepared.skills.length ? <p>Skills: {prepared.skills.map((skill) => skill.id).join(", ")}</p> : null}
            <pre>{prepared.prompt}</pre>
            <pre>{prepared.systemPrompt}</pre>
          </div>
        ) : null}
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
