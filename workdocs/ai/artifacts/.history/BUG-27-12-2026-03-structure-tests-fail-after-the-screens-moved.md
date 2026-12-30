---
resolved_by: "claude-code/neutron"
resolved_session: "7837d696-9d1f-42dd-956e-5e4431075d8b"
resolved_at: "2026-12-27"
resolution: "fixed"
resolution_note: "Part 4 commit 635a0de49 and later fixed the link entry and the structure rules; reproduce command passes (plugin-structure 96, plugin-links 3)."
---

# BUG: two structure tests fail since the screens moved to their plugins

Found: 2026-12-27, on `refactoring`, after commit `7cb84095c` (src/ui move, part 4).

## Reproduce

`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts`

## Symptom

- `plugin-links`: new link `files -> chat`, from `plugins/files/src/ui/undrawn/at-file-composer/at-file-composer.component.ts`.
- `plugin-structure`: missing `AGENTS.md` (board, evals, projects, runners), missing component `README.md`
  (agents, evals, projects), selectors without `ngx-decaf-harness-` (four `at-file-*` of files, `graph-canvas` of projects).

## Note

Part 4 was still in progress when this was seen: check whether a later commit of it fixes them.
