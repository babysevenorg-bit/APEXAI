# Apex by Spyro Companies

A free, NVIDIA NIM-powered hybrid AI app builder. Apex by Spyro Companies combines the best ideas from open-source app builders into a **new** codebase without modifying the upstream repositories.

Target platforms: **Windows 10/11, macOS 12+, and Linux** (current development host: Pop!_OS). See `docs/PLATFORMS.md` for the support matrix.

## Hybrid strategy

The upstream repos are kept read-only under `reference/`:

| Repo | Role in Apex | License boundary |
| --- | --- | --- |
| `bolt.diy` | Actual full frontend, copied to `vendor/bolt/` and editable; primary UX donor | MIT; WebContainers has separate terms and is local-only here |
| `dyad` | Versioning/revert, model fallback, deploy taxonomy — design reference only | Apache-2.0 outside `src/pro`; `src/pro` is FSL and excluded |
| `chef` | Backend-aware codegen and snapshot ideas — design reference only | Apache-2.0; Convex control-plane code excluded |

OpenCode V2 documentation was also consulted for generic runtime patterns: explicit agent modes, ordered permission rules, on-demand skills, slash commands, and structured context summaries. No OpenCode source, configuration, runtime, or branding is vendored into Apex.

See `THIRD_PARTY_NOTICES.md` for exact boundaries.

## What works now

- Apex runs free by default using a server-side `NVIDIA_API_KEY`.
- Apex settings has an **Apex API Keys** page where users add NVIDIA or OpenRouter keys, pull models, test one, and activate it.
- Keys are verified against the provider's `/v1/models` endpoint and remain server-side.
- User keys are encrypted at rest with AES-256-GCM; only masked previews reach the browser.
- The activated provider/model is used by the workbench through the local Apex bridge.
- Available models are discovered dynamically from NVIDIA or OpenRouter catalogs.
- NVIDIA models are filtered by capability and routed to roles: classifier, planner, coder, repair, summarizer, vision.
- A prompt becomes a typed `AppSpec` via schema-constrained JSON generation with repair retries.
- The spec is rendered by deterministic blueprints: website, dashboard, or Python API.
- A verification stage checks generated files and records a build trace.
- An Apex-branded workbench inside the Apex UI: file tree, editable code view, static preview, diff review, exact-match patching, and action timeline.
- The **full Apex-branded frontend** runs locally at `http://localhost:5173` from `vendor/bolt/`, using Apex's same-origin local API in the desktop app. See `docs/LOCAL_BOLT.md`.
- A separate **Apex Light** GUI runs in one Node process at `http://127.0.0.1:4173` for 4 GB RAM HDD/SSD PCs. It keeps the Apex look and build engine without Electron, Next.js, React, or WebContainers. `pnpm start:apex` scans the PC and recommends Light or Max before launching. See `docs/LIGHT_MODE.md`.
- Packaged desktop apps are one Apex process: the full workbench and its model/key APIs are served inside the desktop window, with no external `:3001` dashboard or renderer call to `localhost:3001`. The Docker image still exposes bridge/core on `:3001` and the workbench on `:5173`. A local launcher reads runtime credentials from `apps/web/.env.local`; BYO keys are encrypted with AES-256-GCM and only masked previews reach the renderer.
- Generation through the bridge was verified end to end with the free `poolside/laguna-xs-2.1` model: files were edited, install/lint/build ran in the WebContainer, and the preview rendered the generated landing page.
- Apex core now exposes dyad-inspired snapshots/rollback and an expanded chef-inspired agent loop through `packages/hybrid`, `/api/hybrid`, and a Workbench **Hybrid** tab. The port includes a backend-aware prompt, view/edit/verify tools, install/docs/env/deploy helpers, prompt budgets, and repeated-error tracking — with Convex control-plane code excluded.
- The Hybrid tab also has OpenCode-inspired capability modes (`build`, `plan`, `review`), server-enforced tool permissions, reusable `@skills`, slash commands (`/plan`, `/review`, `/verify`, `/fix`, `/compact`), and structured context summaries. Generated apps receive their own `AGENTS.md` working rules. Modes are scoped to a project/session and cannot be relaxed by browser-supplied tool text.
- Terminal tooling: `pnpm eval <project-dir> [task-id]` scores generated projects against `evals/tasks.json`, and `pnpm chefshot status|generate|eval|files` drives the bridge and harness locally.
- Both surfaces now share a dark, dense, premium chrome: refined borders, layered gradients, subtle inset highlights, and tighter spacing across Apex core at `:3001` and the full workbench at `:5173`. Chef-style visual patterns are adapted into Apex branding; no Chef assets or components are copied.

## Setup

Requirements: Node 22+, pnpm 12+ on Windows 10/11, macOS 12+, or Linux.
Enable pnpm with `corepack enable` if it is not already installed.

macOS / Linux (including Pop!_OS):

```bash
cp .env.example apps/web/.env.local
# In apps/web/.env.local, replace APP_KEY_SECRET:
# openssl rand -hex 32
# Add your NVIDIA key:
# NVIDIA_API_KEY=nvapi-...

pnpm install
pnpm dev:all
```

