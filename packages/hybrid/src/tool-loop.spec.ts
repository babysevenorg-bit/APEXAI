import { describe, expect, it } from "vitest";
import { runTool, parseToolCall, apexHybridTools } from "./tool-loop";

describe("parseToolCall", () => {
  it("parses XML tool calls", () => {
    expect(parseToolCall('<tool name="view_project">{"path":"src/App.tsx"}</tool>')).toEqual({
      name: "view_project",
      input: { path: "src/App.tsx" },
    });
  });

  it("parses fenced/JSON tool calls", () => {
    expect(parseToolCall('{"tool":"lookup_docs","input":{"topic":"backend"}}')).toEqual({
      name: "lookup_docs",
      input: { topic: "backend" },
    });
  });

  it("returns null for prose", () => {
    expect(parseToolCall("OK.")).toBeNull();
  });
});

describe("tool definitions", () => {
  it("includes the expanded chef-inspired toolset", () => {
    const names = apexHybridTools.map((tool) => tool.name);
    expect(names).toContain("view_project");
    expect(names).toContain("edit_file");
    expect(names).toContain("verify_project");
    expect(names).toContain("npm_install");
    expect(names).toContain("lookup_docs");
    expect(names).toContain("set_env_var");
    expect(names).toContain("deploy_prep");
  });

  it("reports non-executable tools safely", async () => {
    const output = await runTool(apexHybridTools, { name: "unknown", input: {} });
    expect(output).toContain("not executable");
  });

  it("enforces the agent mode before running a tool", async () => {
    let ran = false;
    const tool = {
      name: "edit_file",
      description: "test",
      input: {},
      run: () => {
        ran = true;
        return "edited";
      }
    };

    const output = await runTool([tool], { name: "edit_file", input: { path: "src/App.tsx" } }, "plan");

    expect(ran).toBe(false);
    expect(output).toContain("blocked in Plan mode");
  });
});
