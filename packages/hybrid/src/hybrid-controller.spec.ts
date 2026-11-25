import { describe, expect, it } from "vitest";
import type { ProjectFile } from "@apex/core";
import { HybridController } from "./hybrid-controller";

const files = (): ProjectFile[] => [
  { path: "package.json", content: '{"name":"demo","scripts":{"dev":"vite"}}' },
  { path: "src/App.tsx", content: "export default function App() {\n  return <h1>Hello</h1>;\n}\n" },
];

describe("HybridController chef-inspired tools", () => {
  it("requires viewing before an exact-match edit", async () => {
    const controller = new HybridController();
    controller.register("project-1", files(), "test");

    await expect(
      controller.runToolCall("project-1", {
        name: "edit_file",
        input: { path: "src/App.tsx", search: "Hello", replace: "Hi" },
      }),
    ).rejects.toThrow("before editing");

    const viewed = await controller.runToolCall(
      "project-1",
      '<tool name="view_project">{"path":"src/App.tsx"}</tool>',
    );
    expect(viewed.output).toContain("1: export default function App()");

    const edited = await controller.runToolCall("project-1", {
      name: "edit_file",
      input: { path: "src/App.tsx", search: "Hello", replace: "Hi" },
    });
    expect(edited.output).toContain("Edited 'src/App.tsx'");
    expect(edited.files?.find((file) => file.path === "src/App.tsx")?.content).toContain("Hi");
  });

  it("adds dependencies through npm_install", async () => {
    const controller = new HybridController();
    controller.register("project-2", files());

    const result = await controller.runToolCall("project-2", {
      name: "npm_install",
      input: { packages: "zod lucide-react@0.400.0", dev: false },
    });

    expect(result.output).toContain("zod@latest");
    const packageJson = JSON.parse(
      result.files?.find((file) => file.path === "package.json")?.content ?? "{}",
    );
    expect(packageJson.dependencies.zod).toBe("latest");
    expect(packageJson.dependencies["lucide-react"]).toBe("0.400.0");
  });

  it("documents environment variables without real values", async () => {
    const controller = new HybridController();
    controller.register("project-3", files());

    const result = await controller.runToolCall("project-3", {
      name: "set_env_var",
      input: { name: "DATABASE_URL", description: "Local SQLite connection string" },
    });

    expect(result.output).toContain("DATABASE_URL");
    const envFile = result.files?.find((file) => file.path === ".env.example");
    expect(envFile?.content).toContain("DATABASE_URL= # Local SQLite connection string");
  });

  it("provides docs and a deployment checklist", async () => {
    const controller = new HybridController();
    controller.register("project-4", files());

    const docs = await controller.runToolCall("project-4", {
      name: "lookup_docs",
      input: { topic: "backend" },
    });
    expect(docs.output).toContain("handlers typed");

    const prep = await controller.runToolCall("project-4", {
      name: "deploy_prep",
      input: { target: "container" },
    });
    expect(prep.output).toContain("Deployment target: container");
    expect(prep.output).toContain(".dockerignore");
  });

  it("verifies projects with expanded checks", async () => {
    const controller = new HybridController();
    controller.register("project-5", files());

    const result = await controller.runToolCall("project-5", {
      name: "verify_project",
      input: {},
    });

    expect(result.output).toContain("PASS package-scripts");
    expect(result.output).toContain("PASS json-syntax");
  });
});
