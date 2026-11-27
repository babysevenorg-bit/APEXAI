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
  const exactFile = (name) => files.find((file) => file.path === name)?.content ?? "";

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
    case "penguin-config": {
      const config = exactFile("penguin.config.json");
      return {
        ok:
          !!config &&
          config.includes('"name"') &&
          config.includes('"mode"') &&
          config.includes('"buckets"') &&
          !/nvapi-|-----BEGIN/.test(config),
        detail: "secret-free Penguin setup config present",
      };
    }
    case "penguin-serverless": {
      const adapter = exactFile("server/penguin-serverless.mjs");
      return {
        ok: !!adapter && adapter.includes("penguinHandler") && /Connectable/i.test(adapter),
        detail: "serverless handler adapter present with deferred hosting",
      };
    }
    case "penguin-fullstack-server": {
      const server = exactFile("server/fullstack.mjs");
      return {
        ok: !!server && server.includes("penguinHandler") && server.includes("/app-api/") && server.includes("/_apex/db"),
        detail: "one server serves UI, DB API and console",
      };
    }
    case "penguin-browser-ui": {
      const html = exactFile("public/index.html");
      const app = exactFile("public/app.js");
      return {
        ok:
          !!html &&
          !!app &&
          html.includes("Open Penguin DB console") &&
          app.includes("reviewStatement") &&
          app.includes("/penguin/objects"),
        detail: "browser UI covers console, review and storage",
      };
    }
    case "penguin-signup-form": {
      const html = exactFile("public/index.html");
      const app = exactFile("public/app.js");
      const fields = ["handle", "email", "displayName", "owner"].every((name) =>
        new RegExp(`name=["']${name}["']`).test(html));
      return {
        ok:
          /id=["']registerForm["']/.test(html) &&
          fields &&
          !/type=["']password["']/i.test(html) &&
          !/name=["']password/i.test(html) &&
          app.includes("table: 'penguin_users'"),
        detail: "secret-free signup form posts a penguin_users INSERT through the review API",
      };
    }
    case "penguin-registration-table": {
      const migration = files.find((file) =>
        /^db\/migrations\/.*registration\.sql$/i.test(file.path) &&
        /CREATE TABLE IF NOT EXISTS penguin_users/i.test(file.content));
      const columns = migration
        ? ["handle", "email", "display_name", "owner"].every((column) => migration.content.includes(column))
        : false;
      return {
        ok:
          !!migration &&
          columns &&
          /INSERT INTO penguin_users/i.test(migration.content) &&
          /ON CONFLICT \(handle\) DO NOTHING/i.test(migration.content),
        detail: "append-only registration migration with an idempotent seed row",
      };
    }
    case "penguin-console-deeplink": {
      const html = exactFile("public/index.html").replaceAll("&amp;", "&");
      const app = exactFile("public/app.js");
      return {
        ok:
          html.includes("/_apex/db?view=tables&table=penguin_users") &&
          app.includes("/_apex/db?view=tables&table=penguin_users&highlight=") &&
          /highlight=/.test(app),
        detail: "visible console table link plus a highlighted-row link after apply",
      };
    }
    case "penguin-registered-row-queryable": {
      const app = exactFile("public/app.js");
      const html = exactFile("public/index.html");
      return {
        ok:
          app.includes("/rows?table=penguin_users") &&
          /SELECT id, handle, email, display_name, owner FROM penguin_users[\s\S]{0,120}WHERE id = /.test(app) &&
          /row\.id/.test(app) &&
          html.includes('id="registeredUsers"') &&
          html.includes('id="verifiedRow"'),
        detail: "applied user id is read back with a read-only query and rendered in the UI",
      };
    }
    case "penguin-relations":
      return {
        ok:
          /REFERENCES demo_profiles/i.test(contents) &&
          /profile_id/i.test(contents) &&
          /\bowner\b/i.test(contents),
        detail: "real foreign key and owner fields present",
      };
    case "penguin-review-first":
      return {
        ok:
          contents.includes("requiresConfirmation") &&
          contents.includes("fingerprint") &&
          contents.includes("confirmation"),
        detail: "review-first mutation protocol present",
      };
    case "penguin-storage":
      return {
        ok:
          contents.includes("contentBase64") &&
          contents.includes("penguin_buckets") &&
          contents.includes("penguin_objects"),
        detail: "local bucket and object APIs present",
      };
    case "no-raw-secrets":
      return {
        ok: !/nvapi-[A-Za-z0-9_-]{20,}/.test(contents) && !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(contents),
        detail: "no raw provider key or private key in generated files",
      };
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
