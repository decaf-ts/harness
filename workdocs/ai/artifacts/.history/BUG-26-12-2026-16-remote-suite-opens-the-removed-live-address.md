---
resolved_by: "claude-code/orchestrated"
resolved_at: "2026-12-27"
resolution: "fixed"
resolution_note: "The suite uses the updates entry (/api/updates); no /api/live in tests."
---

# BUG: the remote integration suite opens an address that no longer exists

- Found: 2026-12-26, during remote control S5 part A.
- State: open.

## What happens

`tests/integration/server/remote.test.ts` fails in two cases, C07 and C16, with `Unexpected server response: 404`.
221 cases ran in the regression set; only these two fail.

## Cause

Commit `0e782e1d` moved the WebSocket way in to the updates entry. The suite still opens `/api/live` in three places
(lines 1203, 1205 and 1754 at `fa33b9c1`).

## Expected fix

The two cases use the updates entry (`/api/updates`) or drop the old socket, keeping what they prove: a device put out
loses its open socket. Owner: the slice that changes the suite or the connections step that removed the old address.

## Check

`npx vitest run tests/integration/server/remote.test.ts`