`pnpm dev:all` starts both services automatically and reuses any that are already healthy. Use `PORT=3001 pnpm dev` if you only want the bridge/core dashboard.

Windows PowerShell:

```powershell
copy .env.example apps/web/.env.local
# Edit apps/web/.env.local: replace APP_KEY_SECRET and set NVIDIA_API_KEY
pnpm install
pnpm dev:all
```

`pnpm dev:all` starts both services automatically and reuses any that are already healthy. Use `$env:PORT=3001; pnpm dev` if you only want the bridge/core dashboard.

For low-end hardware, use the launcher instead:

```bash
pnpm start:apex
```

It scans RAM, CPU, and storage, explains whether **Apex Light** or **Apex Max**
fits the machine, then starts that edition. Light opens at
`http://127.0.0.1:4173`; Max starts the existing `:3001` and `:5173` services.

In development, open `http://localhost:3001` for the standalone Apex bridge/core UI and `http://localhost:5173` for the full Apex workbench. The installed desktop app needs neither URL: click the Apex icon and use **Apex Settings → API & Keys → Manage Apex keys** inside the same window.

If `NVIDIA_API_KEY` is set, users do not need to bring a key. If it is absent, or if they prefer OpenRouter, paste a key into the in-app **Apex API Keys** panel. Apex verifies it, pulls the model catalog, and can auto-pick the first model that replies; the user can then test and activate any other model from the full catalog. If a pasted key can list models but cannot answer chat requests, Apex falls back to the free shared key where available. Activation happens in the app's main process and applies immediately to workbench chats.

## Commands

```bash
pnpm dev         # Start the Apex bridge/core UI on port 3001
pnpm dev:all     # Start bridge/core (:3001) and full workbench (:5173) together
pnpm start:apex  # Scan this PC, recommend Light or Max, then launch it
pnpm lite        # Start only Apex Light on port 4173
pnpm lite:scan   # Print the JSON hardware scan
pnpm test:lite   # Test the hardware recommender
pnpm build       # Production Next.js build
pnpm typecheck   # Typecheck every workspace package

cd vendor/bolt && pnpm dev   # Start only the full Apex workbench (port 5173)
```

## Build artifacts

```bash
pnpm build:bridge           # Production core + standalone bridge copied into vendor/bolt
pnpm build:desktop:linux    # Linux AppImage and .deb installers (no bridge runtime)
pnpm build:desktop:mac      # macOS DMG (build on macOS for signing/notarization)
pnpm build:desktop:win      # Windows NSIS installer
pnpm build:image            # Single Docker image with bridge :3001 and workbench :5173
```

For Docker Compose, set `NVIDIA_API_KEY` and `APP_KEY_SECRET` in the environment, then run:

```bash
docker compose -f docker-compose.full.yml up --build
```

Never bake a real NVIDIA key into an image or installer. The installed desktop launcher reads runtime credentials from the gitignored `apps/web/.env.local`; Docker reads them from its runtime environment. Desktop builds verify that no `nvapi-...` value is packaged.

## Repository structure

```text
apps/lite               Lightweight browser GUI and hardware mode scanner
  public                Dependency-free Apex-branded static UI
  server.mjs            One-process node:http server reusing Apex packages

apps/web/
  app/api/credentials   Legacy NVIDIA-only key panel; report shared-key status
  app/api/models        Discover and classify NVIDIA NIM models
  app/api/providers     Save NVIDIA/OpenRouter keys, pull models, test, activate
  app/api/build         Run the adaptive generation pipeline
  app/api/hybrid        List/restore snapshots, select modes, prepare prompts, and run tools
  app/api/nvidia/v1     OpenAI-compatible bridge used by the vendored workbench
  components            UI panels
  lib                   Session, server config, credential resolution

packages/core           Shared schemas and domain types
packages/models         NVIDIA/OpenRouter clients, catalog, router, adaptive JSON, credential vault
packages/blueprints     Deterministic website/dashboard/API generators
packages/orchestrator   Prompting and build engine
packages/sandbox        Verification provider interface
packages/hybrid         Snapshots, enforced agent modes, skills/commands, and tool-loop helpers

vendor/bolt/            Editable, Apex-branded full frontend bridged to Apex
reference/              Read-only upstream repos (bolt.diy, dyad, chef)
docs/                   Architecture and roadmap
evals/                  Evaluation task format
infra/                  Optional local services
```

## Security model

- The shared NVIDIA key lives only in server-side environment configuration.
- User-submitted NVIDIA and OpenRouter keys are encrypted with AES-256-GCM using `APP_KEY_SECRET`.
- Browser receives only a masked key, provider status, and model metadata — never a raw key.
- Key verification, model pulls, tests, activation, and generation all happen in server-side API routes.
- No upstream browser-cookie key storage pattern is used.
- Generated code is not executed in this foundation release.

## Current limitation

Runtime install/build/test/Playwright verification and preview URLs still require a real sandbox adapter. The `SandboxProvider` interface is ready; the next phase connects it to an isolated execution provider. See `docs/ROADMAP.md`.
