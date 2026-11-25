---
name: Apex Builder
description: Use when changing Apex agent tools, provider routing, generated apps, or the full workbench
---

## Workflow

1. Read `AGENTS.md` and the relevant files under `packages/hybrid/`, `apps/web/`, or `vendor/bolt/`.
2. Identify whether the change is core agent behavior, provider routing, generated-app output, or workbench UX.
3. Make the smallest coherent change and add or update focused tests in `packages/hybrid/src/*.spec.ts` when behavior changes.
4. Run `pnpm test`, `pnpm typecheck`, `pnpm --dir vendor/bolt lint`, and `pnpm --dir vendor/bolt typecheck`.
5. For generated-app changes, also run `pnpm eval /tmp/opencode/apex-eval-smoke site-landing-001` if the smoke project exists, or `pnpm chefshot status`.
6. Revert generated `apps/web/next-env.d.ts` if touched.

## Boundaries

- Keep real NVIDIA keys out of files, logs, browser payloads, images, and commits.
- `reference/` is read-only. Adapt generic patterns, never Convex control-plane/auth/provisioning or WebContainers.
- Keep internal compatibility identifiers and upstream attribution intact.
- Do not push.
