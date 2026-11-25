import type { ProjectFile, VerificationCheck, VerificationResult } from "@apex/core";
import {
  describeApexProfiles,
  getApexAgentProfile,
  isApexAgentMode,
  toolsAllowedInProfile,
  type ApexAgentMode
} from "./agent-capabilities";
import { describeApexCommands, resolveApexPromptContext } from "./agent-commands";
import { buildApexSystemPrompt } from "./apex-agent";
import { describeApexSkills } from "./agent-skills";
import { SnapshotStore, type ProjectSnapshot } from "./snapshots";
import {
  apexHybridTools,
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
  viewed: Set<string>;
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

function parseJsonFile(file: ProjectFile): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(file.content) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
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

  const packageFile = files.find((file) => file.path === "package.json");
  const packageJson = packageFile ? parseJsonFile(packageFile) : null;
  const hasPackageJson = packageJson !== null;
  const hasScripts = hasPackageJson && typeof packageJson.scripts === "object";

  const envExample = files.find((file) => file.path === ".env.example");
  const envLeaks = files.filter((file) => {
    if (file.path === ".env.example") return false;
    return /(?:api[_-]?key|secret|token)\s*[:=]\s*["'][A-Za-z0-9_-]{16,}/i.test(file.content);
  }).map((file) => file.path);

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
    },
    {
      name: "package-scripts",
      ok: !hasPackageJson || hasScripts,
      output: hasPackageJson
        ? hasScripts
          ? "package.json has scripts"
          : "package.json is missing scripts"
        : "No package.json (static project)"
    },
    {
      name: "env-example",
      ok: envLeaks.length === 0,
      output:
        envLeaks.length === 0
          ? envExample
            ? ".env.example present; no obvious hardcoded secrets"
            : "No .env.example required"
          : `Possible hardcoded secrets: ${envLeaks.join(", ")}`
    }
  ];

  return { ok: checks.every((check) => check.ok), checks };
}

const DOCS_NOTES: Record<string, string> = {
  backend:
    "Use a small Node/Express server or framework API routes. Keep handlers typed and colocate validation schemas with the routes.",
  auth:
    "Prefer session cookies with httpOnly and sameSite flags. Store password hashes with a slow KDF; never store plain passwords.",
  data:
    "Define a typed data layer with one schema source. For local demos, use an in-memory store or SQLite; document how to swap providers.",
  realtime:
    "Use Server-Sent Events for simple streams or WebSockets for bidirectional updates. Reconnect with backoff and show connection state.",
  storage:
    "Store uploads under a local uploads directory in development and return relative URLs. Validate file types and sizes before writing.",
  env:
    "Read all configuration from process.env. Provide .env.example with names and descriptions, never real values.",
  deploy:
    "Build before starting. Expose PORT, bind to 0.0.0.0, and include a health check at /api/health for container deployments.",
  testing:
    "Add one smoke test per critical flow: build, health endpoint, and the main user action. Keep tests deterministic and offline."
};

export class HybridController {
  private readonly snapshots = new SnapshotStore();
  private readonly projects = new Map<string, ProjectState>();
  private readonly projectModes = new Map<string, ApexAgentMode>();

  /** Register generated files as the starting point for both helper loops. */
  register(projectId: string, files: ProjectFile[], label = "manual"): ProjectSnapshot {
    this.projects.set(projectId, {
      files: cloneFiles(files),
      viewed: new Set(),
      updatedAt: new Date().toISOString()
    });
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
    this.projects.set(projectId, {
      files: cloneFiles(files),
      viewed: new Set(),
      updatedAt: new Date().toISOString()
    });
    return cloneFiles(files);
  }

  /** Mode is keyed by project so one session cannot change another's policy. */
  private modeFor(projectId?: string): ApexAgentMode {
    return (projectId ? this.projectModes.get(projectId) : undefined) ?? "build";
  }

  setMode(value: unknown, projectId?: string): ApexAgentMode {
    if (isApexAgentMode(value) && projectId) this.projectModes.set(projectId, value);
    return this.modeFor(projectId);
  }

  getMode(projectId?: string): ApexAgentMode {
    return this.modeFor(projectId);
  }

