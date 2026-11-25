import { describe, expect, it } from "vitest";
import { appSpecSchema, type AppKind } from "@apex/core";
import { generateProject } from "./registry";

function spec(kind: AppKind) {
  return appSpecSchema.parse({
    name: "Smoke App",
    kind,
    summary: "A deterministic smoke-test project for Apex blueprint checks.",
    audience: "reviewers",
    theme: {
      style: "modern",
      primary: "#6d5efc",
      accent: "#22c55e",
      font: "inter",
      radius: "lg"
    },
    pages:
      kind === "api"
        ? []
        : [{ name: "Home", slug: "home", headline: "Home", sections: ["hero"] }],
    entities:
      kind === "api"
        ? [{ name: "Note", description: "A note", fields: [{ name: "title", type: "string" }] }]
        : [],
    features: []
  });
}

describe("Apex generated project instructions", () => {
  it("writes AGENTS.md into every blueprint", () => {
    for (const kind of ["website", "dashboard", "api"] as const) {
      const project = generateProject(spec(kind));
      const instructions = project.files.find((file) => file.path === "AGENTS.md");

      expect(instructions, `${kind} blueprint should include AGENTS.md`).toBeDefined();
      expect(instructions?.content).toContain("Inspect files before editing");
      expect(instructions?.content).toContain("verify after every meaningful change");
      expect(instructions?.content).toContain("Do not claim install, build, or test success");
    }
  });
});
