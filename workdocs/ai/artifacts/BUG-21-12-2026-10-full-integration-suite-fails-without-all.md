---
author: claude/opus-5.5
session: not available
date: 2026-12-21
---

# BUG: full integration suite fails without all plugin workspaces built

## Found while

Implementer run of `TICKET-21-12-2026-01` (gen-ui enabled by default), worktree
`/home/demerson/development/pdm/harness/.claude/worktrees/genui` (branch
`task/genui-2f58d598`) at head `8129157`, full `npm run test:integration` run, 2026-12-21.
Out of the ticket's scope.

## Symptom

`npm run test:integration` at the base `dcfa109` plus this ticket's code ends with
`Test Suites: 28 failed, 10 skipped, 203 passed, 231 of 241 total` and
`Tests: 57 failed, 15 skipped, 701 passed, 773 total` (1103.548 s). One failing suite was
caused by this ticket (`fs-roundtrip`, fixed in `8129157`); the remaining 27 fail because this
worktree only has six plugin workspaces built under `plugins/*/lib` (`files`, `gen-ui`, `memory`,
`modlens`, `terminal`, `workflow`). Every other plugin (`audit`, `board*`, `browser`, `cost`,
`creator`, `dummy`, `evals`, `extensions-marketplace`, `inbox`, `office`, `projects`, `providers`,
`rewind`, `runners`, `sandbox-bwrap`, `session-auto-resume`, `studio-*`, `workspaces`) has no
build output, so tests that boot or enable them fail (`PluginLoadError ... entry cannot be
resolved`, 404 routes, missing catalogue entries).

## Evidence

Failing suites (27 pre-existing/environmental):
`core/providers/provider-connection-test-success`, `core/providers/provider-credential-regression`,
`core/workflow/workflow-rest-journey`, `frontend/harness-agent-chat-transport`,
`server/creator-plugin-boot`, `server/creator-plugin-runtime-apply`, `server/creator-routes-boot`,
`server/files-plugin-inactive`, `server/live-route-coverage`, `server/memory-plugin-inactive`,
`server/memory-plugin-skill-inactive`, `server/office-plugin-allowlisted`,
`server/p9m-catalogue-live`, `server/p9v-plugin-contributions-live`,
`server/plugin-add-remove-symmetry`, `server/plugin-loading-npm-boot`,
`server/plugin-theme-status-id`, `server/providers-plugin-boot`,
`server/providers-plugin-disabled`, `server/rewind-plugin`, `server/runners-http`,
`server/runners-missing-credentials`, `server/runners-persistence`,
`server/saa-3804-background-flows`, `server/session-auto-resume-plugin`,
`server/task-routing-commands`, `server/workflow-plugin-inactive`.

## Suggested fix

Document and enforce one setup step for a fresh worktree: `npm run build:plugins` builds every
plugin workspace (`package.json:85`) before `npm run test:integration`. Then re-run the suite and
fix or file the remaining provider/frontend/workflow failures separately.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
