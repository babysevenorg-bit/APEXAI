import { describe, expect, it } from "vitest";
import {
  APEX_AGENT_ROLE,
  PromptBudget,
  ToolErrorTracker,
  buildApexSystemPrompt,
  compactMessages,
  summarizeContext,
} from "./apex-agent";

describe("apex agent prompt", () => {
  it("builds a deterministic, backend-aware system prompt", () => {
    const first = buildApexSystemPrompt({ template: "vite-react", backend: true });
    const second = buildApexSystemPrompt({ template: "vite-react", backend: true });

    expect(first).toBe(second);
    expect(first).toContain(APEX_AGENT_ROLE);
    expect(first).toContain("environment variables");
    expect(first).toContain(".env.example");
    expect(first).toContain("view_project");
    expect(first).toContain("Project template: vite-react");
  });

  it("marks frontend-only requests", () => {
    const prompt = buildApexSystemPrompt({ backend: false });
    expect(prompt).toContain("This request is frontend-only");
  });

  it("includes agent mode, command catalog, and loaded skills", () => {
    const prompt = buildApexSystemPrompt({
      mode: "review",
      loadedSkills: [
        {
          id: "apex-review",
          name: "Apex review",
          description: "Read-only review",
          body: "Do not edit files while reviewing."
        }
      ]
    });

    expect(prompt).toContain('<agent_mode id="review">');
    expect(prompt).toContain("/review:");
    expect(prompt).toContain('<skill id="apex-review">');
    expect(prompt).toContain("Do not edit files while reviewing.");
  });
});

describe("ToolErrorTracker", () => {
  it("disables a tool after repeated failures and clears on success", () => {
    const tracker = new ToolErrorTracker(2);

    tracker.record("edit_file", true);
    expect(tracker.isDisabled("edit_file")).toBe(false);

    tracker.record("edit_file", true);
    expect(tracker.isDisabled("edit_file")).toBe(true);
    expect(tracker.summary()).toContain("edit_file");

    tracker.record("edit_file", false);
    expect(tracker.isDisabled("edit_file")).toBe(true);

    const fresh = new ToolErrorTracker(2);
    fresh.record("edit_file", true);
    fresh.record("edit_file", false);
    fresh.record("edit_file", true);
    expect(fresh.isDisabled("edit_file")).toBe(false);
  });
});

describe("PromptBudget", () => {
  it("reserves only what fits and resets", () => {
    const budget = new PromptBudget(10);
    expect(budget.reserve("12345")).toBe(true);
    expect(budget.remaining).toBe(5);
    expect(budget.reserve("123456")).toBe(false);
    budget.reset();
    expect(budget.remaining).toBe(10);
  });
});

describe("compactMessages", () => {
  it("collapses old tool results while keeping recent turns intact", () => {
    const messages = Array.from({ length: 10 }, (_, index) => ({
      role: index % 2 === 0 ? "user" : "tool",
      content: `message-${index}-${"x".repeat(200)}`,
      toolName: index % 2 === 0 ? undefined : "view_project",
    }));

    const compacted = compactMessages(messages, { keepRecent: 2, maxMarkerChars: 40 });

    expect(compacted).toHaveLength(10);
    expect(compacted[1].content).toContain("[compact view_project:");
    expect(compacted[1].content.length).toBeLessThan(200);
    expect(compacted[9].content).toBe(messages[9].content);
  });
});

describe("summarizeContext", () => {
  it("builds a structured handoff summary", () => {
    const summary = summarizeContext([
      { role: "user", content: "Build a dashboard for deliveries" },
      { role: "assistant", content: "Inspecting files" },
      { role: "tool", toolName: "view_project", content: "package.json\nsrc/App.tsx" },
      { role: "user", content: "Then verify it" }
    ]);

    expect(summary).toContain("## Objective");
    expect(summary).toContain("Build a dashboard for deliveries");
    expect(summary).toContain("Tools used: view_project.");
    expect(summary).toContain("## Next Move");
  });
});
