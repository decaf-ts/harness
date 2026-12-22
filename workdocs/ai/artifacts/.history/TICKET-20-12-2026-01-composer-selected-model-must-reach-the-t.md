---
author: claude/opus-5.5
session: unknown
date: 2026-12-20
---

# TICKET: feature - the composer-selected model must reach the turn

## Found while

Investigation of open item Q7 of the chat pixel-parity delivery (fast mode end to end). The owner
asked to prove whether the composer's model selection reaches the server, and whether an earlier
change broke it. Branch `spec/harness-ui-tokens-and-elements`. Dates: 2026-12-19 and 2026-12-20.

## Verdict: missing feature, not a regression

- No commit ever made a model chosen in the composer reach the turn.
- `POST /sessions/:id/messages` has never read a model field:
  - At the first port, `99d3dc3`, it read only `content`, `message` and `input`.
  - At `78d173a` and `b901f83` it read the same fields.
  - It still does at HEAD (`src/server/controllers/sessions.controller.ts:268-291`).
  - `git log -S"body?.model" -- src/server` and `git log -S"body.model" -- src/server` return nothing.
- The old Angular client (`frontend/`, before the move in `941c094`) did set a model, but only at
  session creation. `chat.page.ts` `createSession()` sent the global default provider/model from the
  providers plugin (`createSession({ title, provider, model, ...scope })`).
  - The old client had no in-session model picker.
  - It had no `updateSession`, PATCH or settings call carrying a model.
- The current client builds the selection (`src/ui/harness/workspaces/workspace.service.ts:258-268`).
  - `3e07656` ("wire model selector in workspace chat") added `chatMessageBody`
    (`src/frontend/src/app/transport/chat-message-body.ts:24-40`) and sends it per message
    (`src/frontend/src/app/services/harness-api.client.ts:1043-1054`).
  - That commit never had server support.
  - `ensureSession` creates the session with `{ sessionId, title }` only (`harness-api.client.ts:1033`).
- The server takes the turn model from the stored session.
  - `sendMessage` resolves it through `LlmSelector.resolveSelection` from `session.provider` and
    `session.model` (`src/server/services/SessionsApiService.ts:565-576`).
  - `runTurn` passes `{ provider, model }` only (`SessionsApiService.ts:648-664`).
- Why it can look like it works: when the selected model equals the provider default, the default is
  what runs. A test that picks the default model passes without the selection ever being read.

### Proof (isolated run)

- **Setup:**
  - In-process server on port 0, loopback.
  - `HARNESS__HOME` and the fs persistence root in a fresh temp directory.
  - Provider `custom` pointed at a local fixture OpenAI-compatible endpoint, also on port 0. The
    fixture records every request body.
  - Two catalogue models: `deepseek-flash` (configured default) and `deepseek-v4-pro`.
  - Ports 3480, 4210 and 3080 were not touched. Everything started was stopped at the end.
- **Flow (the real client contract):**
  - `POST /sessions { sessionId, title }`, the same body as `ensureSession`.
  - `POST /sessions/:id/messages` with the body built by the real `chatMessageBody(...)`.
- **Command:**
  `npx jest --config jest.config.cjs --roots <scratch> --modulePaths node_modules <scratch>/tests/model-selection-proof.test.ts`.
  The script lived in a scratch directory outside the repository.

Output (trimmed):

```json
"createdSession":   { "provider": "custom", "model": "deepseek-flash" },
"sentBody":         { "content": "hello", "provider": "custom", "model": "deepseek-v4-pro",
                      "reasoningEffort": "high", "fastMode": true },
"sendStatus": 201,
"sessionAfterTurn": { "provider": "custom", "model": "deepseek-flash" },
"llmRequestsSeenByFixture": [ { "path": "/chat/completions", "model": "deepseek-flash" } ]
```

The composer asked for `deepseek-v4-pro`. The provider request carried `deepseek-flash`, the stored
session model was unchanged, and the send returned 201 with no error.

## Expected behaviour

- A message sent with a `provider` and `model` selection runs its turn on that provider and model.
- The selection becomes the session's model, so the next turn, a reload and other clients agree.
- An unknown provider or model is rejected with a 400 `ValidationError`. The server never silently
  substitutes another model.
- A message without a selection keeps today's behaviour: the session model, else the default.

## Suggested implementation

1. Accept `provider?` and `model?` on `POST /sessions/:id/messages`
   (`src/server/controllers/sessions.controller.ts:268-291`). Validate their types. Pass them into
   `SessionsApiService.sendMessage`.
2. In `sendMessage` (`SessionsApiService.ts:565-590`):
   - Resolve the requested pair through `LlmSelector.resolveSelection({ provider, model })` with
     source `explicit`.
   - Reject the pair when the provider is not registered or the model is not in its `models`.
   - Persist the resolved pair through the existing `updateSession` branch, then run the turn on it.
3. **Provider identity.** The UI sends `provider: model.provider`, which is the provider label
   (`group = provider.label ?? provider.id`), not its id (`workspace.service.ts:131-142` and `:263`).
   - Send `model.providerId` from the UI (`src/ui/harness/workspaces/workspace.service.ts`).
   - Alternatively the server accepts only ids. Do not resolve labels on the server.
4. Optional, same slice: `ensureSession` may create the session with the selected pair
   (`harness-api.client.ts:1033`). The first turn then needs no update.

### Files

- `src/server/controllers/sessions.controller.ts`
- `src/server/services/SessionsApiService.ts`
- `src/ui/harness/workspaces/workspace.service.ts` (`providerId`)
- `src/frontend/src/app/services/harness-api.client.ts` (optional `ensureSession`)
- `README.md` route table and `PARITY.md` (keep the parity map current)

### Tests for the regression round

- An integration test modelled on the proof above, in `tests/integration/server/`.
  - It uses a fixture OpenAI-compatible endpoint with two models.
  - Sending a non-default model makes the provider request carry it.
  - The stored session model becomes that model.
- A unit test under `tests/unit/server/controllers/`: a bad type, an unknown provider or an unknown
  model returns 400.
- An Angular spec beside `workspace.service.ts`: `modelSelection().provider` is the provider id.

## Related

- Reasoning effort is a separate ticket and depends on this one:
  `workdocs/ai/artifacts/TICKET-20-12-2026-02-reasoning-effort-must-reach-the-provider.md`.
- Fast mode is a separate ticket and depends on this one:
  `workdocs/ai/artifacts/TICKET-19-12-2026-01-fast-mode-service-tier-end-to-end.md`.
- One-way door: the body field names on `POST /sessions/:id/messages` are a public contract with the
  SDK and ACP.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.


Resolved 22-12-2026: the message route takes `provider`/`model`, runs the turn on them and stores them in the session (commit 154ba8f8..HEAD, DECAF-895).
