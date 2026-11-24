import type { ProjectFile, VerificationCheck, VerificationResult } from "@apex/core";
import { SnapshotStore, type ProjectSnapshot } from "./snapshots";
import {
  apexHybridTools,
  buildToolSystemPrompt,
  describeTools,
  parseToolCall,
  runTool,
  type HybridTool,
  type ParsedToolCall
} from "./tool-loop";

/**
 * Shared local state for the dyad-inspired snapshot/rollback helper and the
 * chef-inspired view / edit / verify loop. Everything is in-memory: no
 * Electron, no SQLite, no Convex, and no filesystem writes.
 */
export interface SnapshotSummary {
  id: string;
  projectId: string;
  label: string;
  createdAt: string;
  checksum: string;
  fileCount: number;
}

export interface HybridToolDescription {
  name: string;
  description: string;
  input: Record<string, string>;
}

export interface HybridToolResult {
  name: string;
  output: string;
  files?: ProjectFile[];
}

interface ProjectState {
  files: ProjectFile[];
  updatedAt: string;
}

function cloneFiles(files: ProjectFile[]): ProjectFile[] {
  return files.map((file) => ({ ...file }));
}

function normalizePath(value: unknown): string {
  if (typeof value !== "string") throw new Error("A file path is required.");
  const path = value.trim().replace(/^\.\//, "");
  if (!path || path.startsWith("/") || path.split(/[\\/]/).includes("..")) {
    throw new Error("Use a safe relative project path.");
  }
  return path;
}

function verifyFiles(files: ProjectFile[]): VerificationResult {
  const duplicatePaths = files.length - new Set(files.map((file) => file.path)).size;
  const emptyFiles = files.filter((file) => !file.content.trim()).map((file) => file.path);
  const invalidJsonFiles = files.filter((file) => file.path.endsWith(".json")).flatMap((file) => {
    try {
      JSON.parse(file.content);
      return [];
    } catch {
      return [file.path];
    }
  });

  const checks: VerificationCheck[] = [
    {
      name: "project-has-files",
      ok: files.length > 0,
      output: `${files.length} file${files.length === 1 ? "" : "s"} in project`
    },
    {
      name: "unique-paths",
      ok: duplicatePaths === 0,
      output: duplicatePaths === 0 ? "No duplicate paths" : `${duplicatePaths} duplicate path(s)`
    },
    {
      name: "non-empty-files",
      ok: emptyFiles.length === 0,
      output: emptyFiles.length === 0 ? "All files have content" : `Empty: ${emptyFiles.join(", ")}`
    },
    {
      name: "json-syntax",
      ok: invalidJsonFiles.length === 0,
      output:
        invalidJsonFiles.length === 0 ? "JSON files parse" : `Invalid JSON: ${invalidJsonFiles.join(", ")}`
    }
  ];

  return { ok: checks.every((check) => check.ok), checks };
}

export class HybridController {
  private readonly snapshots = new SnapshotStore();
  private readonly projects = new Map<string, ProjectState>();

  /** Register generated files as the starting point for both helper loops. */
  register(projectId: string, files: ProjectFile[], label = "manual"): ProjectSnapshot {
    this.projects.set(projectId, { files: cloneFiles(files), updatedAt: new Date().toISOString() });
    return this.snapshots.create(projectId, files, label);
  }

  getFiles(projectId: string): ProjectFile[] | undefined {
    const state = this.projects.get(projectId);
    return state ? cloneFiles(state.files) : undefined;
  }

  listSnapshots(projectId: string): SnapshotSummary[] {
    return this.snapshots.list(projectId).map((snapshot) => ({
      id: snapshot.id,
      projectId: snapshot.projectId,
      label: snapshot.label,
      createdAt: snapshot.createdAt,
      checksum: snapshot.checksum,
      fileCount: snapshot.files.length
    }));
  }

  restoreSnapshot(projectId: string, snapshotId: string): ProjectFile[] | undefined {
    const files = this.snapshots.restore(projectId, snapshotId);
    if (!files) return undefined;
    this.projects.set(projectId, { files: cloneFiles(files), updatedAt: new Date().toISOString() });
    return cloneFiles(files);
  }

  describeTools(): HybridToolDescription[] {
    return apexHybridTools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input: { ...tool.input }
    }));
  }

  describeToolsText(): string {
    return describeTools(apexHybridTools);
  }

  systemPrompt(base = "You are an Apex coding assistant."): string {
    return buildToolSystemPrompt(apexHybridTools, base);
  }

  async runToolCall(projectId: string, call: ParsedToolCall | string): Promise<HybridToolResult> {
    const parsed = typeof call === "string" ? parseToolCall(call) : call;
    if (!parsed) {
      return { name: "unknown", output: "No <tool name=\"...\">JSON</tool> call was found." };
    }

    const state = this.projects.get(projectId);
    if (!state) {
      return { name: parsed.name, output: `Project '${projectId}' is not registered.` };
    }

    const tools: HybridTool[] = apexHybridTools.map((tool) => ({
      ...tool,
      run: async (input) => {
        if (tool.name === "view_project") {
          const path = typeof input.path === "string" && input.path.trim() ? normalizePath(input.path) : null;
          if (!path) {
            return state.files.map((file) => `${file.path} (${file.content.length} chars)`).join("\n");
          }
          const file = state.files.find((entry) => entry.path === path);
          return file ? file.content : `File '${path}' was not found.`;
        }

        if (tool.name === "edit_file") {
          const path = normalizePath(input.path);
          const search = typeof input.search === "string" ? input.search : "";
          const replace = typeof input.replace === "string" ? input.replace : "";
          if (!search) throw new Error("edit_file requires a non-empty 'search' value.");

          const file = state.files.find((entry) => entry.path === path);
          if (!file) throw new Error(`File '${path}' was not found.`);
          if (!file.content.includes(search)) throw new Error(`The search text was not found in '${path}'.`);

          file.content = file.content.replace(search, replace);
          state.updatedAt = new Date().toISOString();
          return `Edited '${path}' (${search.length} chars replaced).`;
        }

        if (tool.name === "verify_project") {
          const result = verifyFiles(state.files);
          const lines = result.checks.map(
            (check) => `${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.output}`
          );
          return `${result.ok ? "Verification passed" : "Verification failed"}\n${lines.join("\n")}`;
        }

        return `Tool '${tool.name}' is not executable in this context.`;
      }
    }));

    const output = await runTool(tools, parsed);
    return {
      name: parsed.name,
      output,
      files: cloneFiles(this.projects.get(projectId)?.files ?? state.files)
    };
  }
}
