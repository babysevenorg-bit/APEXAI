import type { GeneratedProject, VerificationCheck, VerificationResult } from "@apex/core";
import type { SandboxProvider } from "../types";

export class StaticCheckSandbox implements SandboxProvider {
  readonly name = "static-check";

  async verify(project: GeneratedProject): Promise<VerificationResult> {
    const checks: VerificationCheck[] = [];
    const paths = new Set(project.files.map((file) => file.path));

    checks.push({
      name: "project-has-files",
      ok: project.files.length > 0,
      output: `${project.files.length} generated files`
    });

    checks.push({
      name: "has-readme",
      ok: paths.has("README.md"),
      output: paths.has("README.md") ? "README.md present" : "README.md missing"
    });

    checks.push({
      name: "no-empty-files",
      ok: project.files.every((file) => file.content.length > 0 || file.path === "app/__init__.py"),
      output: "Checked generated file contents"
    });

    checks.push({
      name: "has-verification-command",
      ok: project.commands.length > 0,
      output: project.commands.map((command) => command.label).join(", ")
    });

    return { ok: checks.every((check) => check.ok), checks };
  }
}
