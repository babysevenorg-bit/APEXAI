#!/usr/bin/env node
/**
 * Test-kitchen style eval harness for Apex.
 *
 * Pattern inspired by chef's test-kitchen (Apache-2.0). This is a local,
 * offline scorer: it checks generated project files against the task checks
 * in evals/tasks.json. No Convex backend or hosted control plane is used.
 *
 * Usage:
 *   node evals/run.mjs <project-dir-or-json> [task-id]
 *
 * The input can be:
 *   - a directory containing generated project files
 *   - a JSON file with { files: [{ path, content }] } or a bare file array
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const TASKS_FILE = resolve(import.meta.dirname, "tasks.json");
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next"]);

function loadTasks() {
  const parsed = JSON.parse(readFileSync(TASKS_FILE, "utf8"));
  return Array.isArray(parsed.tasks) ? parsed.tasks : [];
}

function collectFiles(inputPath) {
  const absolute = resolve(inputPath);
  if (!existsSync(absolute)) throw new Error(`Input path does not exist: ${inputPath}`);

  if (statSync(absolute).isFile()) {
    const parsed = JSON.parse(readFileSync(absolute, "utf8"));
    const files = Array.isArray(parsed) ? parsed : parsed.files;
    if (!Array.isArray(files)) throw new Error("JSON input must contain a files array.");
    return files.map((file) => ({
      path: String(file.path ?? ""),
      content: String(file.content ?? "")
    }));
  }

  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name));
      } else if (entry.isFile()) {
        const fullPath = join(dir, entry.name);
        files.push({
          path: relative(absolute, fullPath).replaceAll("\\", "/"),
          content: readFileSync(fullPath, "utf8")
        });
      }
    }
  };
  walk(absolute);
  return files;
}

function runCheck(check, files) {
  const paths = files.map((file) => file.path);
  const contents = files.map((file) => file.content).join("\n");
  const hasPath = (fragment) => paths.some((path) => path.toLowerCase().includes(fragment));

  switch (check) {
    case "build":
      return {
        ok: hasPath("package.json") || hasPath("index.html") || hasPath("pyproject.toml"),
        detail: "project manifest present"
      };
    case "pytest":
      return {
        ok: hasPath("test_") || hasPath("pytest.ini") || contents.includes("pytest"),
        detail: "pytest configuration or tests present"
      };
    case "has-health":
      return {
        ok: contents.includes("/api/health") || contents.includes("healthcheck"),
        detail: "health endpoint referenced"
      };
    case "has-crud":
      return {
        ok: /\b(crud|create|read|update|delete)\b/i.test(contents),
        detail: "CRUD operations referenced"
      };
    case "responsive":
      return {
        ok: /@media|sm:|md:|lg:|grid-cols|flex-wrap/.test(contents),
        detail: "responsive styles present"
      };
    case "has-hero":
      return { ok: /hero|banner/i.test(contents), detail: "hero section referenced" };
    case "has-pricing":
      return { ok: /pricing|price|plan/i.test(contents), detail: "pricing section referenced" };
    case "has-faq":
      return { ok: /faq|frequently asked/i.test(contents), detail: "FAQ section referenced" };
    case "has-driver-entity":
      return { ok: /driver/i.test(contents), detail: "driver entity referenced" };
    case "has-vehicle-entity":
      return { ok: /vehicle/i.test(contents), detail: "vehicle entity referenced" };
    case "has-job-entity":
      return { ok: /job|delivery/i.test(contents), detail: "job entity referenced" };
    default:
      return { ok: new RegExp(check, "i").test(contents), detail: `matched /${check}/i` };
  }
}

function main() {
  const [inputPath, taskFilter] = process.argv.slice(2);
  if (!inputPath) {
    console.error("Usage: node evals/run.mjs <project-dir-or-json> [task-id]");
    process.exit(1);
  }

  const files = collectFiles(inputPath);
  const tasks = loadTasks().filter((task) => !taskFilter || task.id === taskFilter);
  if (!tasks.length) throw new Error(`No tasks matched${taskFilter ? ` filter '${taskFilter}'` : ""}.`);

  let totalChecks = 0;
  let passedChecks = 0;
  const report = tasks.map((task) => {
    const checks = (task.checks ?? []).map((check) => {
      const result = runCheck(check, files);
      totalChecks++;
      if (result.ok) passedChecks++;
      return { check, ...result };
    });
    return {
      id: task.id,
      prompt: task.prompt,
      passed: checks.every((check) => check.ok),
      checks
    };
  });

  console.log(JSON.stringify({
    input: inputPath,
    fileCount: files.length,
    summary: {
      tasks: tasks.length,
      tasksPassed: report.filter((task) => task.passed).length,
      checks: totalChecks,
      checksPassed: passedChecks
    },
    results: report
  }, null, 2));

  process.exitCode = report.every((task) => task.passed) ? 0 : 1;
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
