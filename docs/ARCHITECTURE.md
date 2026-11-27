# Architecture

## Product loop

```text
Prompt
  → typed AppSpec
  → deterministic blueprint
  → generated project files
  → verification
  → preview / edit / deploy
```

## Why spec first?

Weak and small models are unreliable when asked to write arbitrary files. The system asks the model for a compact JSON specification, validates it with Zod, repairs invalid output, and then uses deterministic TypeScript generators to create the project. This is the mechanism that makes cheap models usable.

## Model adaptation

1. `GET /v1/models` discovers models available to the user's NVIDIA key.
2. `inferProfile` estimates tier and capabilities from model IDs.
3. `ModelRouter` assigns roles by capability:
   - classifier/summarizer → smallest usable model
   - planner → largest or reasoning-capable model
   - coder/repair → code-capable medium/large model
   - vision → vision-capable model
4. `generateJson` adapts prompts by tier and retries schema failures.
5. User preferences can override any role model.

## Credential isolation

Credentials are stored in an encrypted JSON vault keyed by an HTTP-only session cookie. The browser receives only a masked key and status. Production deployments should replace the file vault with Postgres plus a KMS-managed key and add per-user accounts/rate limits.

## Hybrid helpers

`packages/hybrid` keeps two small, locally implemented helpers:

1. **Snapshots (dyad-inspired)** — `SnapshotStore` records a checksummed,
   restorable copy of every generated project. `BuildEngine` registers the
   snapshot during a build; `/api/hybrid` lists and restores it. No Electron,
   SQLite, or `dyad/src/pro/**` code is used.
2. **Tool loop (chef-inspired)** — `apexHybridTools` describes an expanded
   `view_project` → `edit_file` → `verify_project` loop plus `npm_install`,
   `lookup_docs`, `set_env_var`, and `deploy_prep`. `HybridController` parses
   `<tool>` XML or JSON tool calls, enforces view-before-edit with exact-match
   guards, and applies changes to in-memory project files. Convex auth,
   provisioning, and control-plane code are excluded.

3. **Chef-inspired agent prompt** — `packages/hybrid/src/apex-agent.ts` builds a
   deterministic, backend-aware system prompt with solution constraints,
   environment/secret rules, prompt budgets, repeated-error tool disabling,
   and message compaction. A compact version is injected into the bolt
   workbench build prompt, teaching smaller models to build complete local
   apps without assuming a hosted backend.
4. **OpenCode-inspired capabilities** — `agent-capabilities.ts` defines
   `build`/`plan`/`review` modes with ordered permission rules and
   last-match-wins authorization. `runTool()` and `HybridController` enforce
   those rules server-side before any tool executes. `agent-skills.ts` and
   `agent-commands.ts` expose short on-demand instruction packets and safe
   slash-command expansion, while `summarizeContext()` produces a structured
   handoff summary. Modes are scoped per project/session, so one browser
   session cannot change another session's permissions.

In the Electron workbench, OpenCode-style `read`, `glob`, `grep` and `shell`
requests are repaired to Apex's native `project_read_file`,
`project_list_paths`, `project_search_content` and `project_run_command` tools;
shell commands still require normal approval. Apex does not ship a child
`subagent`/`task` runtime — requested delegation becomes visible `agent_plan`
steps executed in the same reviewed project session.

The workbench chat bar also exposes a bounded `agentEffort` percentage. The
client persists it as a secure cookie and sends it in the validated chat body;
the route converts it into prompt guidance and a narrower step ceiling without
changing model routing or approval boundaries. The adjacent activity monitor is
derived from message parts only, so it reports live and recent tool/plan work
without creating delegated sessions or executing commands.

The Workbench **Hybrid** tab exposes all four helpers and applies restored or
edited files to the current code/diff/preview views. Generated projects also
receive an `AGENTS.md` with inspect-edit-verify and secret-handling rules.
Apex Chefshot (`scripts/chefshot.mjs`)
drives the bridge and eval harness from the terminal, and `evals/run.mjs` scores
generated projects against `evals/tasks.json`.

## Verification

`SandboxProvider` currently runs static checks. Production implementation:

1. Create an isolated E2B/Daytona sandbox from a pre-warmed template.
2. Write generated files.
3. Run install, typecheck, lint, build, and tests.
4. Start the app and expose a preview port.
5. Use Playwright to click key flows and capture screenshots.
6. Feed structured failures back into the repair stage.
