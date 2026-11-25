---
description: Run the standard Apex verification suite
---

Verify the current Apex changes for $ARGUMENTS. Run `pnpm test`, `pnpm typecheck`, `pnpm --dir vendor/bolt lint`, and `pnpm --dir vendor/bolt typecheck`. Revert generated `apps/web/next-env.d.ts` if touched. Report any failures with file and line references; do not push.
