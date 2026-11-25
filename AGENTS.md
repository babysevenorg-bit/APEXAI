# Apex project instructions

Apex by Spyro Companies is a local, NVIDIA-powered hybrid AI app builder. The full workbench lives in `vendor/bolt/` and is editable; `reference/bolt.diy`, `reference/dyad`, and `reference/chef/` are read-only design references.

## Build and verify

- `pnpm test` — root hybrid-agent regressions.
- `pnpm typecheck` — root TypeScript.
- `pnpm --dir vendor/bolt lint` — workbench lint.
- `pnpm --dir vendor/bolt typecheck` — workbench TypeScript.
- `pnpm dev:all` — bridge/core on `:3001` and full workbench on `:5173`.
- Revert generated `apps/web/next-env.d.ts` if a command touches it.

## Hard boundaries

- Never print, commit, bake into an image, or expose a real `nvapi-...` key.
- `apps/web/.env.local` is local-only and gitignored. Rotate any real key before distribution.
- Do not run image/desktop packaging while a real key is present unless its exclusion is verified.
- Do not push. Keep `reference/` repositories untouched.
- Preserve upstream MIT/Apache attribution and internal compatibility identifiers (`boltArtifact`, `boltAction`, IndexedDB names, etc.).

## Code style

- Keep user-visible copy Apex-branded. The bridge adapter may remain internally `OpenAILike`.
- Shared NVIDIA credentials stay server-side. BYO keys are encrypted with AES-256-GCM and only masked previews reach the browser.
- Prefer adapting generic patterns from references; never copy Convex control-plane/auth/provisioning or WebContainers into Apex core.
- After changing generated-app behavior, run `pnpm eval <project-dir> [task-id]` or `pnpm chefshot status|generate|files` when relevant.
