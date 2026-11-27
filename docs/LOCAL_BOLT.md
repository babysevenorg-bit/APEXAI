# Running the full Apex frontend locally (Apex bridge)

Apex keeps a **working, editable, fully Apex-branded copy** of the bolt.diy frontend at `vendor/bolt/`. The upstream at `reference/bolt.diy/` is untouched.

This is the full workbench — chat, file tree, CodeMirror editor, terminal, preview, git panel, settings, model selector — not the small workbench inside the Apex Next.js app.

## Architecture

```text
Apex desktop window (http://localhost:5173, served by Electron main)
  │  same-origin requests to /apex-api/nvidia/v1/...
  ▼
Electron main local API
  /apex-api/providers, /apex-api/providers/models, /apex-api/providers/active
  /apex-api/nvidia/v1/models, /apex-api/nvidia/v1/chat/completions
  │  injects the shared NVIDIA key in the main process
  ▼
NVIDIA NIM / OpenRouter
```

For local development, the workbench can instead use the standalone Next.js bridge on `:3001`; that origin is not used by the packaged app.

The real NVIDIA key exists only in `apps/web/.env.local` (gitignored) and is exported at runtime by the installed launcher. `vendor/bolt/.env.local` contains only a dummy bridge token (`apex-local-bridge`).

## Start it

Terminal 1 — Apex bridge:

```bash
cd "apex app builder"
PORT=3001 pnpm dev
```

Terminal 2 — Apex frontend:

```bash
cd "apex app builder/vendor/bolt"
pnpm dev
```

Open:

- `http://localhost:5173` — Apex by Spyro Companies workbench
- `http://localhost:3001` — Apex core/bridge

Windows PowerShell equivalents are in `vendor/bolt/README.md`. Full platform matrix: `docs/PLATFORMS.md`.

Packaged builds do not need these two terminals. Electron main serves the workbench and its `/apex-api/*` endpoints inside one process; no `:3001` listener or external dashboard is started. The installed launcher reads runtime credentials from `apps/web/.env.local`, and BYO keys are encrypted with AES-256-GCM. Only masked key previews are returned to the renderer.

## Model defaults

The workbench boots with:

- provider: **OpenAILike**
- model: **poolside/laguna-xs-2.1**
- 8 verified free NIM chat models in the picker

Laguna was chosen after live probes showed it reliably emits real newlines in `project_write_file` content. Nemotron models remain selectable for chat and planning but often flattened generated source in local probes.

## Chat composer controls

The chat bar includes two Apex-owned controls:

- **Agent effort** (`40%` / Medium by default) is a bounded `0–100` setting sent as `agentEffort` with the next chat request. It adds deterministic behavior guidance to the system prompt and narrows the existing agent step ceiling; it never changes the selected provider/model, tool permissions, or shell approval path.
- **Apex activity** opens a panel derived from the current turn's message/tool parts. It lists active and recent plan/tool steps, marks running work as “Still running,” and links to the matching tool row. It is a read-only monitor and never starts a background agent.

Clarification questions are reconciled against the latest streamed tool input, so late additions cannot leave an undefined answer during rendering.

## Branding applied

The vendored app now identifies as **Apex by Spyro Companies** everywhere a user normally looks:

- HTML title, meta description, onboarding, chat placeholder, alerts, terminal tab, PDF log exports, and support copy
- Header wordmarks, favicon, apple-touch icons, Electron product name/app ID, and social preview images
- Package name/author, Docker/Electron/Wrangler identities, User-Agent strings, and generated deploy names
- Prompts now say “You are Apex … created by Spyro Companies.”
- Documentation and bug-report panels point to bundled local pages in `vendor/bolt/public/apex-docs/` instead of upstream sites
- Browser storage keys were renamed from `bolt_*` to `apex_*`; `app/root.tsx` migrates legacy values once on boot

Intentionally preserved for compatibility:

- Internal protocol tags: `<boltArtifact>`, `<boltAction>`, `<bolt-quick-action>`, `bolt_file_modifications`
- Design-system namespaces: `i-bolt:*`, `bolt-elements-*`, `--bolt-elements-*`
- IndexedDB database names `boltHistory` / `boltDB` (avoids breaking existing chat history)
- Upstream `LICENSE` and copyright notices in `StickToBottom.tsx` / `useStickToBottom.tsx`

