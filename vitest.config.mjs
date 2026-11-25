import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@apex/core": resolve(import.meta.dirname, "packages/core/src/index.ts"),
      "@apex/models": resolve(import.meta.dirname, "packages/models/src/index.ts"),
      "@apex/blueprints": resolve(import.meta.dirname, "packages/blueprints/src/index.ts"),
      "@apex/orchestrator": resolve(import.meta.dirname, "packages/orchestrator/src/index.ts"),
      "@apex/sandbox": resolve(import.meta.dirname, "packages/sandbox/src/index.ts"),
      "@apex/hybrid": resolve(import.meta.dirname, "packages/hybrid/src/index.ts"),
    },
  },
  test: {
    include: ["packages/**/*.spec.ts"],
    environment: "node",
  },
});
