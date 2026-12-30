---
author: claude/opus-5.6
session: 495706334736
date: 2026-12-21
---

# BUG: the terminal approval timeout suite sometimes hangs until its 45 s limit

Found on 2026-12-21 in runs of the terminal server suites.

`tests/integration/server/terminal-approval-timeout.test.ts` normally passes in under a second. In 2 of about
10 runs its only step ended with:

```
thrown: "Exceeded timeout of 45000 ms for a test.
```

The whole run then took about 49 s instead of 8 s. Seen once in the checkout, while other tasks were running,
and once in a clean copy of `57c14eb` during the ng-packagr spike. Both times it ran together with the other
terminal server suites; the runs of the file alone passed (2 of 2). In the first case only the 49 s was kept,
not the message, so the same cause is likely, not proven.

## Where to start

The step expects an unanswered approval to be denied after `TERMINAL__APPROVAL__TIMEOUT_MS=80`. Find out whether
the 80 ms timer does not fire, the override is read too late when suites share a worker, or the request waits for
something else. Reproduce by repeating the `Run server` command of
`workdocs/ai/specs/.history/terminal-plugin-owned-ui/checks.md`.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it;
in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**

## Progress (2026-12-22)

Done: `TerminalInteractionService` rejects the waiter when an interaction cannot be settled (timer, abort or
the append of the settlement event). Test: `tests/unit/plugins/terminal/terminal-interaction-service.test.ts`.

Still open: the group passed 19 of 20 runs. The failed run was not this code: the terminal plugin did not
activate (`BUG-22-12-2026-41`) and the core approval broker waited for the whole test limit. Close after that
bug is fixed and the runs all pass.

Resolved (2026-12-22): the remaining failure was the module cache prune (`BUG-22-12-2026-41`). After its fix the group passed 20 of 20 runs in two parallel parts with a cold shared module cache; the old loader also passed 20 of 20, so the runs only support it and the proof is `tests/unit/plugins/module-snapshot-prune.test.ts`.
