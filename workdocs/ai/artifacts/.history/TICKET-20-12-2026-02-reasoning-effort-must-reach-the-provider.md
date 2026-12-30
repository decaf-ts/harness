---
author: claude/opus-5.5
session: unknown
date: 2026-12-20
---

# TICKET: feature - the composer-selected reasoning effort must reach the provider request

## Found while

Investigation of open item Q7 of the chat pixel-parity delivery (fast mode end to end), and the
isolated proof run for ticket A. Branch `spec/harness-ui-tokens-and-elements`. Date: 2026-12-20.

## Depends on

`workdocs/ai/artifacts/TICKET-20-12-2026-01-composer-selected-model-must-reach-the-t.md` (ticket A).
The message route must first accept the per-message selection.

## What is missing

- The composer sends `reasoningEffort` per message:
  - It comes from the model's effort list (`src/ui/harness/workspaces/workspace.service.ts:117-124`,
    selection at `:258-268`).
  - The body is built by `src/frontend/src/app/transport/chat-message-body.ts:24-40`.
- No server code reads it:
  - `POST /sessions/:id/messages` does not accept it (`src/server/controllers/sessions.controller.ts:268-291`).
  - `AgentTurnOptions` has no effort field (`src/core/agent/AgentLoopService.ts:83-125`).
  - The turn's `LlmRequest` is built without `reasoning` (`AgentLoopService.ts:619-626`).
- The provider layer already supports it:
  - `LlmRequest.reasoning: LlmReasoningRequest` with `effort?: "off" | "low" | "high" | "max"`
    (`src/core/llm/LlmService.ts:132-134`).
  - `buildOpenAiRequestBody` maps it to `reasoning_effort` only when `config.provider === "deepseek"`
    and the effort is not `"off"` (`LlmService.ts:755-779`).
- Not a regression:
  - `git log -S"reasoningEffort" -- src/core/agent src/server` returns nothing.
  - `git log -G"reasoning: *\{ *effort" -- src/core/agent src/server` returns nothing.
  - The proof run for ticket A sent `reasoningEffort: "high"`. The provider request seen by the
    fixture had no `reasoning_effort` field. That run used the `custom` provider, which does not
    emit the field even when set, so it proves the field is dropped, not the DeepSeek mapping.

## Expected behaviour

- A message carrying `reasoningEffort` runs its turn with `LlmRequest.reasoning.effort` set.
- The provider that understands the effort sends it on the wire. DeepSeek sends `reasoning_effort`.
- An effort that is not in the selected model's effort list is rejected with a 400 `ValidationError`.
- No effort keeps the provider default, which is today's behaviour.

## Suggested implementation

1. **Route.**
   - Accept `reasoningEffort?: string` on `POST /sessions/:id/messages`, in the same body as ticket A.
   - Pass it through `SessionsApiService.sendMessage` and `runTurn` into a new
     `AgentTurnOptions.reasoningEffort?`.
2. **Request.**
   - In `AgentLoopService` request assembly (`AgentLoopService.ts:619-626`), set
     `reasoning: { effort }` when present.
   - Keep the mapping in `buildOpenAiRequestBody`. Only DeepSeek honours it today.
3. **Validation.**
   - The effort list lives only in the UI today (`REASONING_BY_PROVIDER` in `workspace.service.ts:117-124`).
   - Move it to the shared provider catalogue: an `efforts` list on `LlmProviderDescriptor` or on the
     catalogue model in `src/shared/llm/models.ts`.
   - Then the server validates against the same list and the UI reads it from `GET` providers. This
     is a one-way door on the shared descriptor.
   - Map the UI ids onto `LlmReasoningRequest.effort`. Today they are `high` and `max`.
4. **Persistence.** Decide whether the effort is stored per session, like the model in ticket A, or
   applies per message only. This is an open question for the owner.

### Files

- `src/server/controllers/sessions.controller.ts`
- `src/server/services/SessionsApiService.ts`
- `src/core/agent/AgentLoopService.ts`
- `src/shared/llm/decorators.ts` or `src/shared/llm/models.ts` (effort list)
- `src/core/llm/LlmSelector.ts` (expose the list)
- `src/ui/harness/workspaces/workspace.service.ts` (read the list from the catalogue)
- `PARITY.md`

### Tests for the regression round

- Unit: `buildOpenAiRequestBody` emits `reasoning_effort` for `deepseek` with `high` and `max`, and
  omits it for `off` and for other providers. Extend the existing coverage if present.
- Integration: a message with `reasoningEffort: "max"` on the DeepSeek provider, against a fixture
  endpoint, carries `reasoning_effort: "max"`.
- Unit: the route rejects an effort that is not in the model's list with 400.

## Open questions for the owner

- Is the effort persisted per session or sent per message only?
- Should custom OpenAI-compatible providers also receive `reasoning_effort` when their catalogue
  declares efforts, or should it stay DeepSeek only?

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.


Resolved 22-12-2026: `reasoningEffort` is validated against `REASONING_EFFORTS`, stored in the session and sent as `reasoning_effort` to DeepSeek and OpenAI (DECAF-895).
