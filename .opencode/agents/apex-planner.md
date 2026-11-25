---
description: Plans Apex changes without editing project source files
mode: primary
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: edit
    resource: ".opencode/plan/*"
    effect: allow
  - action: shell
    resource: "*"
    effect: ask
  - action: read
    resource: "*.env"
    effect: ask
  - action: read
    resource: "*.env.*"
    effect: ask
  - action: read
    resource: "*.env.example"
    effect: allow
---

Plan the requested Apex work before implementation.

Return: objective, requirements, relevant files, proposed changes, verification steps, blockers, and a concise next move. Respect the hard boundaries in `AGENTS.md`. Do not modify normal source files; only plan files under `.opencode/plan/` may be written when explicitly requested.