  describeCapabilities(projectId?: string) {
    return {
      mode: this.modeFor(projectId),
      profiles: describeApexProfiles(),
      skills: describeApexSkills(),
      commands: describeApexCommands()
    };
  }

  preparePrompt(prompt: string, modeOverride?: ApexAgentMode, projectId?: string) {
    const context = resolveApexPromptContext(prompt);
    const mode = context.mode ?? modeOverride ?? this.modeFor(projectId);
    const profile = getApexAgentProfile(mode);
    const toolNames = toolsAllowedInProfile(apexHybridTools, profile).map((tool) => tool.name);

    return {
      prompt: context.prompt,
      mode,
      command: context.command ? { name: context.command.name, description: context.command.description } : null,
      skills: context.skills.map((skill) => ({ id: skill.id, name: skill.name, description: skill.description })),
      systemPrompt: buildApexSystemPrompt({
        mode,
        toolNames,
        loadedSkills: context.skills
      })
    };
  }

  describeTools(): HybridToolDescription[] {
    return apexHybridTools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input: { ...tool.input }
    }));
  }

  describeToolsForMode(mode: ApexAgentMode = "build"): HybridToolDescription[] {
    const allowed = new Set(toolsAllowedInProfile(apexHybridTools, getApexAgentProfile(mode)).map((tool) => tool.name));
    return this.describeTools().filter((tool) => allowed.has(tool.name));
  }

  describeToolsText(): string {
    return describeTools(apexHybridTools);
  }

  systemPrompt(base = "You are an Apex coding assistant.", projectId?: string): string {
    const mode = this.modeFor(projectId);
    const profile = getApexAgentProfile(mode);
    const toolNames = toolsAllowedInProfile(apexHybridTools, profile).map((tool) => tool.name);
    return buildApexSystemPrompt({ mode, toolNames, notes: [base] });
  }

  async runToolCall(
    projectId: string,
    call: ParsedToolCall | string,
    options: { mode?: ApexAgentMode } = {},
  ): Promise<HybridToolResult> {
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
      run: async (input) => this.executeTool(tool.name, input, state)
    }));

    const mode = options.mode ?? this.modeFor(projectId);
    const output = await runTool(tools, parsed, getApexAgentProfile(mode));
    return {
      name: parsed.name,
      output,
      files: cloneFiles(this.projects.get(projectId)?.files ?? state.files)
    };
  }

  private executeTool(name: string, input: Record<string, unknown>, state: ProjectState): string {
    if (name === "view_project") {
      const pathValue = input.path;
      if (typeof pathValue !== "string" || !pathValue.trim()) {
        return state.files.map((file) => `${file.path} (${file.content.length} chars)`).join("\n");
      }

      const path = normalizePath(pathValue);
      const file = state.files.find((entry) => entry.path === path);
      if (!file) return `File '${path}' was not found.`;

      state.viewed.add(path);
      const lines = file.content.split("\n");
      const startLine = Number(input.startLine ?? 1);
      const endLineRaw = Number(input.endLine ?? lines.length);

      if (!Number.isInteger(startLine) || startLine < 1) throw new Error("startLine must be a positive integer.");
      if (!Number.isInteger(endLineRaw)) throw new Error("endLine must be an integer.");
      const endLine = endLineRaw === -1 ? lines.length : endLineRaw;
      if (endLine < startLine) throw new Error("endLine must be greater than or equal to startLine.");

      return lines
        .slice(startLine - 1, endLine)
        .map((line, index) => `${startLine + index}: ${line}`)
        .join("\n");
    }

    if (name === "edit_file") {
      const path = normalizePath(input.path);
      const search = typeof input.search === "string" ? input.search : "";
      const replace = typeof input.replace === "string" ? input.replace : "";

      if (!state.viewed.has(path)) {
        throw new Error(`View '${path}' with view_project before editing it.`);
      }

      if (!search || search.length > 1024) throw new Error("edit_file requires a non-empty search up to 1024 chars.");
      if (replace.length > 1024) throw new Error("edit_file replacement must be at most 1024 chars.");

      const file = state.files.find((entry) => entry.path === path);
      if (!file) throw new Error(`File '${path}' was not found.`);

      const occurrences = file.content.split(search).length - 1;
      if (occurrences === 0) throw new Error(`The search text was not found in '${path}'.`);
      if (occurrences > 1) throw new Error(`The search text appears ${occurrences} times in '${path}'; make it unique.`);

      file.content = file.content.replace(search, replace);
      state.updatedAt = new Date().toISOString();
      return `Edited '${path}' (${search.length} chars replaced).`;
    }

    if (name === "verify_project") {
      const result = verifyFiles(state.files);
      const lines = result.checks.map(
        (check) => `${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.output}`
      );
      return `${result.ok ? "Verification passed" : "Verification failed"}\n${lines.join("\n")}`;
    }

    if (name === "npm_install") {
      const packagesValue = input.packages;
      if (typeof packagesValue !== "string" || !packagesValue.trim()) {
        throw new Error("npm_install requires a space-separated list of packages.");
      }

      const packageFile = state.files.find((file) => file.path === "package.json");
      if (!packageFile) throw new Error("package.json was not found in the project.");
      const packageJson = parseJsonFile(packageFile);
      if (!packageJson) throw new Error("package.json is not valid JSON.");

      const field = input.dev === true || input.dev === "true" ? "devDependencies" : "dependencies";
      const target = packageJson[field];
      if (!target || typeof target !== "object" || Array.isArray(target)) {
        packageJson[field] = {};
      }
      const dependencies = packageJson[field] as Record<string, string>;
      const installed: string[] = [];

      for (const token of packagesValue.trim().split(/\s+/)) {
        const separator = token.lastIndexOf("@");
        const name = separator > 0 ? token.slice(0, separator) : token;
        const version = separator > 0 ? token.slice(separator + 1) : "latest";
        if (!name || !version) throw new Error(`Invalid package specifier '${token}'.`);
        dependencies[name] = version;
        installed.push(`${name}@${version}`);
      }

      packageFile.content = `${JSON.stringify(packageJson, null, 2)}\n`;
      state.updatedAt = new Date().toISOString();
      return `Added to ${field}: ${installed.join(", ")}. Run npm install before using them.`;
    }

    if (name === "lookup_docs") {
      const topic = typeof input.topic === "string" ? input.topic.toLowerCase() : "";
      const note = DOCS_NOTES[topic];
      if (!note) throw new Error(`Unknown docs topic '${topic || "(empty)"}'.`);
      return note;
    }

    if (name === "set_env_var") {
      const envName = input.name;
      if (typeof envName !== "string" || !/^[A-Z][A-Z0-9_]*$/.test(envName)) {
        throw new Error("set_env_var requires an UPPER_SNAKE_CASE variable name.");
      }
      const description = typeof input.description === "string" && input.description.trim()
        ? input.description.trim()
        : "Required for this project.";

      let file = state.files.find((entry) => entry.path === ".env.example");
      if (!file) {
        file = { path: ".env.example", content: "" };
        state.files.push(file);
      }

      const line = `${envName}= # ${description}`;
      if (!file.content.includes(`${envName}=`)) {
        file.content = file.content ? `${file.content.trimEnd()}\n${line}\n` : `${line}\n`;
      }

      state.viewed.add(file.path);
      state.updatedAt = new Date().toISOString();
      return `Documented ${envName} in .env.example.`;
    }

    if (name === "deploy_prep") {
      const target = typeof input.target === "string" ? input.target.toLowerCase() : "node";
      if (!["static", "node", "container"].includes(target)) {
        throw new Error("deploy_prep target must be static, node, or container.");
      }

      const hasPackageJson = state.files.some((file) => file.path === "package.json");
      const lines = [
        `Deployment target: ${target}`,
        "- Run the production build before starting the server.",
        "- Bind to 0.0.0.0 and honor the PORT environment variable.",
        "- Expose GET /api/health for readiness checks.",
        "- Document required environment variables in .env.example.",
        hasPackageJson ? "- Verify package.json has build and start scripts." : "- Static output: publish the generated directory."
      ];

      if (target === "container") {
        lines.push("- Include a .dockerignore and a non-root image user.");
      }

      const result = verifyFiles(state.files);
      lines.push(result.ok ? "- Local verification passed." : "- Local verification failed; fix checks before deploying.");

      return lines.join("\n");
    }

    return `Tool '${name}' is not executable in this context.`;
  }
}
