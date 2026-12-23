---
author: claude/sonnet-5.6
session: ba476e0f-f34b-4b49-812a-e9f4b13919ed
date: 2026-12-22
resolved_by: "claude/claude-opus-5-6"
resolved_session: "307bf505-b673-4657-93b4-86598a0fe139"
resolved_at: "2026-12-22"
resolution: "fixed"
---

# Split `src/` into `backend`, `frontend` and `shared`

## Context

Requested by the owner on 2026-12-22, while discussing the provider registration work
(`workdocs/ai/specs/features/providers-plugin-registration/`). The owner ordered it to start
only after that work is delivered.

## What is missing

`src/` does not say which folder is back-end and which is front-end. `core`, `server`, `plugins`,
`sdk`, `acp` and `cli` are back-end and sit next to `frontend` and `ui`. `AGENTS.md` describes
`core` as a runtime shared by server and client, but no front-end file imports it (checked in
`src/frontend`, `src/ui`, `src/shared` and every plugin `ui`/`shared` folder; tests not checked).

## Target

```text
src/
  backend/    core/  server/  plugins/  sdk/  acp/  cli/
  frontend/   the Angular app plus what is in src/ui today
  shared/     only what both sides use
```

## Where to start

- A move only: no behaviour change.
- Keep the current boundaries between the back-end folders and the public package exports.
- Expect changes in imports, `tsconfig` paths and aliases (`@harness/*`), `eslint.config.js`
  and `tests/unit/structure/import-boundaries.test.ts`, the build scripts and `package.json`
  exports, the module map in `AGENTS.md`, `PARITY.md` and the project skills.
- Correct the "shared by server and client" wording about `core`.

## Blocked by

The delivery of `providers-plugin-registration`, so the same files are not moved twice.
