# After — T04 live request/header scenario (real model, worktree server)

Date: 2026-12-21. Same boot shape as the T03 live evidence: built worktree
server on a free loopback port, `PERSISTENCE__ADAPTER=ram`, isolated
`HARNESS__HOME`, real `custom` provider env loaded into the API process only.
Secret values were never printed; only presence booleans were recorded.

## Result — PASS

- One real-model turn (`pdm`, simple prompt "Reply with the single word: ok").
- `GET /sessions/:id/events` sequence:

```
turn/start, step/start, session/checkpoint, user/message, system/message,
context/latest-reminder, request/header, assistant/message, step/end, turn/end
```

- `request/header` count: 1; `assistant/message` count (provider calls): 1;
  every `request/header` precedes its `assistant/message`.
- Payload top-level keys:
  `turnId, step, stepId, agentId, sessionId, header, request`.
- `header.provider`: `custom`; `header.model`: `pdm`;
  `header.system` length: 24594 chars (full assembled prompt);
  `header.tools`: 49 tool schemas, each with `name`, `description` and an
  object `parameters` (e.g. `apply_patch`, `ask_user`, `fs_read`, `grep`,
  `harness_inspect`, ...).
- `request` snapshot: `model` = `pdm`, `system` length 4193 (capped 4096 +
  sha256 marker), `messages` = 3 with roles `user`, `system`, `system`,
  `toolNames` = 49 names matching `header.tools`; no `signal`, `sessionId`,
  `credentialScope` or raw `tools` key.
- Secret scan: 3 secret-shaped env values checked by in-process substring
  comparison against the serialized event log; 0 leaked values / 0 leaked env
  names.

All processes started for the run were stopped by PID and the port freed.
