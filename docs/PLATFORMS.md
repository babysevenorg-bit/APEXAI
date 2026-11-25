# Platform support

Apex by Spyro Companies is built as a local-first desktop web stack:

- **Apex bridge / core UI:** Node.js + Next.js service
- **Full Apex-branded bolt frontend:** Vite + React app in `vendor/bolt/`
- **Preview/terminal inside the full frontend:** WebContainers in a Chromium-based browser

## Current matrix

| Platform | Status | Notes |
| --- | --- | --- |
| Linux (Pop!_OS) | **Active development host** | Verified end to end in this workspace. Apex bridge on `:3001`, full frontend on `:5173`, WebContainer preview and terminal working. |
| Linux (other) | Target | Should work with Node 22+, pnpm 12+, and a Chromium-based browser. Ubuntu/Debian/Fedora are expected to follow the Pop!_OS path. |
| macOS 12+ | Target | Same commands as Linux. Apple Silicon is supported by Node 22 and pnpm; no native bindings are required by Apex core. |
| Windows 10/11 | Target | Use PowerShell commands in `README.md`. Prefer WSL2 if Docker-based sandbox adapters are added later, but local web dev works natively. |

## Local verification host

Current host: **Pop!_OS (Linux)**.

Verified here:

```bash
PORT=3001 pnpm dev          # Apex bridge/core UI
cd vendor/bolt && pnpm dev  # Full Apex-branded frontend
```

Then open:

- `http://localhost:3001` — Apex by Spyro Companies core/bridge
- `http://localhost:5173` — Full Apex-branded bolt frontend

## Browser requirement

The vendored frontend uses WebContainers for its in-browser install, terminal,
and preview. Use a current Chromium-based browser (Chrome, Edge, Brave, or
Vivaldi). Firefox/Safari can load the UI, but WebContainer preview is not
guaranteed there.

## Packaging

The packaged app now includes both services:

- `pnpm build:desktop:linux` builds a Linux AppImage and `.deb`.
- `pnpm build:desktop:mac` builds a macOS DMG.
- `pnpm build:desktop:win` builds a Windows NSIS installer.
- `pnpm build:image` builds one Docker image exposing bridge `:3001` and workbench `:5173`.

On startup, Electron launches the bundled Next.js standalone bridge on `:3001`,
waits for `/api/health`, and then opens the workbench inside the desktop window.
The packaged app does not start a separate `:5173` server; `pnpm dev:all` and the
Docker image expose the workbench on `:5173`. If no `NVIDIA_API_KEY` environment
variable is present, the app asks once for a free NVIDIA key, verifies it with
NVIDIA, and stores it encrypted with Electron `safeStorage`. Users can also open
**Settings → Apex API Keys** on the bridge dashboard to add NVIDIA or OpenRouter
keys, pull models, test one, and activate it for the workbench.

Windows and macOS artifacts still require a matching host or CI runner for
code signing and notarization. Linux artifacts are produced and smoke-tested on
this Pop!_OS host.

Verified here:

- `vendor/bolt/dist/apex-by-spyro-companies-1.0.4-linux-x86_64.AppImage`
- `vendor/bolt/dist/apex-by-spyro-companies-1.0.4-linux-amd64.deb`
- Docker image `apex-by-spyro-companies:latest`

Smoke checks confirmed that both installers auto-start the bundled bridge and
answer `/api/health`, the Docker image serves the bridge and workbench in one
container, and the workbench returns HTTP 200 with the Apex title. Local source
runs use `pnpm dev:all` to start both services together. Smoke tests use a dummy
key only; no real NVIDIA key is baked into any artifact.
