---
author: claude/claude-code
date: 2026-12-24
---

# BUG: a turn cut by a server stop still looks running, because no route tells it

- Found during: review of `be8318e1` and `a85e9821` (BUG-24-12-2026-10).
- Status: resolved; it was reproduced against a real server (fs storage in a temporary folder, mock provider).

## Symptom

A server that dies in the middle of a turn leaves a `turn/start` without `turn/end` in the log. When the session is
opened again, the page shows it running, with Stop and an open stream, although nothing runs. Stop only ends it on the
screen: the log keeps the open turn, so the next opening shows it running again. Only another message ends it.

## Reproduce

1. Send a message whose turn calls a slow tool, and kill the server with SIGKILL while the tool runs.
2. Start the server on the same data folder and open the session: it shows as running. No event arrives.
3. Press Stop. `POST /sessions/:id/turns/current/cancel` answers `cancelled: false` and the page goes idle. The log still
   ends in `tool/call`.
4. Open another session and come back: running again.

The same state appears without a crash in a fork of an interrupted answer: `SessionsApiService.forkSession` copies up to the
message when no `turn/end` follows it, so the child has an open turn that never ran there.

## Cause

- `TurnTrackingService.isTurnInProgress` (`src/backend/core/session/turnTracking.ts:290`) and
  `SessionLogService.isTurnRunning` (`src/backend/core/session/SessionLogService.ts:1140`) know the answer in memory. No
  route returns either one. `GET /sessions` and `GET /sessions/:id` return only the durable `status: "active"`.
- `isTurnRunning` alone is not enough: it counts only the turns registered with `beginTurn`, which is called only by
  `SessionsApiService` (see the bug about Stop on turns that did not come through `POST /messages`).
- The client can only read the log (`openTurnStart` in `src/ui/harness/workspaces/harness-session-transcript.ts`).

## Proposed fix

Return a `running` flag from `isTurnInProgress` in `GET /sessions/:id`. The client follows an open turn only when it is true,
and otherwise shows the turn as interrupted. The tracker must be attached on every profile that serves the web page: check
who calls `TurnTrackingService.attach`, because today `session-auto-resume` does it, and that plugin can be off.
Alternative: at start, close each open turn of the log with a `turn/end` of status `error`. It must not hide the turn from
`session-auto-resume`, which looks for exactly that tail.

## Check

Repeat the steps above: after the restart the session opens idle, with the interrupted note, and no stream is opened.

## Resolution (2026-12-24, commits `6337dab0`, `555a095e`)

`GET /sessions/:id` returns `running`, from `TurnTrackingService.isTurnInProgress`, and `pendingMessages`. The base bundle
attaches the tracker, so it does not depend on `session-auto-resume`; each attachment has its own subscription. The client
follows an open turn only when it runs and otherwise shows it as interrupted, with no stream. The log is not changed, so
`session-auto-resume` still finds the open tail. Tests: `tests/integration/server/session-activity.test.ts` (with a server
restart on the same data folder) and `src/frontend/src/app/transport/harness-agent-chat.transport.spec.ts`.
