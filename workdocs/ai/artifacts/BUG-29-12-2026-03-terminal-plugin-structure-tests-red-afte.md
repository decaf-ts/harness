---
author: claude-code/neutron-1m
session: f75d1511-b487-4d39-9faf-e891555c297e
date: 2026-12-29
status: open
---

# Terminal plugin structure tests are red after an rxjs import in its UI

Found on 2026-12-29 while reviewing `task/voice-fix` (`git diff 2db1be955..HEAD`) at
`76c2f7d98`. The cause is commit `8095a1fcf` ("fix(workspaces): close the notes of the side menu
review"), already on `refactoring`, not the voice commits of the branch.

## Symptom and evidence

`npx vitest run tests/unit/structure` at `76c2f7d98`:

```
FAIL tests/unit/structure/terminal-plugin-structure.test.ts >
  terminal plugin structure > ui imports only shared, core aliases, Angular and for-angular
  Received: ui/panel/terminal-panel.service.spec.ts -> "rxjs"
            ui/panel/terminal-panel.service.ts -> "rxjs"
FAIL tests/unit/structure/terminal-plugin-structure.test.ts >
  terminal plugin structure > dependencies hold only what shared imports and the rest are optional peers
  peers lack "rxjs"
```

At the parent `2db1be955` the same test passes: the terminal UI imported no `rxjs` and
`UI_ALLOWED` (`tests/unit/structure/terminal-plugin-structure.test.ts:98`) does not accept it.
`plugins/terminal/src/ui/panel/terminal-panel.service.ts:10` now imports `catchError, of` from
`rxjs` (for the title read by id of a pinned terminal) and `plugins/terminal/package.json` does not
list `rxjs` as a peer dependency (`rxjs` is a transitive dependency of `@angular/core`).

## Suggested fix

Either avoid the direct `rxjs` import in the plugin UI, or add `rxjs` to `UI_ALLOWED` and to
`peerDependencies` (optional peer, plus `package-lock.json`), whichever the HM agrees with the
plugin boundary rule. Then run `npx vitest run tests/unit/structure`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
