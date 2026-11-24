import type { AppSpec } from "./app-spec";
import type { AgentRole, TraceEvent } from "./model";

export interface ProjectFile {
  path: string;
  content: string;
  language?: string;
}

export interface VerificationCheck {
  name: string;
  ok: boolean;
  output: string;
}

export interface VerificationResult {
  ok: boolean;
  checks: VerificationCheck[];
}

export interface VerificationCommand {
  label: string;
  command: string;
  cwd?: string;
}

export interface GeneratedProject {
  files: ProjectFile[];
  commands: VerificationCommand[];
  notes: string[];
}

export interface BuildRequest {
  prompt: string;
  sessionId?: string;
  preferredModels?: Partial<Record<AgentRole, string>>;
}

export interface BuildResponse {
  spec: AppSpec;
  files: ProjectFile[];
  commands: VerificationCommand[];
  notes: string[];
  verification: VerificationResult;
  trace: TraceEvent[];
  selectedModels: Partial<Record<AgentRole, string>>;
  /** Identifiers used by the dyad-inspired snapshot/rollback helper. */
  projectId?: string;
  snapshotId?: string;
}
