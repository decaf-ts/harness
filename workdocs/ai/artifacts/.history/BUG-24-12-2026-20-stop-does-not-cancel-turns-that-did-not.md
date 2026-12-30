---
author: claude/claude-code
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: Stop does not cancel turns that did not come through `POST /sessions/:id/messages`

- Found during: review of `be8318e1` and `a85e9821` (BUG-24-12-2026-10).
- Status: open, reproduced against a real server for a turn started with `AgentLoopService.runTurn`; the callers below were
  read in the code.

## Symptom

The page shows a turn started by a sub-agent, a webhook or auto-resume (and a goal round, once used) as running, with Stop. After Stop the
page shows it as stopped, but the server goes on: the tools finish, the model is called again and the answer is stored.

## Reproduce

1. Start a turn with `AgentLoopService.runTurn(sessionId, "goal")`, without a signal, and with a slow tool call.
2. Open the session in the page and press Stop while the tool runs. The page goes idle.
3. `POST /sessions/:id/turns/current/cancel` answered `cancelled: false`. The log then gets `tool/result`, a new
   `assistant/message` and a `turn/end` that is not cancelled.

## Cause

`SessionsApiService.cancelTurn` (`src/backend/server/services/SessionsApiService.ts:1017`) looks the message up in its own
`turns` map or, without a message id, calls `SessionLogService.cancelRunningTurns`, which reads the controllers registered
with `beginTurn`. Only `SessionsApiService.runTurn` (line 1106) calls `beginTurn`. These callers go straight to
`AgentLoopService.runTurn`:

- `src/backend/core/goal/GoalRoundDriverService.ts:97`: a signal only when its caller gives one. Nothing in
  `src` or `plugins` calls `run` today, so this path is not reachable yet;
- `src/backend/core/subagent/SubagentService.ts:388` and `:559`: an own controller, not registered for the session;
- `plugins/workflow/src/backend/services/WorkflowSubagentService.ts:289`: the same;
- `plugins/webhook/src/backend/services/WebhookRuntimeService.ts:452`: `signal: undefined`;
- `plugins/session-auto-resume/src/services/SessionAutoResumeService.ts:665`: no signal.

A rewind and "stop activity" of a workspace use `cancelRunningTurns` too, so they miss the same turns.

The client makes it silent: `HarnessAgentChatTransport.cancel` ignores `cancelled: false` in the answer.

## Proposed fix

Register the turn in the one place all of them pass: `AgentLoopService.runTurn` creates a controller linked to
`options.signal`, calls `sessions.beginTurn` and releases it at the end; `SessionsApiService.runTurn` stops doing it.
`cancelTurn` must also find a running turn by its `inputId`, because the page names the message of the turn it stops. A goal
must be disarmed as well, or the next round starts after the stop.

## Check

An integration test for each caller: `cancelTurn` with the `inputId` of the running turn answers `cancelled: true`, the log
ends in `turn/end` with status `cancelled`, and no other model call is made.