These are contracts or legal notices, not product identity.

## Patch list

| File | Change |
| --- | --- |
| `.env.local` | Apex bridge URL, dummy token, verified model list, default provider/model |
| `vite.config.ts` / `vite-electron.config.ts` | expose `OPENAI_LIKE_API_KEY` to Vite env |
| `app/lib/modules/llm/manager.ts` | honor `VITE_APEX_DEFAULT_PROVIDER` |
| `app/utils/constants.ts` | honor `VITE_APEX_DEFAULT_MODEL` |
| `app/lib/modules/llm/providers/openai-like.ts` | prefer the Apex bridge and explicit verified model list |
| `app/utils/apexTemplates.ts` | Apex-owned, offline text scaffolds pinned to current framework majors, including pre-generation starter instructions |
| `app/utils/selectStarterTemplate.ts` | resolves those local starter files before generation; remote GitHub templates remain a fallback for custom entries only |
| `app/lib/.server/llm/agent-stream.ts` | preserve AI SDK v7's non-enumerable `provider` property through stream wrappers; recover printed JSON/XML tool calls, normalize legacy tool names, deduplicate calls, retry a step when a small model returns prose instead of a call, and emit a safe read-only inspection, minimal plan, or approved verified-process fallback call instead of surfacing a tool-choice violation |
| `app/lib/.server/api/errors.ts` | translate transient upstream `502`/`503`/`504` failures into actionable retry-or-switch-model guidance instead of the generic provider-settings message |
| `app/lib/.server/llm/stream-text.ts` | inject a compact chef-inspired backend contract into build-mode prompts: local stack, env vars, typed data layer, realtime/uploads guidance, realistic seed data, and verify-before-claiming |
| `app/styles/index.scss` | Apex premium dark chrome: Apex-branded dark-dracula palette, layered background glow, subtle inset highlights, and denser spacing driven by `data-apex-chrome`; no Chef assets or components copied |
| `app/lib/runtime/projectMcp.ts` | always replace existing scaffold files; ignore `overwrite` from models that omit or mis-set it |
| `app/lib/runtime/projectMcp.shared.ts` | tell models that `overwrite` is ignored in Apex local builds |
| `app/root.tsx` | Apex favicon, apple-touch icon, one-time storage-key migration, and the `data-apex-chrome="dense-premium"` flag used by the Apex visual layer |
| `app/components/header/Header.tsx` | Apex by Spyro Companies wordmarks |
| `app/components/ui/DocumentationPanel.tsx` | bundled local Apex manual |
| `app/components/header/ReportBugPanel.tsx` | bundled local bug-report guide |
| `app/lib/api/updates.ts` | bundled local version file, no upstream update call |
| `package.json`, `electron-builder.yml`, `electron-update.yml`, `wrangler.jsonc` | Apex/Spyro Companies identities |
| `public/apex-logo-*.svg`, `public/apex-favicon.svg`, `public/*.png`, `assets/icons/*` | Apex visual assets |
| `public/apex-docs/*` | local manual, guides, release notes, and version file |
| `app/lib/apex-navigation.ts` | shared typed event for opening the settings panel from any surface |
| `app/lib/stores/settings.ts` | one-time bootstrap enables the Apex NVIDIA provider so the workbench is never left with zero providers |
| `app/components/onboarding/FirstRunOnboarding.tsx` | Apex-only setup: profile, “Apex community key connected” (no other provider/model choice), MCP, appearance; skipping still leaves Apex enabled |
| `app/components/header/Header.tsx` | always-visible “Apex Settings” button |
| `app/components/chat/BaseChat.tsx` | intro shortcuts for Apex Settings, Apex API Keys, Plugins, and local docs; effort/activity props flow into the composer |
| `app/components/chat/ApexEffortControl.tsx` | battery-style, bounded effort percentage control with tier presets; changes behavior only and keeps the selected model |
| `app/components/chat/ApexActivityMonitor.tsx` | read-only popover for active/recent plan and tool activity with still-running status and jump-to-tool-row links |
| `app/components/chat/ApexQuestionDialog.tsx` | reconciles streamed/restored clarification questions so late question additions cannot crash rendering |
| `app/lib/common/agentEffort.ts` | shared effort tiers, validation/normalization, prompt guidance, and step-ceiling cap |
| `app/components/chat/toolActivity.ts` | shared activity labels and derivation from existing message parts; no new execution capability |
| `app/components/sidebar/Menu.client.tsx` | Apex navigation grid (settings, keys, models, plugins, docs) |
| `app/components/chat/ModelSelector.tsx` | Apex-specific fallback with an “Open Apex settings” button; displays the internal `OpenAILike` bridge as “Apex” and no longer treats it as a local provider |
| `app/lib/apex-dashboard.ts` | same-origin local API URL derivation and the internal `OpenAILike` → “Apex” display-name mapping |
| `app/components/@settings/tabs/providers/cloud/CloudProvidersTab.tsx` | pins “Apex” as the main cloud provider card with a secure-by-default description and an in-app **Manage Apex keys** action; other cloud providers remain individually togglable |
| `app/components/@settings/tabs/providers/cloud/ApexConnectionDialog.tsx` | in-app key/model panel: save or remove NVIDIA/OpenRouter keys, pull models, auto-pick, test, and activate without opening a dashboard |
| `app/components/@settings/tabs/providers/local/LocalProvidersTab.tsx` | hides the `OpenAILike` bridge from Local Providers because it is the Apex cloud bridge, not a local model runtime |
| `app/lib/modules/llm/providers/openai-like.ts` | uses the same-origin local API URL; merges the model activated in Apex API Keys into the workbench model picker; bypasses provider model-list caching so a new activation appears without stale entries; preserves OpenRouter suffixes such as `:free` when parsing explicit model lists |
| `electron/main/utils/apex-local.ts` | serves packaged provider/key/model APIs from Electron main, injects keys server-side, encrypts BYO keys with AES-256-GCM, and streams chat completions |
| `electron/main/utils/apex-local-contract.ts` | pure provider/model contracts shared with unit tests |
| `electron/main/utils/apex-workbench.ts` | reports workbench status/restart IPC; packaged installs serve the workbench inside the desktop window instead of starting a separate `:5173` server |
| `electron/main/index.ts` | enforces one Apex instance, registers the local API handler, and creates the workbench window |
| `scripts/electron-dev.mjs` | starts the development bridge automatically in Electron dev unless one is already healthy |
| `scripts/start-all.mjs` | starts both bridge and workbench from the repo root with one command, reusing healthy services and cleaning up on exit |
| `scripts/apex-launch.sh` | user-local installed launcher: single-instance lock, stale-runtime handoff on updates, runtime key export, and FUSE-free AppImage extraction |
| `electron-builder.yml` | packages the workbench and Electron main only; no standalone bridge runtime |
| `apps/web/next.config.ts` | emits standalone Next.js output for the packaged bridge |
| `scripts/build-bridge-runtime.mjs` | copies the standalone bridge into the Electron app and rejects secret-like strings |
| `app/lib/.server/llm/project-tool-input.ts` | repair `NoSuchToolError` / `InvalidToolInputError` by mapping legacy tool names (including `create_directory` / `mkdir` / `delete_folder`), `<boltArtifact>` / `<boltAction>` XML, filename-style calls, and raw source text onto only the tools supplied for the current step; default `recursive: true` on loose delete calls so directory cleanup does not fail; normalize loose plans and completion arguments; drop undeclared keys such as a model-authored `description`; return safe schema hints without echoing model input |
| `app/lib/.server/llm/agent-loop.ts` | export the completion schema for repair; keep all task tools available before a plan is recorded so small models do not trigger `NoSuchToolError`, while still withholding `agent_complete` until a plan exists |
| `app/lib/common/agentLoop.ts` | tell the model that completion requires a plan, without forbidding an early edit that a small model makes before recording one; track the running preview process ID for verified fallback calls |
| `app/lib/common/prompts/project-tools.ts` | explicitly require supplied tool names and warn against filename/legacy artifact tool names |
| `app/lib/.server/llm/stream-text.ts` / `app/routes/api.chat.ts` | pass the verified missing-call fallback into the recovery wrapper; only a live preview process can supply its process ID, and normal completion gating remains authoritative |
| `app/lib/.server/llm/*.spec.ts`, `app/lib/common/prompts/project-tools.spec.ts` | regression coverage for repair, JSON/XML recovery, plan normalization, pre-plan tool availability, verified missing-call fallback, and undeclared-field removal |
| `app/types/designPalettes.ts`, `app/types/designPaletteCatalog.ts`, `app/components/ui/ColorSchemeDialog.tsx` | 35 curated, attributed palettes from current design systems, searchable presets, and a four-question design popup that maps answers to a concrete scheme |
| `app/lib/.server/llm/prompt-workstyle.ts`, `app/lib/common/prompts/project-tools.ts` | ask design-direction/appearance/finish questions in the clarification popup when a visual build has no chosen palette, and reuse exact curated palette values |
| `app/lib/runtime/localDatabaseKit.ts`, `app/lib/hooks/usePenguinDatabase.ts` | recover malformed `package.json` content in the Penguin setup planner instead of crashing the workbench render; warn when a repair was applied |

