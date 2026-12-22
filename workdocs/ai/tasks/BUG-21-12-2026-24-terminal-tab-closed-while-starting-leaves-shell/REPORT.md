# BUG-21-12-2026-24-terminal-tab-closed-while-starting-leaves-shell: report

**Base commit:** 9fd7e60

The branch is shared with parallel deliveries. This task is only `8c28836` (test), `cb7e272` (fix) and
the commit that adds this folder; review them with `git show <sha>`, not with a range.

## Playbook: small-fix

Route: bug, the open `BUG-21-12-2026-24`. Three files, one mechanism, no contract change. The bug names
`workspace-terminal.component.ts`; the component is now `plugins/terminal/src/ui/components/terminal/terminal.component.ts`.

## Decision

Narrowest layer: the stale check right after `open` in `TerminalComponent.openSession`. It is the only place
that sees the id of a late session, and every stale `open` passes there: destroyed, or replaced by a newer
open. It calls the existing `closeOnce`, which closes an id once, ignores a failed close and uses the
transport resolved when the terminal opened (input, app-wide or default).

New terminal while opening cannot happen from the screen: `handleNewTerminal` returns while loading, and the
live run shows the button is not rendered. The same guard covers it, and its test starts the second open
directly through the private `openSession`.

- DECISION FLAGGED FOR REVIEW: `C14` now expects one close where it expected none vs leaving it — it pinned
  the defect, as the bug says.

## Regression test

`required`: the bug leaves processes on the server and nothing on the screen shows it. Test commit `8c28836`.

## Files to change

- plugins/terminal/src/ui/components/terminal/terminal.component.ts
- plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts
- plugins/terminal/src/ui/components/terminal/README.md

## Resolution

A late `open` response now closes its session as soon as it arrives. A failed `open` goes to `catch`, which
closes nothing. Same files as planned.

Before (`8c28836`), after (`cb7e272`), `npm run test:frontend -- '../../../plugins/terminal/src/ui/**/*.spec.ts'`:

```
before:  Tests  4 failed | 30 passed (34)
after:   Tests  34 passed (34)
```

The 4 failures are `C14` (transport input), the app-wide transport, the default client and the replaced open.
"closes nothing when an open fails after destroy" passes on both: it guards the fix, it does not reproduce
the bug.

Live, real API and shell, the open response held until the tab is closed (`evidence/live.cjs`):

```
before  before: sessions [] shells []
before    request /terminal/pty/sessions?owner=default
before  status while open is in flight: Starting terminal… | New terminal button present: 0
before  opening: sessions [ 'pty-1-d294785b:running' ] shells [ 'bash 3331606' ]
before  tab closed, open response released
before  after: sessions [ 'pty-1-d294785b:running' ] shells [ 'bash 3331606' ]

after   before: sessions [] shells []
after     request /terminal/pty/sessions?owner=default
after   status while open is in flight: Starting terminal… | New terminal button present: 0
after   opening: sessions [ 'pty-1-ffc99158:running' ] shells [ 'bash 3344289' ]
after   tab closed, open response released
after     request /terminal/pty/sessions/pty-1-ffc99158/close?owner=default
after   after: sessions [] shells []
```

The live run was repeated after the fix with the same result, and the normal terminal still answers
`echo plugin-ui-ok`: its 4 screenshots (wide and 390 px, light and dark) are pixel-identical to those of the
archived `terminal-plugin-owned-ui` spec, so none is added here.

Gates: three frontend typechecks exit 0; `npx eslint plugins/terminal` clean; the terminal structure test 9
passed; `terminal-panel*.spec.ts` 4 passed.

Found on the way, not fixed: `BUG-22-12-2026-07`, reloading the page leaves the shell running.
`PARITY.md` is unchanged: its "close on destroy" stays true.

Documented symbols: `TerminalComponent` (module comment), `ngOnDestroy`.

## Tokens

- planner and implementer: not available
