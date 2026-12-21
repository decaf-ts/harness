# After — T03 live cancel scenario (real model, worktree server)

Date: 2026-12-21. Boot: built worktree server (`node bin/server.cjs` after
`npm run build`) on a free loopback port, `PERSISTENCE__ADAPTER=ram`, isolated
`HARNESS__HOME` under a scratch directory outside the repo, env from a scratch
copy of `.env.template` plus the real `custom` provider env loaded into the API
process only. Secret values were never printed; key values were compared
in-process only.

## Result — PASS

- `POST /sessions` created a session; `POST /sessions/:id/messages` returned
  `201` with a long essay prompt.
- Polling `GET /sessions/:id/events` observed `step/start` while the real-model
  turn was running.
- `POST /sessions/:id/turns/current/cancel` with `{"reason":"live stop"}`
  returned `201` `{ "sessionId": "<session>", "cancelled": true }`.
- Durable event sequence after cancel:

```
turn/start, step/start, session/checkpoint, user/message, system/message,
context/latest-reminder, request/header, step/end, turn/end
```

- `step/end`: `cancelled: true`, `error: "[ConnectionError][503] LLM request was aborted"`
- `turn/end`: `status: "cancelled"`, `finishReason: "aborted"`
- No `assistant/message` was appended after the cancel (none at all).
- Second cancel on the now-idle session returned `201`
  `{ "sessionId": "<session>", "cancelled": false }`.
- Cancel on an unknown session returned `404`.

All processes started for the run were stopped by PID and the port freed.
