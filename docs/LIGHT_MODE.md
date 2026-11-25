# Apex Light

Apex Light is a separate lightweight edition for low-end PCs. It keeps the Apex
look and the same model/build packages, but does **not** load Electron,
Next.js, React, WebContainers, or the Cloudflare dev stack.

Target hardware: **4 GB RAM**, HDD or SSD, Node 22+.

## Modes

| Mode | Command | What starts | Target |
| --- | --- | --- | --- |
| Light | `pnpm lite` | One `node:http` server with a static Apex-branded browser GUI on `http://127.0.0.1:4173` | 4 GB RAM, HDD or SSD |
| Max | `pnpm dev:all` | Bridge/core on `:3001` and the full Apex/bolt workbench on `:5173` | 8 GB+ RAM, SSD |

The existing app and design are unchanged. Light is an additional entry point.

## Automatic hardware scan

Run the launcher to scan the machine before choosing:

```bash
pnpm start:apex
```

The scan reads only best-effort device capability signals:

- total and free RAM
- CPU model and core count
- storage type (`ssd`, `hdd`, or `unknown`)
- platform and architecture

It never reads keys, prompts, or project files. The launcher prints the
recommendation and reasons, then asks which edition to start. In a
non-interactive terminal it uses the recommendation automatically.

Useful flags:

```bash
pnpm start:apex --scan-only   # Scan and recommend only
pnpm start:apex --light       # Force Light
pnpm start:apex --max         # Force Max
pnpm start:apex --yes         # Accept the recommendation without asking
pnpm lite:scan                # JSON scan for scripts
```

`APEX_MODE=light|max` also forces a mode.

## What Light includes

- Apex-branded bolt-style browser GUI served from `apps/lite/public`
- Build engine, model routing, deterministic blueprints, and verification
- NVIDIA or OpenRouter key entry with encrypted server-side storage
- Provider/model pull, test, and activation through the same vault as Max
- Hybrid modes, slash commands, skills, prepared prompts, and tools
- Generated-project snapshots and structured context summaries

## What Light excludes

- Electron packaging
- WebContainers
- Next.js and React hydration on the server
- The full `vendor/bolt` dependency graph
- Cloudflare Wrangler/dev worker stack
- Any MCP client or uncontrolled new dependency

## Ports and environment

- `APEX_LITE_HOST` defaults to `127.0.0.1`
- `APEX_LITE_PORT` defaults to `4173`
- Shared `NVIDIA_API_KEY` and `APP_KEY_SECRET` are read from the existing
  server-side environment, exactly like the full app
- Keys sent from the Light GUI are stored in the existing encrypted vault and
  are never returned to the browser except as masked previews

## Verification

```bash
pnpm test:lite                 # Node tests for the hardware recommender
pnpm test
pnpm typecheck
pnpm --dir vendor/bolt lint
pnpm --dir vendor/bolt typecheck
```
