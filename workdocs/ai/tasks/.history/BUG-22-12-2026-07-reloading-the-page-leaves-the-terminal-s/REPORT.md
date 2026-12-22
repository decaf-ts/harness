# BUG-22-12-2026-07-reloading-the-page-leaves-the-terminal-s: report

**Base commit:** e50cbec

The branch is shared with parallel deliveries. This task is only `815204f` (test), `7164d73` (fix) and
the commit that adds this folder; review them with `git show <sha>`, not with a range.

## Playbook: small-fix

Route: bug, the open `BUG-22-12-2026-07`. Four files, one mechanism; `TerminalPtyTransport` keeps its shape.

## Decision

Owner: end the terminal when the page goes, open a new one after the reload; no reattach, no id kept in the
browser. Narrowest layer: `TerminalComponent`, which owns the session, listens to `pagehide` and reuses
`closeOnce`, so a later destroy does not close twice and any transport is served. Only the default client
knows it uses `fetch`, so `keepalive` is set there, for `close` only.

- DECISION FLAGGED FOR REVIEW: a page restored from the back/forward cache opens a new session vs showing the
  exited or disconnected state — it is the smaller change (`handleNewTerminal` already does it) and matches the
  owner's choice for a reload.
- DECISION FLAGGED FOR REVIEW: `PARITY.md` still says "close on destroy" and does not mention the page leave vs
  updating it — the task allows only `plugins/terminal` and four files.

## Regression test

`required`: nothing on the screen shows the shells left on the server. Test commit `815204f`.

## Files to change

- plugins/terminal/src/ui/components/terminal/terminal.component.ts
- plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts
- plugins/terminal/src/ui/components/terminal/README.md
- plugins/terminal/src/ui/transport/terminal-pty.client.ts

## Resolution

`pagehide` closes the known session once. `HostListener` removes the listener on destroy. `close` keeps the
owner and the bearer token and adds `keepalive: true`. Same files as planned.

`npm run test:frontend -- '../../../plugins/terminal/src/ui/**/*.spec.ts'`:

```
before (815204f):  Tests  3 failed | 35 passed (38)
after  (7164d73):  Tests  38 passed (38)
```

"closes nothing when the page is left while the session is opening" passes on both: it guards the fix.

Live, real API, shell and Chrome (`evidence/live.cjs`): 3 reloads, another address, back, then the browser tab
closed. Before the fix 5 sessions and 5 shells were left (`evidence/before-live.txt`). After:

```
start                              sessions [] shells []
  request /terminal/pty/sessions?owner=default | Authorization true
terminal open                      sessions ["pty-7-5badcfc3:running"] shells ["bash 3477135"]
reload 1, before reopening         sessions [] shells []
  request /terminal/pty/sessions?owner=default | Authorization true
reload 1, terminal open            sessions ["pty-8-8d875c64:running"] shells ["bash 3479074"]
reload 2, before reopening         sessions [] shells []
  request /terminal/pty/sessions?owner=default | Authorization true
reload 2, terminal open            sessions ["pty-9-85a1f0a7:running"] shells ["bash 3480861"]
reload 3, before reopening         sessions [] shells []
  request /terminal/pty/sessions?owner=default | Authorization true
reload 3, terminal open            sessions ["pty-10-757442ee:running"] shells ["bash 3482666"]
after reload the terminal shows [ 'bash-5.2$ echo plugin-ui-ok', 'bash-5.2$ plugin-ui-ok' ]
left for another address           sessions [] shells []
  request /terminal/pty/sessions?owner=default | Authorization true
back, terminal open                sessions ["pty-11-5f884c88:running"] shells ["bash 3486016"]
after back the terminal shows [ 'bash-5.2$ echo plugin-ui-ok', 'bash-5.2$ plugin-ui-ok' ]
browser tab closed                 sessions [] shells []
```

The server took more than 1.5 s to end a shell in a first run, so the script waits 5 s before it reads. The
`close` request does not appear in the listing because the browser tool does not report requests of a page that
is gone; the server's session list is the proof. The back step opened a new session, but whether Chrome used the
back/forward cache there was not checked: that case is proven by the test only.

Not covered, by the task's decision:

- **Page left while `open` is pending.** The page does not know the id, so nothing closes the session. Run live:
  it was still running about 45 s later (`evidence/after-live-pending-open.txt`). A page that returns from the
  cache with the `open` still pending uses that session normally.
- **Killed browser, crash, lost network.** Nothing is sent.

Both need the server. Recommendation in `TICKET-22-12-2026-03`.

Gates: three frontend typechecks exit 0; `npx eslint plugins/terminal` clean; the terminal structure test 9
passed; `terminal-panel*.spec.ts` 4 passed. One run of the plugin specs failed to build on a neighbour's
half-done `modal-resize` import and passed when repeated.

Documented symbols: `TerminalComponent` (module comment), `handlePageHide`, `handlePageShow`,
`TerminalPtyClient.close`.

## Tokens

- planner and implementer: not available
