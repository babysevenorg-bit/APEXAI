import { describe, expect, it } from "vitest";
import {
  describeApexCommands,
  expandApexCommand,
  resolveApexPromptContext
} from "./agent-commands";

describe("Apex commands and skills", () => {
  it("expands slash commands without executing shell text", () => {
    const expanded = expandApexCommand('/review "src/App.tsx" check provider routing');

    expect(expanded.command?.name).toBe("review");
    expect(expanded.command?.mode).toBe("review");
    expect(expanded.text).toContain("src/App.tsx");
    expect(expanded.text).toContain("check provider routing");
    expect(expanded.text).not.toMatch(/!\`/);
  });

  it("leaves unknown slash commands and prose unchanged", () => {
    expect(expandApexCommand("/deploy everything").command).toBeNull();
    expect(expandApexCommand("Build a landing page").command).toBeNull();
  });

  it("loads command skills and explicit @skill mentions", () => {
    const context = resolveApexPromptContext("/plan the tool loop @apex-repair");

    expect(context.mode).toBe("plan");
    expect(context.command?.name).toBe("plan");
    expect(context.skills.map((skill) => skill.id)).toEqual(["apex-app-patterns", "apex-repair"]);
    expect(context.prompt).toContain("the tool loop");
    expect(context.prompt).not.toContain("@apex-repair");
    expect(context.prompt).not.toContain(" .");
  });

  it("advertises deterministic command names", () => {
    const names = describeApexCommands().map((command) => command.name);
    expect(names).toEqual(["plan", "review", "verify", "fix", "compact"]);
  });
});
