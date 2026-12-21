# Review head — T03 live cancel scenario (real model, worktree server)

Date: 2026-12-21. Head `5d05518fc366b0b6eef73821088845619f842f96` (base `cf7d325`).
Boot: built worktree server (`node bin/server.cjs` after `npm run build`) on free
loopback port `34727`, `PERSISTENCE__ADAPTER=ram`, isolated `HARNESS__HOME` and
workspace root in a scratch directory outside the repo, env from a scratch copy
of `.env.template` plus the real `custom` provider env loaded into the API
process only. Secret values were never printed. One process started and
stopped by PID (`2497770`); port `34727` freed.

## Result — PASS

- `POST /sessions` returned `201`; `POST /sessions/:id/messages` returned `201`.
- While the turn was running (`turn/start, step/start, session/checkpoint,
  user/message, system/message, context/latest-reminder, request/header`, no
  `turn/end`), `POST /sessions/:id/turns/current/cancel` with
  `{"reason":"live stop"}` returned `201`
  `{ "sessionId": "0f480faa-28f4-4c34-9d4f-3d8049a5e170", "cancelled": true }`.
- Durable sequence after cancel:

```
turn/start, step/start, session/checkpoint, user/message, system/message,
context/latest-reminder, request/header, step/end, turn/end
```

- `turn/end` count `1`; `status: "cancelled"`, `finishReason: "aborted"`.
- `step/end` entries: `cancelled: true` (`[true]`).
- `assistant/message` count: `0` (none produced after the cancel; no further
  provider output landed).
- Second cancel on the now-idle session: `201`
  `{ "sessionId": "0f480faa-28f4-4c34-9d4f-3d8049a5e170", "cancelled": false }`.
- Cancel on an unknown session id: `404`.
