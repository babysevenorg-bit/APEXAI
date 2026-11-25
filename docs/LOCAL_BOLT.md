# Running the full Apex frontend locally (Apex bridge)

Apex keeps a **working, editable, fully Apex-branded copy** of the bolt.diy frontend at `vendor/bolt/`. The upstream at `reference/bolt.diy/` is untouched.

This is the full workbench — chat, file tree, CodeMirror editor, terminal, preview, git panel, settings, model selector — not the small workbench inside the Apex Next.js app.

## Architecture

```text
Browser (Apex workbench on :5173)
  │  OpenAI-compatible requests to /v1/models and /v1/chat/completions
  ▼
Apex bridge (Next.js on :3001)
  /api/nvidia/v1/models
  /api/nvidia/v1/chat/completions
  │  injects the shared NVIDIA key server-side
  ▼
NVIDIA NIM
```

The real NVIDIA key exists only in `apps/web/.env.local` (gitignored). `vendor/bolt/.env.local` contains only a dummy bridge token (`apex-local-bridge`).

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

Packaged builds do not need these two terminals. `pnpm build:bridge` copies a Next.js standalone bridge into `vendor/bolt/resources/bridge/`, and the Electron app starts it automatically on `:3001` before the workbench loads. The first run asks for a free NVIDIA key and stores it encrypted with Electron `safeStorage`; the key is never returned to the renderer.

## Model defaults

The workbench boots with:

- provider: **OpenAILike**
- model: **poolside/laguna-xs-2.1**
- 8 verified free NIM chat models in the picker

Laguna was chosen after live probes showed it reliably emits real newlines in `project_write_file` content. Nemotron models remain selectable for chat and planning but often flattened generated source in local probes.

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
| `app/utils/selectStarterTemplate.ts` | fail-soft local scaffold when GitHub template fetch is blocked |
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
| `app/components/chat/BaseChat.tsx` | intro shortcuts for Apex Settings, Apex API Keys, Plugins, and local docs |
| `app/components/sidebar/Menu.client.tsx` | Apex navigation grid (settings, keys, models, plugins, docs) |
| `app/components/chat/ModelSelector.tsx` | Apex-specific fallback with an “Open Apex settings” button; displays the internal `OpenAILike` bridge as “Apex” and no longer treats it as a local provider |
| `app/lib/apex-dashboard.ts` | shared bridge/dashboard URL derivation and the `OpenAILike` → “Apex” display-name mapping |
| `app/components/@settings/tabs/providers/cloud/CloudProvidersTab.tsx` | pins “Apex” as the main cloud provider card with a secure-by-default description and an “Open Apex API Keys” action; other cloud providers remain individually togglable |
| `app/components/@settings/tabs/providers/local/LocalProvidersTab.tsx` | hides the `OpenAILike` bridge from Local Providers because it is the Apex cloud bridge, not a local model runtime |
| `app/lib/modules/llm/providers/openai-like.ts` | uses the shared bridge URL; merges the model activated in Apex API Keys into the workbench model picker; bypasses provider model-list caching so a new activation appears without stale entries; preserves OpenRouter suffixes such as `:free` when parsing explicit model lists |
| `electron/main/utils/apex-bridge.ts` | auto-starts the bundled standalone bridge, verifies/stores the NVIDIA key encrypted, exposes status IPC, and shuts the bridge down on quit; does not override `NVIDIA_CHAT_MODELS` with an empty string, which would disable the verified default allowlist |
| `electron/main/utils/apex-workbench.ts` | auto-starts the bundled Vite workbench preview server on `:5173`, exposes status/restart IPC, reuses an already healthy server, and shuts it down on quit |
| `electron/main/index.ts` | waits for both the bridge and workbench servers before creating the workbench window |
| `scripts/electron-dev.mjs` | starts the bridge automatically in Electron dev unless one is already healthy |
| `scripts/start-all.mjs` | starts both bridge and workbench from the repo root with one command, reusing healthy services and cleaning up on exit |
| `electron-builder.yml` | ships the standalone bridge as an extra resource outside ASAR |
| `apps/web/next.config.ts` | emits standalone Next.js output for the packaged bridge |
| `scripts/build-bridge-runtime.mjs` | copies the standalone bridge into the Electron app and rejects secret-like strings |
| `app/lib/.server/llm/project-tool-input.ts` | repair `NoSuchToolError` / `InvalidToolInputError` by mapping legacy tool names (including `create_directory` / `mkdir` / `delete_folder`), `<boltArtifact>` / `<boltAction>` XML, filename-style calls, and raw source text onto only the tools supplied for the current step; default `recursive: true` on loose delete calls so directory cleanup does not fail; normalize loose plans and completion arguments; drop undeclared keys such as a model-authored `description`; return safe schema hints without echoing model input |
| `app/lib/.server/llm/agent-loop.ts` | export the completion schema for repair; keep all task tools available before a plan is recorded so small models do not trigger `NoSuchToolError`, while still withholding `agent_complete` until a plan exists |
| `app/lib/common/agentLoop.ts` | tell the model that completion requires a plan, without forbidding an early edit that a small model makes before recording one; track the running preview process ID for verified fallback calls |
| `app/lib/common/prompts/project-tools.ts` | explicitly require supplied tool names and warn against filename/legacy artifact tool names |
| `app/lib/.server/llm/stream-text.ts` / `app/routes/api.chat.ts` | pass the verified missing-call fallback into the recovery wrapper; only a live preview process can supply its process ID, and normal completion gating remains authoritative |
| `app/lib/.server/llm/*.spec.ts`, `app/lib/common/prompts/project-tools.spec.ts` | regression coverage for repair, JSON/XML recovery, plan normalization, pre-plan tool availability, verified missing-call fallback, and undeclared-field removal |

## Verification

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

An empty or whitespace-only `NVIDIA_CHAT_MODELS` is treated as unset (`apps/web/lib/server-config.ts`), so a packaged bridge can never silently disable the verified default allowlist.

The foundation dashboard now owns provider activation. `Settings → Apex API Keys` posts NVIDIA or OpenRouter credentials to `/api/providers`, pulls `/api/providers/models`, tests with `/api/providers/test`, and activates with `/api/providers/active`. The raw key never leaves the server. `/api/nvidia/v1/chat/completions` treats the activated model as authoritative, so the workbench's baked-in Laguna default is rewritten to the activated provider/model before the upstream request. `/api/nvidia/v1/active` is a secret-free endpoint the workbench uses to show that model in its picker.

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