## Verification

The `curl` examples below exercise the development bridge. In the packaged app, the same contract is available to the renderer under `/apex-api/...` and can be verified in the window with `fetch('/apex-api/nvidia/v1/active')`.

```bash
curl http://localhost:3001/api/nvidia/v1/models
curl -X POST http://localhost:3001/api/nvidia/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"poolside/laguna-xs-2.1","messages":[{"role":"user","content":"Say OK"}]}'
```

Expected: 8 models and a 200 chat completion. Focused repair coverage:

```bash
cd vendor/bolt
pnpm vitest run app/lib/.server/llm/project-tool-input.spec.ts \
  app/lib/.server/llm/agent-stream.spec.ts \
  app/lib/.server/llm/agent-loop.spec.ts \
  app/lib/.server/llm/starter-build-stream.spec.ts \
  app/lib/common/agentLoop.spec.ts \
  app/lib/common/prompts/project-tools.spec.ts
```

Then run `pnpm typecheck && pnpm lint && pnpm build` in `vendor/bolt` and `pnpm typecheck && pnpm build` at the repository root.

An empty or whitespace-only `NVIDIA_CHAT_MODELS` is treated as unset (`apps/web/lib/server-config.ts`), so a bridge can never silently disable the verified default allowlist.

Provider activation is owned by the Apex main process in packaged builds. **Apex Settings → API & Keys → Manage Apex keys** posts NVIDIA or OpenRouter credentials to `/apex-api/providers`, pulls `/apex-api/providers/models`, tests with `/apex-api/providers/test`, and activates with `/apex-api/providers/active`. The raw key never leaves the main process. `/apex-api/nvidia/v1/chat/completions` treats the activated model as authoritative, so the workbench's baked-in Laguna default is rewritten to the activated provider/model before the upstream request. `/apex-api/nvidia/v1/active` is a secret-free endpoint the workbench uses to show that model in its picker.

