---
generated_at: 2026-12-21T16:12:00Z
author: claude/sonnet-5.5
session: 14bbc4d1-6f56-42f4-b8a5-2cc6f6cae830
goal: "continue the work queue on master after the refactoring merge"
---

# Handoff — 2026-12-21

## Goal of next session

Continue the queue below on `master`, in orchestrator mode (`/dmc-orchestrator`, owner chose
`claudep`).

## State of play

- `refactoring` is merged into `master` (`ce6cea4`); resolved bugs archived (`b6ce7eb`).
- `tsc -p tsconfig.json`, `npm run build:plugins` and `npm run build` pass on this machine only:
  `@decaf-ts/for-nest` was built from its `origin/master` (`2e16085`, still versioned 1.2.0) and
  copied over `node_modules/@decaf-ts/for-nest`. `npm ci` or `npm install` overwrites it.
- BUG-21-12-2026-23 stays open: CI and Docker need a published `for-nest`, and a `for-angular`
  peer range that accepts Ionic 9 (owner decision: Ionic stays on 9).
- `npm run start` serves the API on 3480 and the web app on 4211 (4210 was busy). Only the login
  screen was checked (one 404 in the console, not investigated). No test suite was run after the merge.
- Frontend `tsc -p tsconfig.app.json` fails (TICKET-17-12-2026-12).
- Terminal approvals now require a human credential (from `refactoring`); the workspaces approval
  path was not exercised.

## Queue

1. "Open with" plugin: `workdocs/ai/specs/features/open-with-plugin/` (TICKET-21-12-2026-14).
2. Terminal: component in for-angular (`TICKET-21-12-2026-04` in that repository), then the right panel.
3. Sessions: TICKET-21-12-2026-13 and BUG-21-12-2026-12.
4. Plugins: BUG-21-12-2026-13 and BUG-21-12-2026-14.
5. Settings and providers: BUG-21-12-2026-16 and -20 (-22 archived as fixed).
6. BUG-21-12-2026-19: frontend specs already failing.
7. Library gaps: TICKET-21-12-2026-15, -16 and -18.
8. BUG-21-12-2026-23: waits for the owner's publish.

## Open decisions (owner)

- Publish `for-nest` and `for-angular`.
- Hide the `mock` provider unless configured.
- Ignore images under `workdocs/ai/`.
- Remove the reference application material under `workdocs/ai/analisys/`.
- Rebuild the right panel launcher with harness and library components.
- `.claude/worktrees/f49ca29c` still exists with untracked evidence: ask before removing it.
- `workdocs/ai/tasks/BUG-21-12-2026-17-workspace-sidebar-and-chat-footer-adjust` is still open.
- Untracked screenshots and dumps under `workdocs/ai/specs/**/.history/`: never commit or delete
  without the owner's order (public repository).

## Skills to use

- `dmc-orchestrator` — how the queue is run.
- `decaf-angular-consumer` and `decaf-angular-styling` — any UI item.
- `harness-plugin` — open-with and the two plugin bugs.
- `decaf-angular-testing` — BUG-19.

## Artifacts

- `workdocs/ai/artifacts/`
- `workdocs/ai/specs/features/open-with-plugin/`
- Branch `master`
