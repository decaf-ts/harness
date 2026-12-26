---
author: claude/opus-5.5
session: unknown
date: 2026-12-19
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: feature - fast mode (priority service tier) end to end

## Found while

Read-only investigation of open item Q7 of the chat pixel-parity delivery: "how do other harnesses
handle fast mode end to end, and how should our server act on `fastMode`?". The investigation
compared three sources: the reference app, the dsh harness (subscription providers) and ours.
Branch `spec/harness-ui-tokens-and-elements`, base `64cfa31`. Date: 2026-12-19. Narrowed to fast mode
only on 2026-12-20.

## Depends on

`workdocs/ai/artifacts/TICKET-20-12-2026-01-composer-selected-model-must-reach-the-t.md` (ticket A).
The message route must accept the per-message selection, and the turn must run on the selected
model, before fast mode can be gated on that model.

## Interim state (decided by the owner)

The Fast mode row in the model selector ships **disabled by default and hidden** until this ticket is
done. The orchestrator dispatches that small change separately. Revert it when S2 lands.

## What exists in ours

- `LlmProviderDescriptor.fastModels`: `src/shared/llm/decorators.ts:50-52` (normalised at `:116-121`
  and `:213-218`). The selector copies it at `src/core/llm/LlmSelector.ts:110` and `:367-372`.
- The providers plugin auto-detects fast models from the `/models` listing.
  - A `service_tiers` item with id `priority` or name `fast` qualifies.
  - An `additional_speed_tiers` array containing `fast` also qualifies.
  - Detection: `plugins/providers/src/services/connection-test.ts:138-170`.
  - Persisted on change: `plugins/providers/src/services/ProvidersService.ts:855-867`.
- UI support check: `supportsFast = fastModels.includes(model)`
  (`src/ui/harness/workspaces/workspace.service.ts:132-144`).
- UI state: one global `fastMode` signal, default false (`:233`).
  - Kept on a model switch only when the new model supports fast (`:319-323`).
  - Guarded the same way in `selectFastMode` (`:326-328`).
  - Sent as `fastMode: true` only when on and supported (`:258-268`).
  - Shown by the selector through `showFast` (`src/ui/agent/components/chat-model-selector/chat-model-selector.component.ts:206-210`).
- Server: fast mode is not implemented. No server code reads `fastMode`, and no request carries
  `service_tier`.
  - Both `DeepSeekLlmService` and `OpenAiCompatibleLlmService` use `DeepSeekHttpClient`, which speaks
    Chat Completions (`src/core/llm/DeepSeekLlmService.ts:116-118`,
    `src/core/llm/OpenAiCompatibleLlmService.ts:56-58`).
  - `buildOpenAiRequestBody` spreads `request.extra` last (`src/core/llm/LlmService.ts:755-781`;
    `extra` declared at `:177`).
- No Codex, Claude, Copilot or Grok provider exists in `src/core/llm` or `plugins/providers`.
- Cost: `plugins/usage/src` has no price or tier concept. `LlmUsage` has no `serviceTier`
  (`src/core/llm/LlmService.ts:62-68`).

## OpenAI API facts (checked against current docs)

- Chat Completions and Responses both accept `service_tier: "fast"` or `"priority"` to opt in to
  Fast mode. The default is `auto`.
- The response `service_tier` reports the tier actually served, which may differ from the request.
- An unsupported request degrades; the docs do not describe it as an error.
- Not verified: how DeepSeek or arbitrary OpenAI-compatible servers treat an unknown `service_tier`.

## Comparison

| aspect | the reference app | dsh | ours |
|:--|:--|:--|:--|
| toggle source | model fast tier read from the Codex app-server `serviceTiers`; an ACP config option whose id or name matches `fast`; a `-fast` model id variant | Codex catalogue `service_tiers` id `priority` or `additional_speed_tiers` `fast` | `fastModels` on the provider descriptor, auto-detected from `/models` |
| stored | per conversation, in memory; terminal launch options stored with the session | per session, in-memory map | one global UI signal, in memory |
| default | off | standard | off |
| wire | app-server `serviceTier` = the model's tier id or `priority`; explicit `null` to leave a sticky thread tier; terminal CLI `-c service_tier=` | Responses `service_tier: "priority"`, omitted otherwise | none (not implemented on the server) |
| unsupported | toggle hidden; no error path | re-gated per request on model support; silently standard | toggle hidden; no server support yet |
| other families | only through ACP options or model id variants | none | n/a (one Chat Completions client) |
| cost | usage events carry the served tier; the price catalogue has `#fast` rows | none | none |
| carry-over | a provider switch re-applies fast; a restart resets to standard | a model switch keeps the choice, gated per model; a restart resets | a model switch keeps it if supported; a reload resets |

