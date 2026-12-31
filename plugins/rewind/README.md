# @decaf-ts/harness-rewind

Rewind a harness conversation by retracting a user message and forking the
completed work that came before it.

## Summary

When this v2 plugin is enabled it exposes a single route,
`POST /sessions/:id/rewind`. The request names the `user/message` to retract;
the backend forks the source session's inclusive *completed-turn* prefix into a
new child session, archives the source, and records a `session/rewind` event on
it. The source stays readable, so the retracted conversation is never lost, and
the child becomes the conversation to continue.

The plugin is self-sufficient: when it is not enabled, the route does not exist
(requests answer `404`), no rewind service is registered, and no session is
touched. Enabling and disabling it are reversible effects; the child session and
the recorded source event remain durable for the next enable.

## Use this package

Build the workspace and boot the harness with the package allowlisted. The
default `source` loading mode reads the built package from `plugins/rewind` in
place; `npm run mmpm` boots every built plugin:

```bash
# from harness/
npm run build
npm run build:plugins

# boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-rewind node bin/harness.cjs web

# or boot every built plugin
npm run mmpm
```

The plugin declares the `services`, `controllers`, and `events` capabilities.
It registers the `harness-rewind` service and mounts its route through
`ctx.registerRoute`, so the route is present only while the plugin is enabled.

## HTTP contract

```http
POST /sessions/:id/rewind
Content-Type: application/json

{ "retractedUserMessageId": "msg-1" }
```

```json
200 OK
{ "newSessionId": "rewind-…", "sourceArchived": true }
```

| Field | Meaning |
|:--|:--|
| `:id` | Source session to rewind. |
| `retractedUserMessageId` | `id` of the durable `user/message` event to retract. Required, non-empty. |
| `newSessionId` | The forked child session. Continuing the conversation happens there. |
| `sourceArchived` | `true` when the source was marked archived in the session log or the workspace registry. |

The response exposes only `{ newSessionId, sourceArchived }`. The internal
result also carries `reused`, `boundarySeq`, and `inheritedEventCount`; those
are recorded on the source `session/rewind` event, not returned over HTTP.

## Rewind semantics

- **Inclusive completed-turn boundary.** The retracted message must either sit
  in a turn that starts *after* a completed turn, or between turns after a
  completed turn. For a message in a turn, the fork copies the source prefix
  through the last `turn/end` before the retracted message's `turn/start`, and
  extends the cut over standalone events up to the next `user/message` or the
  turn start. A message between turns (for example a room message sent between
  two answers) copies through the last completed `turn/end` before it, extended
  over the standalone events that follow it. A message in the first turn, in a
  turn without a completed turn before it, or before every turn has no boundary
  and the request fails with `409`.
- **Child lineage.** The child is created with `parentSessionId` set to the
  source, `origin: "rewind"`, and `inheritedEventCount` equal to the number of
  copied prefix events. Its `session/end-seed` event sits at `seq =
  inheritedEventCount`, marking where live writes begin.
- **Child stays in the workspace.** When the source belongs to a workspace and
  the host exposes `harness-workspace-registry`, the child is attached to it, so
  "archive all" and the workspace activity include it. A failure to attach is
  logged and does not fail the rewind; repeating the rewind attaches it.
- **Source is preserved and archived.** The source log is never modified by the
  fork; it stays readable. It is then marked `archived` and, when the host
  exposes `harness-workspace-registry`, archived there too. A
  `session/rewind` event records the child, the retracted message, the boundary,
  and the archive outcome.
- **Running turns are cancelled.** By default a rewind aborts turns still
  running on the source so their work never continues in the archived session.
  Aborting twice is a no-op.
- **Idempotent.** The child id is derived from the source id and the retracted
  message id, so retrying the same rewind reuses the existing child and replays
  the recorded result instead of forking again. A different rewind already
  running on the same session fails with `409`; the same one joins the in-flight
  request.
- **Not rewindable.** `subagent` and `side` sessions cannot be rewound
  (`400`).

## Errors

All failures are decaf `BaseError` subclasses and are returned as
`{ statusCode, message, error }`.

| Status | Error | Cause |
|:--|:--|:--|
| `400` | `RewindValidationError` | Missing session id, missing/empty `retractedUserMessageId`, oversized body, or a subagent/side source. |
| `404` | `RewindNotFoundError` | Unknown source session. |
| `409` | `RewindForkUnavailableError` | No completed-turn boundary before the retracted message. |
| `409` | `RewindInFlightError` | A different rewind is already running on the session. |

## Related

- Core primitive: `harness/src/backend/core/session/fork.ts` (`findRewindBoundary`,
  `forkSession`, `forkBeforeMessage`) and `harness/src/shared/session/models.ts`
  (`session/end-seed`, `session/rewind`).
- Plugin parity/upstream mapping: `harness/PARITY.md` §2 session-event
  vocabulary.