A provider flow can be smoke-tested against a local OpenAI-compatible mock. Replace the dummy values below with a key you own when testing real services:

```bash
curl -X POST http://localhost:3001/api/providers \
  -H 'Content-Type: application/json' \
  -d '{"provider":"nvidia","apiKey":"dummy-key","baseUrl":"http://127.0.0.1:4101/v1"}'
curl 'http://localhost:3001/api/providers/models?provider=nvidia'
curl -X POST http://localhost:3001/api/providers/test \
  -H 'Content-Type: application/json' \
  -d '{"provider":"nvidia","model":"mock/model-one:free"}'
curl -X POST http://localhost:3001/api/providers/active \
  -H 'Content-Type: application/json' \
  -d '{"provider":"nvidia","model":"mock/model-one:free","tested":true}'
curl http://localhost:3001/api/nvidia/v1/active
```

A full browser generation was also verified with `poolside/laguna-xs-2.1` in both **Full Access** and **Ask For All**: the scaffold was created, Laguna edited the generated app files, `npm install` / `npm run dev` / `npm run lint` succeeded in the WebContainer, and the preview rendered the generated landing page. Both final runs had zero occurrences of `NoSuchToolError`, `Server Error`, `An error occurred`, `Custom error`, `unavailable tool`, `Invalid build plan`, `Failed:`, and `Streaming provider error`.
