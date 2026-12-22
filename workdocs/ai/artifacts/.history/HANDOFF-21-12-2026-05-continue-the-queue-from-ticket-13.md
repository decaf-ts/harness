---
generated_at: 2026-12-21T19:40:00Z
author: claude-code/sonnet-5.5
session: 14bbc4d1-6f56-42f4-b8a5-2cc6f6cae830
goal: "continue the work queue from TICKET-13 on master"
resolved_by: "claude/opus-5.6"
resolved_at: "2026-12-22"
resolution: "obsolete"
resolution_note: "queue done or tracked by its own artifacts"
---

# Handoff — 2026-12-21 (05)

## Goal of next session

Continue the queue on `master` in orchestrator mode (`/dmc-orchestrator`, delegate `claudep`).

## State of play

- Delivered and merged: open-with plugin, BUG-21-12-2026-12, right-panel terminal. Specs and tasks
  are in their `.history/` folders.
- TICKET-21-12-2026-13 is planned, not implemented: task folder
  `workdocs/ai/tasks/TICKET-21-12-2026-13-forked-and-rewound-child-sessions-are-not-listed-under-the-workspace/`
  holds REPORT.md (score 6) and evidence. Start at the implementer; verify the two prompt files exist
  (git-ignored, on this machine only), otherwise rerun the planner. The ticket's "Owner requirements"
  section is binding.
- Four parity specs, written and NOT approved, not implemented:
  `workdocs/ai/specs/features/{workspace-files-tab-parity,commands-parity,hooks-parity,skills-parity}/`.
  Each plan lists its open decisions with the recommended option applied. The files-tab spec assumes
  open-with, now delivered.
- `package-lock.json` got only the two xterm entries, added by hand. `npm install` does not resolve
  the tree (Ionic peer conflict, BUG-23) and a normal install overwrites the hand-built
  `@decaf-ts/for-nest`.
- `angular-lib/` (git-ignored) was synced from for-angular branch `DECAF-26_control-size-tokens`,
  not the branch `bin/lib-sync.sh` expects.
- The API already running on port 3480 answered 500 on `POST /terminal/pty/sessions`
  (`Cannot find package '@decaf-ts/integrations'`); not rechecked after a restart.
- Full suite has failures the base already had (BUG-19). It was not rerun after BUG-12 and the terminal.
- `plugins/open-with` needs `npm run build:plugins` before boot.

## Queue

1. TICKET-13: fork nested under its parent with one icon and the view switches to it; rewind stays
   in the same window.
2. BUG-13: an inactive plugin still reports a bundle in its status.
3. BUG-14: the inactive session-auto-resume plugin still registers its service.
4. BUG-16: saving settings unmounts and recreates the form.
5. BUG-20: "Fallback triggers" checkboxes look clipped in providers.
6. BUG-19: frontend specs already failing.
7. BUG-24: closing a terminal tab while it starts leaves a shell running.
8. TICKET-15, -16, -18: library gaps (tooltip role, button `ariaDisabled`, Tailwind grays).
9. BUG-23: waits for the owner to publish `for-nest` and `for-angular`.
10. The four parity specs, after the owner approves them.

## Open decisions

- Approve the four specs.
- Publish `for-nest` and `for-angular`.
- Hide the `mock` provider unless configured.
- Ignore images under `workdocs/ai/`.
- Remove the reference application material under `workdocs/ai/analisys/`.
- `workdocs/ai/tasks/BUG-21-12-2026-17-*` is still open.
- Untracked screenshots and logs under `workdocs/ai/`: never commit or delete without the owner's
  order (public repository).

## Skills to use

- `harness-ui-components` — UI items: every component lives in `src/ui/harness` (`@harness/ui`).
- `dmc-orchestrator` — how the queue is run.
- `runner` — claudep launch reference.
- `decaf-angular-consumer` and `decaf-angular-styling` — UI items.
- `harness-plugin` — the two plugin bugs.

## Artifacts

- `workdocs/ai/artifacts/`, `workdocs/ai/tasks/`, `workdocs/ai/specs/features/`
