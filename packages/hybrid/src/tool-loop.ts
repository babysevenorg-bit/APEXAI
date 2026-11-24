/**
 * Tool-loop helper.
 *
 * Pattern inspired by chef's view / edit / verify agent loop (Apache-2.0).
 * The Convex-coupled control plane, auth, provisioning, and product prompts
 * are deliberately excluded — only the generic loop shape is kept.
 */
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

export const apexHybridTools: HybridTool[] = [
  {
    name: "view_project",
    description: "Inspect the current file list before changing anything.",
    input: { path: "optional file path; omit to list all files" }
  },
  {
    name: "edit_file",
    description: "Apply an exact-match patch to one project file.",
    input: {
      path: "file path",
      search: "exact text to find",
      replace: "replacement text"
    }
  },
  {
    name: "verify_project",
    description: "Run the Apex verification checks and report failures.",
    input: {}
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
    "Call one tool at a time as <tool name=\"...\">{\"key\":\"value\"}</tool>.",
    "Inspect before editing, then verify after editing."
  ].join("\n");
}

export function parseToolCall(text: string): ParsedToolCall | null {
  TOOL_PATTERN.lastIndex = 0;
  const match = TOOL_PATTERN.exec(text);

  if (!match) {
    return null;
  }

  try {
    const parsed = JSON.parse(match[2].trim()) as unknown;

    return {
      name: match[1],
      input: parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {}
    };
  } catch {
    return { name: match[1], input: {} };
  }
}

export async function runTool(tools: HybridTool[], call: ParsedToolCall): Promise<string> {
  const tool = tools.find((entry) => entry.name === call.name);

  if (!tool?.run) {
    return `Tool '${call.name}' is not executable in this context.`;
  }

  return await tool.run(call.input);
}
