/**
 * Apex workbench shell.
 * Layout/tab interactions adapted from bolt.diy's MIT-licensed Workbench.client.tsx
 * and EditorPanel.tsx, but backed by Apex state instead of WebContainer stores.
 * See THIRD_PARTY_NOTICES.md for attribution and exclusions.
 */

"use client";

import { useEffect, useMemo, useState } from "react";
import type { BuildResultView } from "@/lib/client-types";
import CodeView from "./CodeView";
import DiffPane from "./DiffPane";
import FileTree from "./FileTree";
import HybridPane from "./HybridPane";
import PatchPane from "./PatchPane";
import PreviewPane from "./PreviewPane";
import TimelinePane from "./TimelinePane";

type Tab = "code" | "preview" | "diff" | "patch" | "timeline" | "hybrid";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "code", label: "Code" },
  { id: "preview", label: "Preview" },
  { id: "diff", label: "Diff" },
  { id: "patch", label: "Patch" },
  { id: "timeline", label: "Timeline" },
  { id: "hybrid", label: "Hybrid" }
];

interface WorkbenchProps {
  result: BuildResultView;
}

export default function Workbench({ result }: WorkbenchProps) {
  const [tab, setTab] = useState<Tab>("code");
  const [activePath, setActivePath] = useState(result.files[0]?.path ?? "");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filesOverride, setFilesOverride] = useState<BuildResultView["files"] | null>(null);

  useEffect(() => {
    setActivePath(result.files[0]?.path ?? "");
    setDrafts({});
    setFilesOverride(null);
    setTab("code");
  }, [result]);

  const effectiveResult = useMemo(
    () => (filesOverride ? { ...result, files: filesOverride } : result),
    [result, filesOverride]
  );

  const activeFile = useMemo(
    () => effectiveResult.files.find((file) => file.path === activePath) ?? effectiveResult.files[0],
    [effectiveResult.files, activePath]
  );

  if (!activeFile) {
    return <div className="wb-empty">No files were generated.</div>;
  }

  const currentValue = drafts[activeFile.path] ?? activeFile.content;
  const edited = drafts[activeFile.path] !== undefined && drafts[activeFile.path] !== activeFile.content;
  const changedCount = effectiveResult.files.filter(
    (file) => drafts[file.path] !== undefined && drafts[file.path] !== file.content
  ).length;

  return (
    <section className="workbench" aria-label="Apex workbench">
      <FileTree files={effectiveResult.files} activePath={activeFile.path} onSelect={setActivePath} />

      <div className="wb-main">
        <div className="wb-toolbar">
          <div className="wb-tabs">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`wb-tab ${tab === item.id ? "active" : ""}`}
                onClick={() => setTab(item.id)}
              >
                {item.label}
                {item.id === "diff" && changedCount ? ` (${changedCount})` : ""}
              </button>
            ))}
          </div>
          <span className="wb-status">
            Apex workbench · NVIDIA hybrid · {effectiveResult.files.length} files
          </span>
        </div>

        <div className="wb-body">
          {tab === "code" ? (
            <CodeView
              path={activeFile.path}
              value={currentValue}
              edited={edited}
              onChange={(value) => setDrafts((previous) => ({ ...previous, [activeFile.path]: value }))}
              onReset={() =>
                setDrafts((previous) => {
                  const next = { ...previous };
                  delete next[activeFile.path];
                  return next;
                })
              }
            />
          ) : null}

          {tab === "preview" ? <PreviewPane result={effectiveResult} /> : null}
          {tab === "diff" ? (
            <DiffPane files={effectiveResult.files} drafts={drafts} activePath={activeFile.path} />
          ) : null}
          {tab === "patch" ? (
            <PatchPane
              path={activeFile.path}
              value={currentValue}
              onApply={(value) => setDrafts((previous) => ({ ...previous, [activeFile.path]: value }))}
            />
          ) : null}
          {tab === "timeline" ? <TimelinePane result={effectiveResult} /> : null}
          {tab === "hybrid" ? (
            <HybridPane result={effectiveResult} onFilesChange={setFilesOverride} />
          ) : null}
        </div>
      </div>
    </section>
  );
}
