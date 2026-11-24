import type { SandboxProvider } from "./types";
import { StaticCheckSandbox } from "./providers/logging";

export function createSandboxProvider(): SandboxProvider {
  const enabled = process.env.APEX_SANDBOX_ENABLED === "true";
  if (enabled) {
    // Production: replace this with an E2B/Daytona-backed provider that runs
    // install, build, test, lint, and Playwright checks in an isolated VM.
    return new StaticCheckSandbox();
  }
  return new StaticCheckSandbox();
}