## Edge cases the other harnesses handle that we miss

1. **Stale choice.** dsh re-gates on the server, per request, against model support. We trust the client.
2. **Sticky thread tier.** The reference app sends an explicit `null` to leave the tier, and undoes it
   on resume. This matters only for a stateful provider (Codex app-server, Responses with `store`).
3. **Served tier, not requested tier.** The reference app accounts by the tier the provider reports.
4. **Fast as a model id variant** (`-fast`) instead of a request field.
5. **Per-session scope.** Ours is one global UI signal, so switching sessions carries fast over silently.

## Suggested implementation

1. **Accept `fastMode?: boolean`** on `POST /sessions/:id/messages`, in the same body as ticket A.
   Carry it into `AgentTurnOptions.fastMode?`.
2. **Gate on the server.** Effective fast is
   `fastMode === true && descriptor(provider).fastModels?.includes(model)`. Otherwise drop it
   silently and log at debug. Do not error: the UI already hides the toggle, so a mismatch means a
   stale client.
3. **Map.**
   - Add a typed `LlmRequest.serviceTier?: "priority"`, set during `AgentLoopService` request
     assembly when the effective fast is true.
   - `buildOpenAiRequestBody` emits `service_tier`, but never for `deepseek`.
   - This keeps provider wire knowledge in `LlmService.ts`. Both other harnesses send `priority`.
4. **Persist per session (subject to Q2).** Write the effective choice to session `settings`. The UI
   then reads it from the active session instead of a global signal.
5. **Usage (subject to Q4).** Parse `service_tier` from the Chat Completions response into
   `LlmUsage.serviceTier?` and carry it on the usage event.

### Slices and regression tests

- **S1 (route field).** Covered by ticket A's route work, plus the `fastMode` field.
  - Test: the route rejects a non-boolean `fastMode` with 400.
- **S2 fast mapping.**
  - Files: `src/core/llm/LlmService.ts` (`LlmRequest.serviceTier`, `buildOpenAiRequestBody`),
    `src/core/agent/AgentLoopService.ts` (gate).
  - Tests:
    - `buildOpenAiRequestBody` emits `service_tier: "priority"` for `openai-compatible` and never
      for `deepseek`.
    - The server gate drops fast for a model not in `fastModels`.
    - Integration: against a fixture endpoint, a fast-capable model carries `service_tier`.
- **S3 per-session persistence.**
  - Files: `src/server/services/SessionsApiService.ts` (write `settings`),
    `src/ui/harness/workspaces/workspace.service.ts` (read per session).
  - Tests: an Angular spec beside `workspace.service.ts`, and a check that reload restores the choice.
- **S4 served-tier usage.**
  - Files: the stream parser in `LlmService.ts`, `LlmUsage.serviceTier`, the usage event.
  - Test: an offline response frame with `service_tier: "priority"` lands on the usage event.

### One-way doors

- The `fastMode` body field on `POST /sessions/:id/messages`: a public contract with the SDK and ACP.
- The persisted session `settings` key for fast mode.
- The wire value: `priority` or `fast`.

## Owner questions

- **Q1 (answered).** The owner split the per-message selection out of this ticket. Model:
  `TICKET-20-12-2026-01-composer-selected-model-must-reach-the-t.md`. Effort:
  `TICKET-20-12-2026-02-reasoning-effort-must-reach-the-provider.md`.
- **Q2 (undecided).** Should fast persist across reload and server restart in session `settings`, or
  reset to standard like both other harnesses?
- **Q3 (undecided).** Wire value `priority` (works on every fast model; the choice of both other
  harnesses) or `fast` (newer models resolve it to a dedicated Fast tier)?
- **Q4 (undecided).** Add a cost multiplier now, which needs a price table in `plugins/usage`, or only
  record the served tier?
- **Q5 (undecided).** Support fast as a `-fast` model id variant (Copilot/ACP style), or only
  request-field providers?

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
