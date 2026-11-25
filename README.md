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

See `THIRD_PARTY_NOTICES.md` for exact boundaries.

## What works now

- Apex runs free by default using a server-side `NVIDIA_API_KEY`.
- Users can optionally add their own NVIDIA key to override the shared key.
- Keys are verified against `/v1/models` and remain server-side.
- User keys are encrypted at rest with AES-256-GCM.
- A browser session is linked with an HTTP-only cookie.
- Available models are discovered dynamically from NVIDIA's catalog.
- Models are filtered by capability and routed to roles: classifier, planner, coder, repair, summarizer, vision.
- A prompt becomes a typed `AppSpec` via schema-constrained JSON generation with repair retries.
- The spec is rendered by deterministic blueprints: website, dashboard, or Python API.
- A verification stage checks generated files and records a build trace.
- An Apex-branded workbench inside the Apex UI: file tree, editable code view, static preview, diff review, exact-match patching, and action timeline.
- The **full Apex-branded frontend** runs locally at `http://localhost:5173` from `vendor/bolt/`, using Apex as an OpenAI-compatible NVIDIA bridge. See `docs/LOCAL_BOLT.md`.
- Packaged desktop apps and the Docker image include a standalone Apex bridge that auto-starts on `:3001`. Desktop installs ask once for a free NVIDIA key and store it encrypted with Electron `safeStorage`.
- Generation through the bridge was verified end to end with the free `poolside/laguna-xs-2.1` model: files were edited, install/lint/build ran in the WebContainer, and the preview rendered the generated landing page.
- Apex core now exposes dyad-inspired snapshots/rollback and a chef-inspired view/edit/verify tool loop through `packages/hybrid`, `/api/hybrid`, and a Workbench **Hybrid** tab.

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
PORT=3001 pnpm dev
```

Windows PowerShell:

```powershell
copy .env.example apps/web/.env.local
# Edit apps/web/.env.local: replace APP_KEY_SECRET and set NVIDIA_API_KEY
pnpm install
$env:PORT=3001; pnpm dev
```

Open `http://localhost:3001` for the Apex bridge/core UI, and
`http://localhost:5173` for the full Apex workbench.

If `NVIDIA_API_KEY` is set, users do not need to bring a key. If it is absent, the UI asks for one.

## Commands

```bash
pnpm dev         # Start the builder UI
pnpm build       # Production Next.js build
pnpm typecheck   # Typecheck every workspace package

cd vendor/bolt && pnpm dev   # Start the full Apex workbench (port 5173)
```

## Build artifacts

```bash
pnpm build:bridge           # Production core + standalone bridge copied into vendor/bolt
pnpm build:desktop:linux    # Linux AppImage and .deb installers
pnpm build:desktop:mac      # macOS DMG (build on macOS for signing/notarization)
pnpm build:desktop:win      # Windows NSIS installer
pnpm build:image            # Single Docker image with bridge :3001 and workbench :5173
```

For Docker Compose, set `NVIDIA_API_KEY` and `APP_KEY_SECRET` in the environment, then run:

```bash
docker compose -f docker-compose.full.yml up --build
```

Never bake a real NVIDIA key into an image or installer. The desktop app collects it on first run; Docker reads it from the runtime environment.

## Repository structure

```text
apps/web/
  app/api/credentials   Save, inspect, remove user key; report shared-key status
  app/api/models        Discover and classify NVIDIA NIM models
  app/api/build         Run the adaptive generation pipeline
  app/api/hybrid        List/restore snapshots and run view/edit/verify tools
  app/api/nvidia/v1     OpenAI-compatible NVIDIA bridge used by the vendored workbench
  components            UI panels
  lib                   Session, server config, credential resolution

packages/core           Shared schemas and domain types
packages/models         NVIDIA client, catalog, router, adaptive JSON, credential vault
packages/blueprints     Deterministic website/dashboard/API generators
packages/orchestrator   Prompting and build engine
packages/sandbox        Verification provider interface
packages/hybrid         Dyad-inspired snapshots and chef-inspired tool-loop helpers

vendor/bolt/            Editable, Apex-branded full frontend bridged to Apex
reference/              Read-only upstream repos (bolt.diy, dyad, chef)
docs/                   Architecture and roadmap
evals/                  Evaluation task format
infra/                  Optional local services
```

## Security model

- The shared NVIDIA key lives only in server-side environment configuration.
- User-submitted keys are encrypted with AES-256-GCM using `APP_KEY_SECRET`.
- Browser receives only a masked key and status.
- Model requests happen only in server-side API routes.
- No upstream browser-cookie key storage pattern is used.
- Generated code is not executed in this foundation release.

## Current limitation

Runtime install/build/test/Playwright verification and preview URLs still require a real sandbox adapter. The `SandboxProvider` interface is ready; the next phase connects it to an isolated execution provider. See `docs/ROADMAP.md`.
