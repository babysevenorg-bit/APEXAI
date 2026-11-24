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

Electron-builder configuration remains available in `vendor/bolt/` for future
Windows/macOS/Linux installers. This phase focuses on the local development
experience; installer signing/notarization and per-OS QA are not yet complete.
