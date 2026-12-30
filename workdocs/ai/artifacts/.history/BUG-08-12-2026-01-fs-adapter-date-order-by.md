# BUG: `orderBy` on a Date column fails with the fs adapter

## Symptom
`GET /sessions` returned 500: `[QueryError][500] sorting not supported for type date`.

## Cause
Records read back from the fs adapter keep `createdAt` as an ISO string. `RamStatement`
(`@decaf-ts/core` 1.0.0) resolves the design type as `date` and rejects non-`Date` values.
Likely upstream in the adapter/core hydration; not confirmed.

## Workaround applied
Sort in memory in `src/server/services/SessionsApiService.ts` (`list`) and
`src/core/session/SessionLogService.ts` (`listSessions`).

## Pending
Fix date hydration upstream, then restore `orderBy`. Add an fs-adapter restart test
that lists two or more sessions.

## Resolved
`HarnessFilesystemAdapter.revert` makes the `Date` again before the query orders, and the
server boots with that adapter (`src/backend/server/bootstrap.ts`). The in-memory sorts in
`SessionsApiService.list` and `SessionLogService.listSessions` are replaced by
`orderBy("createdAt", OrderDirection.DSC)`; no library is edited. The restart proof is
`tests/integration/server/archived-pages.test.ts` ("lists the sessions by their creation,
the newest first, after the restart").
