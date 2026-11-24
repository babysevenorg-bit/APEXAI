import { generateProject } from "@apex/blueprints";
import { HybridController, type SnapshotSummary } from "@apex/hybrid";
import {
  appSpecSchema,
  type AgentRole,
  type BuildRequest,
  type BuildResponse,
  type ModelProfile,
  type TraceEvent
} from "@apex/core";
import { generateJson, type NvidiaClient } from "@apex/models";
import type { SandboxProvider } from "@apex/sandbox";
import { specSystemPrompt, specUserPrompt } from "./prompts";

export interface BuildEngineOptions {
  client: NvidiaClient;
  router: { pick: (role: AgentRole) => ModelProfile };
  sandbox: SandboxProvider;
}

/**
 * dyad-inspired snapshots + chef-inspired tool loop (see packages/hybrid).
 * Next.js gives each route its own module graph, so keep one controller on
 * globalThis to share local state between /api/build and /api/hybrid.
 */
const globalForHybrid = globalThis as typeof globalThis & {
  __apexHybridController?: HybridController;
};

export const hybridController =
  globalForHybrid.__apexHybridController ?? (globalForHybrid.__apexHybridController = new HybridController());

export class BuildEngine {
  private readonly client: NvidiaClient;
  private readonly router: BuildEngineOptions["router"];
  private readonly sandbox: SandboxProvider;

  constructor(options: BuildEngineOptions) {
    this.client = options.client;
    this.router = options.router;
    this.sandbox = options.sandbox;
  }

  async build(request: BuildRequest): Promise<BuildResponse> {
    const trace: TraceEvent[] = [];
    const record = (stage: string, status: TraceEvent["status"], message: string, modelId?: string) => {
      trace.push({ stage, status, message, modelId, at: new Date().toISOString() });
    };

    if (!request.prompt.trim()) {
      record("intake", "failed", "Prompt is empty.");
      throw new Error("Prompt cannot be empty.");
    }

    record("intake", "completed", "Prompt accepted.");

    const planner = this.router.pick("planner");
    record("spec", "started", "Generating typed application spec.", planner.id);

    const spec = await generateJson({
      client: this.client,
      model: planner,
      schema: appSpecSchema,
      system: specSystemPrompt(planner),
      prompt: specUserPrompt(request.prompt, planner),
      maxTokens: 4096
    });

    record("spec", "completed", `Spec created for ${spec.kind}: ${spec.name}.`, planner.id);

    const generated = generateProject(spec);
    record("generate", "completed", `Generated ${generated.files.length} files via the ${spec.kind} blueprint.`);

    // dyad-inspired helper: every build is immediately restorable.
    const projectId = request.sessionId ?? spec.name;
    const snapshot = hybridController.register(projectId, generated.files, `${spec.kind}:${spec.name}`);
    record(
      "snapshot",
      "completed",
      `Saved restorable snapshot ${snapshot.id.slice(0, 8)} (${snapshot.checksum}).`
    );

    const verification = await this.sandbox.verify(generated);
    record(
      "verify",
      verification.ok ? "completed" : "failed",
      `${verification.checks.filter((check) => check.ok).length}/${verification.checks.length} checks passed.`
    );

    return {
      spec,
      files: generated.files,
      commands: generated.commands,
      notes: generated.notes,
      verification,
      trace,
      selectedModels: { planner: planner.id, coder: "deterministic-blueprint" },
      projectId,
      snapshotId: snapshot.id
    };
  }

  listSnapshots(projectId: string): SnapshotSummary[] {
    return hybridController.listSnapshots(projectId);
  }

  restoreSnapshot(projectId: string, snapshotId: string) {
    return hybridController.restoreSnapshot(projectId, snapshotId);
  }
}
