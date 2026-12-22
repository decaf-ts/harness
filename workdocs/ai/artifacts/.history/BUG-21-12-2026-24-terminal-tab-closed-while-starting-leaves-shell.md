# BUG: closing a terminal tab while it is starting leaves a shell running

Found by the reviewer of the right-panel terminal delivery (2026-12-21).

`workspace-terminal.component.ts` (`ngOnDestroy` closes only `state().sessionId`): an `open` request
still in flight when the tab closes resolves later, is ignored by the sequence guard, and the PTY
session is never closed. Spec C14 pins the current behaviour and must change with the fix.

Fix: when a late open frame arrives after destroy, send a best-effort `close` for its session id.
