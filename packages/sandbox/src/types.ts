import type { GeneratedProject, VerificationResult } from "@apex/core";

export interface SandboxProvider {
  readonly name: string;
  verify(project: GeneratedProject): Promise<VerificationResult>;
  createPreview?(project: GeneratedProject): Promise<string | null>;
  destroy?(previewId: string): Promise<void>;
}
