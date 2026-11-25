/**
 * Tool-loop helper.
 *
 * Pattern inspired by chef's view / edit / verify agent loop (Apache-2.0).
 * The Convex-coupled control plane, auth, provisioning, and product prompts
 * are deliberately excluded — only the generic loop shape is kept.
 *
 * Apex additions: line-ranged views, exact-match edit guards, npm install,
 * docs lookup, environment variable setup, deployment preparation, and a
 * parser that accepts both <tool> XML and fenced JSON calls.
 */
import {
  getApexAgentProfile,
  resolveCapability,
  type ApexAgentMode,
  type ApexAgentProfile
} from "./agent-capabilities";

export interface HybridTool {
  name: string;
  description: string;
  input: Record<string, string>;
  run?: (input: Record<string, unknown>) => string | Promise<string>;
}

export interface ParsedToolCall {
  name: string;
  input: Record<string, unknown>;
}

const TOOL_PATTERN = /<tool\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/tool>/g;
const JSON_TOOL_PATTERN = /\{\s*"tool"\s*:\s*"([^"]+)"\s*,\s*"input"\s*:\s*(\{[\s\S]*?\})\s*\}/g;

export const apexHybridTools: HybridTool[] = [
  {
    name: "view_project",
    description: "List project files, or read one file with optional 1-indexed line range.",
    input: {
      path: "optional relative file path; omit to list all files",
      startLine: "optional inclusive 1-indexed start line (files only)",
      endLine: "optional inclusive end line, -1 means to end of file"
    }
  },
  {
    name: "edit_file",
    description: "Replace text that appears exactly once in a file. View the file first.",
    input: {
      path: "relative file path",
      search: "exact text to replace (max 1024 chars)",
      replace: "replacement text (max 1024 chars)"
    }
  },
  {
    name: "verify_project",
    description: "Run the Apex verification checks and report failures.",
    input: {}
  },
  {
    name: "npm_install",
    description: "Add runtime or dev dependencies to package.json.",
    input: {
      packages: "space-separated package names, optionally with @version",
      dev: "'true' to add to devDependencies"
    }
  },
  {
    name: "lookup_docs",
    description: "Load a short Apex guidance note for a feature before implementing it.",
    input: {
      topic: "one of: backend, auth, data, realtime, storage, env, deploy, testing"
    }
  },
  {
    name: "set_env_var",
    description: "Document a required environment variable in .env.example without a real value.",
    input: {
      name: "environment variable name (UPPER_SNAKE_CASE)",
      description: "what the variable is for"
    }
  },
  {
    name: "deploy_prep",
    description: "Produce a deployment checklist and minimal config for the current project.",
    input: {
      target: "optional target: static, node, or container"
    }
  }
];

export function describeTools(tools: HybridTool[]): string {
  return tools
    .map((tool) => {
      const inputs = Object.entries(tool.input)
        .map(([key, description]) => `      ${key}: ${description}`)
        .join("\n");

      return [
        `- ${tool.name}: ${tool.description}`,
        inputs ? `  input:\n${inputs}` : "  input: none"
      ].join("\n");
    })
    .join("\n");
}

export function buildToolSystemPrompt(tools: HybridTool[], base: string): string {
  return [
    base,
    "",
    "You may use these tools in sequence:",
    describeTools(tools),
    "",
    'Call one tool at a time as <tool name="...">{"key":"value"}</tool>.',
    "Inspect before editing, then verify after editing."
  ].join("\n");
}

/** Parse a tool call from XML, fenced JSON, or a plain JSON object. */
export function parseToolCall(text: string): ParsedToolCall | null {
  TOOL_PATTERN.lastIndex = 0;
  const xmlMatch = TOOL_PATTERN.exec(text);

  if (xmlMatch) {
    return parseToolInput(xmlMatch[1], xmlMatch[2]);
  }

  JSON_TOOL_PATTERN.lastIndex = 0;
  const jsonMatch = JSON_TOOL_PATTERN.exec(text);
  if (jsonMatch) {
    return parseToolInput(jsonMatch[1], jsonMatch[2]);
  }

  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (typeof parsed.tool === "string" && parsed.input && typeof parsed.input === "object") {
        return {
          name: parsed.tool,
          input: parsed.input as Record<string, unknown>
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

function parseToolInput(name: string, rawInput: string): ParsedToolCall {
  try {
    const parsed = JSON.parse(rawInput.trim()) as unknown;
    return {
      name,
      input: parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {}
    };
  } catch {
    return { name, input: {} };
  }
}

export async function runTool(
  tools: HybridTool[],
  call: ParsedToolCall,
  profile?: ApexAgentMode | ApexAgentProfile,
): Promise<string> {
  const activeProfile = typeof profile === "string" ? getApexAgentProfile(profile) : profile;

  if (activeProfile) {
    const resource = typeof call.input.path === "string" ? call.input.path : "*";
    const decision = resolveCapability(activeProfile, call.name, resource);
    if (!decision.allowed) {
      return `Tool '${call.name}' blocked in ${activeProfile.label} mode: ${decision.reason}`;
    }
  }

  const tool = tools.find((entry) => entry.name === call.name);

  if (!tool?.run) {
    return `Tool '${call.name}' is not executable in this context.`;
  }

  return await tool.run(call.input);
}
