---
author: claude/opus-5.5
session: new-workspace-dialog extraction, 2026-12-21
date: 2026-12-21
---

# HarnessWorkspacesPage spec cannot run under the frontend runner

Found on 2026-12-21 while extracting the new-workspace dialog out of `HarnessWorkspacesPage`
(DECAF-895) and running `npm run test:frontend -- '../ui/harness/workspaces/harness-workspaces-page/*.spec.ts'`.

## Missing

- `src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.spec.ts` is not in the
  `include` of `src/frontend/tsconfig.spec.json`, so it never runs.
- Adding it fails the build: it imports `src/ui/harness/testing/harness-ui-testing.ts`, which imports
  `axe-core` (`harness-ui-testing.ts:8`, `TS2307: Cannot find module 'axe-core'`); the package is not installed.
- It also reads `join(process.cwd(), 'src/assets/core.css')` at module load; under the runner the cwd is
  `src/frontend` and no `core.css` exists there (nor at the repo root).
- The spec was updated for the extraction (48 slots, in-place dialog test) but stays unproven. Every other spec
  that imports `harness-ui-testing` has the same problem.

## Suggested fix

Install `axe-core` as a dev dependency (or drop the axe helper from `harness-ui-testing`), point the cascade proof
at the compiled harness CSS or remove it, then add the `src/ui/harness/**` spec folders to `tsconfig.spec.json`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
