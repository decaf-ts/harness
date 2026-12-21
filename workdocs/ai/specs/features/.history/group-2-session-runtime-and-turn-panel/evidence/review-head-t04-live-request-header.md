# Review head — T04 live request/header scenario (real model, worktree server)

Date: 2026-12-21. Head `5d05518fc366b0b6eef73821088845619f842f96` (base `cf7d325`).
Same boot shape as `review-head-t03-live-cancel.md`: built worktree server on a
free loopback port, `PERSISTENCE__ADAPTER=ram`, isolated `HARNESS__HOME` and
workspace root in a scratch directory outside the repo, real `custom` provider
env loaded into the API process only. Secret values were never printed; only
presence booleans and key names were recorded.

## Result — PASS

- One real-model turn (`pdm`, prompt "Reply with the single word: ok") ended
  `status: "done"`, `finishReason: "stop"`, one step.
- Durable sequence:

```
turn/start, step/start, session/checkpoint, user/message, system/message,
context/latest-reminder, request/header, assistant/message, step/end, turn/end
```

- `request/header` count: `1`; `assistant/message` count: `1`;
  `request/header` (seq `6`) precedes its `assistant/message`: `true`.
- Payload top-level keys: `agentId, header, request, sessionId, step, stepId,
  turnId` (all required keys present).
- `header.provider`: `custom`; `header.model`: `pdm`;
  `header.system` length: `5605` chars (non-empty, full assembled prompt);
  `header.tools`: `49` schemas, every entry has string `name`, string
  `description` and object `parameters`.
- `request` snapshot keys: `messages, model, system, toolNames, truncated`
  (`model: "pdm"`, `system` length `4192`, `messages`: `3`, `toolNames`: `49`
  matching `header.tools` names in order).
- Forbidden `request` keys present: none (`signal`, `sessionId`,
  `credentialScope`, `tools` all absent).
- Serialized `request` snapshot: `9766` UTF-8 bytes (under the 32768 cap for
  this turn).
- Redaction scan: secret-shaped env values checked in-process against the
  serialized event log (`HARNESS__LLM__API_KEY` only; value never printed):
  `1` checked, `0` leaked values. No secret/key value appears in the recorded
  `request/header` payload or its tool schemas.
- Projection fold proven by the passing `tests/unit/core/session/projections.test.ts`
  case and the token-meter suite in the head run.
