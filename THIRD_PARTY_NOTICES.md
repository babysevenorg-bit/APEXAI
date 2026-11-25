# Third-party notices

Apex by Spyro Companies is a hybrid product built as a new codebase. The upstream repositories below are kept read-only under `reference/` and are **not modified** by Apex.

## Upstream projects

### bolt.diy

- Repository: <https://github.com/stackblitz-labs/bolt.diy>
- Local copy: `reference/bolt.diy`
- License: MIT
- Copyright: 2024 StackBlitz, Inc. and bolt.diy contributors
- Use in Apex: design reference for workbench UX, file tree, preview, diff, and action timeline, plus the actual full frontend copied for local editing and rebranded as Apex by Spyro Companies.
- Important boundary: the MIT license covers the repository source, not the WebContainers API. WebContainers has separate commercial terms. Apex core does not include `@webcontainer/api`; runtime execution stays behind the Apex `SandboxProvider` interface. The editable local copy at `vendor/bolt/` is a separate locally-run application and uses WebContainers only inside that local dev instance.

Files/derivatives actually present in Apex:

- `apps/web/lib/bolt/project-file-patch.ts` — copied verbatim from `bolt.diy/app/lib/runtime/projectFilePatch.ts`, with added attribution header. Used by the workbench Patch tab.
- `apps/web/components/workbench/*` — workbench layout, file tree, editor surface, diff view, preview shell, and action timeline reimplemented from bolt.diy's MIT-licensed UI patterns, backed by Apex state instead of WebContainer stores.
- `apps/web/app/globals.css` — workbench styling section adapted from bolt.diy's workbench layout.
- `vendor/bolt/` — full working copy of bolt.diy (MIT), rebranded end to end as Apex by Spyro Companies and wired to the Apex bridge. Local patches and the rebrand inventory are documented in `docs/LOCAL_BOLT.md`. It is intentionally editable and is not part of the Apex Next.js bundle. Upstream MIT copyright and license notices remain intact; internal artifact/action tags and styling namespaces keep their upstream `bolt` spelling for compatibility.

The following bolt.diy areas are explicitly **not** copied: `app/lib/webcontainer/**`, WC-backed stores (`files`, `previews`, `terminal`, `workbench`), `action-runner.ts`, `useGit.ts`, preview proxy/CDN routes, and the `@webcontainer/api` script in `app/root.tsx`.

MIT notice:

> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.

### dyad

- Repository: <https://github.com/dyad-sh/dyad>
- Local copy: `reference/dyad`
- License boundary:
  - Everything outside `src/pro`: Apache License 2.0
  - Everything under `src/pro`: Functional Source License 1.1, Apache 2.0 Future License
- Use in Apex: design reference only for versioning/revert contracts, model fallback ideas, and deployment adapter taxonomy.
- Apex reimplementation: `packages/hybrid/src/snapshots.ts` (checksummed snapshot/rollback store), its use in `packages/orchestrator/src/engine.ts`, `/api/hybrid`, and the Workbench Hybrid tab. The contract was rewritten for Apex's in-memory project state; no dyad source was copied.
- **Excluded from Apex:** all of `reference/dyad/src/pro/**`, plus any non-`pro` file that imports it.

Note: `reference/dyad/package.json` says MIT, but `reference/dyad/LICENSE` and `reference/dyad/README.md` are authoritative.

### chef

- Repository: <https://github.com/convex/chef>
- Local copy: `reference/chef`
- License: Apache License 2.0
- Copyright: 2025 Convex, Inc.
- Use in Apex: design reference only for backend-aware codegen, edit/view/deploy tool loops, snapshot/export concepts, and dense dark interface chrome.
- Apex reimplementation: `packages/hybrid/src/tool-loop.ts` (generic view/edit/verify/install/docs/env/deploy tool descriptions, parser, and runner), `packages/hybrid/src/hybrid-controller.ts`, `packages/hybrid/src/apex-agent.ts` (backend-aware prompt, prompt budget, tool-error tracking, message compaction), `/api/hybrid`, the Workbench Hybrid tab, `evals/run.mjs`, `scripts/chefshot.mjs`, `apps/web/app/globals.css`, `vendor/bolt/app/root.tsx`, and `vendor/bolt/app/styles/index.scss` (Apex-branded dense dark chrome). Each was rewritten locally without Convex, auth, provisioning, or product prompts; no chef source, assets, or components were copied.
- **Excluded from Apex:** Convex control-plane auth, provisioning, API key storage, usage/quota code, deploy proxy, browser automation, product-specific Convex prompts, and generated Convex template.

Note: `reference/chef/package.json` says MIT, but `reference/chef/LICENSE` is authoritative.

### OpenCode

- Documentation: <https://opencode.ai/docs/>
- Use in Apex: design reference only for generic runtime patterns — explicit agent modes, ordered permission rules (`allow`/`ask`/`deny`, last match wins), on-demand skills, slash command templates, structured context summaries, and persistent project instructions.
- Apex reimplementation: `packages/hybrid/src/agent-capabilities.ts`, `agent-skills.ts`, `agent-commands.ts`, the capability checks in `tool-loop.ts` and `hybrid-controller.ts`, the mode/command/skill UI in `HybridPane.tsx`, `summarizeContext()` in `apex-agent.ts`, and the generated `AGENTS.md` file from `packages/blueprints`. These are new Apex-written modules with Apex branding.
- **Excluded from Apex:** OpenCode source code, configuration files, agents/commands/skills from the OpenCode product, branding, provider/model internals, MCP client code, and any OpenCode runtime dependency.
- No OpenCode repository is vendored or modified. Only the documented patterns were adapted.

## Apex code policy

Apex keeps its own core architecture:

- `packages/core` — typed app spec and domain models
- `packages/models` — NVIDIA discovery, routing, adaptive JSON, encrypted credentials
- `packages/blueprints` — deterministic project generation
- `packages/orchestrator` — build pipeline
- `packages/sandbox` — execution/verification boundary
- `packages/hybrid` — locally rewritten snapshot and tool-loop helpers

Allowed:

- Reimplement or copy with attribution from MIT-licensed `bolt.diy` source.
- Reimplement Apache-2.0 ideas from `dyad` outside `src/pro`, with attribution.
- Reimplement Apache-2.0 ideas from `chef`, with attribution.
- Reimplement generic, product-neutral patterns documented by OpenCode, with attribution and without copying source, config, or branding.

Not allowed in free Apex:

- `dyad/src/pro/**` (FSL restricts competing use).
- Convex internal control-plane/auth/provisioning subsystems.
- Browser-readable API-key storage patterns from upstream projects.
- WebContainers as an undisclosed dependency.

If any upstream source file is copied into Apex, add a header noting its origin, license, and any modifications, and update this file.
