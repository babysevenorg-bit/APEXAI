import type { ProjectFile } from "@apex/core";

/**
 * Snapshot/rollback helper.
 *
 * Contract inspired by dyad's versioning/revert model (Apache-2.0 outside
 * `src/pro`), rewritten for Apex: no Electron, no SQLite, no `src/pro` code.
 */
export interface ProjectSnapshot {
  id: string;
  projectId: string;
  label: string;
  createdAt: string;
  checksum: string;
  files: ProjectFile[];
}

function checksum(files: ProjectFile[]): string {
  const payload = files.map((file) => `${file.path}\u0000${file.content}`).join("\u0001");
  let hash = 2166136261;

  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(16).padStart(8, "0");
}

function cloneFiles(files: ProjectFile[]): ProjectFile[] {
  return files.map((file) => ({ ...file }));
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `snap-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export class SnapshotStore {
  private readonly entries = new Map<string, ProjectSnapshot[]>();

  constructor(private readonly maxSnapshots = 10) {}

  create(projectId: string, files: ProjectFile[], label = "manual"): ProjectSnapshot {
    const snapshot: ProjectSnapshot = {
      id: newId(),
      projectId,
      label,
      createdAt: new Date().toISOString(),
      checksum: checksum(files),
      files: cloneFiles(files)
    };
    const existing = this.entries.get(projectId) ?? [];
    this.entries.set(projectId, [snapshot, ...existing].slice(0, this.maxSnapshots));

    return { ...snapshot, files: cloneFiles(snapshot.files) };
  }

  list(projectId: string): ProjectSnapshot[] {
    return (this.entries.get(projectId) ?? []).map((snapshot) => ({
      ...snapshot,
      files: cloneFiles(snapshot.files)
    }));
  }

  get(projectId: string, snapshotId: string): ProjectSnapshot | undefined {
    const snapshot = (this.entries.get(projectId) ?? []).find((entry) => entry.id === snapshotId);

    return snapshot ? { ...snapshot, files: cloneFiles(snapshot.files) } : undefined;
  }

  restore(projectId: string, snapshotId: string): ProjectFile[] | undefined {
    return this.get(projectId, snapshotId)?.files;
  }

  clear(projectId: string): void {
    this.entries.delete(projectId);
  }
}
