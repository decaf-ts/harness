# REPORT — BUG-21-12-2026-12 (gen-ui block state does not restore)

**Base commit:** 0a4ca6444fc7384a6eab4c9b86721bfc271b0a84

## Playbook

small-fix (route: bug — source artifact `workdocs/ai/artifacts/BUG-21-12-2026-12-genui-block-state-does-not-restore-after.md`, open).

## Proof without a run

No live surface run was made: the cause is evident from the code (see Hypotheses) and the source
artifact already carries the live/replay browser evidence. The failing regression test written first
is the proof (red before the fix, green after).

## Hypotheses

- H1 (artifact): `AgentChatService.projectParts` (`src/ui/agent/services/AgentChatService.ts:392-455`)
  gives text parts `id: text:${index}` from the parts array index. Live assistant messages fold every
  step into one SDK message (including `step-start` parts), so the fence text part lands at index 5/6;
  the replayed transcript (`sessionTranscript`, `src/ui/harness/workspaces/harness-session-transcript.ts:32-128`)
  projects one durable `assistant/message` per message, where the text part sits at index 0/1.
  `DcfChatMessageComponent.genuiContext` (`src/ui/agent/components/chat-message/chat-message.component.ts:373-379`)
  keys `blockId`/`specId` on `part.id`, so persisted state (`decaf.genui.state:<sessionId>:<blockId>:<specId>`)
  cannot rehydrate after reload. Confirmed by reading the code: kept.
- H2: the SDK drops the text chunk id. `TextUIPart` has no `id` field (`node_modules/ai/dist/index.d.ts:1880-1897`);
  `agentEnvelopeChunks.ts` discards envelope text part ids too, so preserving an id through the stream
  is not a one-file change. Confirmed by reading the code: kept as context for the decision.

## Baseline gates (base 0a4ca64, before edits)

| Gate | Command | Base result |
| --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 2, 348 pre-existing errors (`TS6059` src/ui outside rootDir; TICKET-17-12-2026-12) |
| Scoped lint | `npx eslint src/ui/agent/services/AgentChatService.ts src/ui/gen-ui/render-context.ts tests/unit/frontend/gen-ui/genui-contract.test.ts` | exit 0, no issues |
| Core agent unit | `npx jest tests/unit/core/agent/turn-activity.test.ts --runInBand` | 6 passed, 1 suite (0.5 s) |
| GenUI contract unit | `npx jest tests/unit/frontend/gen-ui/genui-contract.test.ts --runInBand` | failed at base: `Must use import to load ES Module: .../@angular/compiler/fesm2022/compiler.mjs` (pre-existing) |
| UI spec runner | `npx vitest run --config src/frontend/src/vitest.config.ts src/ui/agent/services/AgentChatService.spec.ts` | failed at base: 27/27 fail (no jsdom/zone setup for src/ui specs; TICKET-20-12-2026-04) |

## Decision

Chosen: **P1 — content-derived GenUI block identity at the renderer boundary**
(`DcfChatMessageComponent.genuiContext`), computed by a new pure helper
`genuiTextBlockId` in `src/ui/gen-ui/fence.ts` from the raw text of every
complete GenUI fence segment in the text part. Rationale: both live and replay
text parts carry the identical durable fence text; the hash ignores surrounding
prose (streaming stable once the fence closes), needs no transport/durable
change, and stays within 4 files. P2 was rejected because the live pipeline
folds steps into one SDK message without durable message/step identity and
`TextUIPart` has no `id` field, so a pass-through would touch envelope mapping,
chunk producer, transcript and projection for a larger, unproven match between
live synthetic `runId` and durable `turnId`. P3 is overkill (durable contract).

`DECISION FLAGGED FOR REVIEW: P1 fence-content block id vs P2 durable message/step id pass-through — P1 is 4 files and restores state from existing durable text on both sides; P2 is collision-free and future-proof but requires propagating an identity the AI SDK text part cannot carry and aligning synthetic live runIds with durable turnIds. Known P1 ceiling: two identical fence payloads in different messages of one session share persisted state; the helper marks this ceiling with a ponytail comment.`

`DECISION FLAGGED FOR REVIEW: no migration of existing decaf.genui.state:*text:<index>* localStorage keys vs best-effort live-session key copy — the old block id was the transient array index and cannot be reconstructed after reload; state already lost across a reload is unrecoverable. New keys use genui:<hash> and old keys stay inert.`

## Files to change

- src/ui/gen-ui/fence.ts
- src/ui/agent/components/chat-message/chat-message.component.ts
- tests/unit/frontend/gen-ui/genui-block-identity.test.ts

## Regression test

required: new Jest test `tests/unit/frontend/gen-ui/genui-block-identity.test.ts` guarding that a text part's GenUI block identity depends only on the completed decaf-ui fence content (same id for live-shape and replay-shape text parts, stable across surrounding prose/trailing tokens, distinct per fence payload, multi-fence combination deterministic, incomplete fence carries no identity).

## Complexity

4/10 — three files (one new pure helper function, one component method, one Jest test), known single cause, no durable/transport contract change; regression risk limited to GenUI persisted key/action id format changing from `text:<index>` to `genui:<hash>` plus the accepted identical-fence cross-message collision ceiling.

## Resolution (small-fix, fixed by planner)

- Commit `629146a` `test(genui): reproduce reload block identity drift` — new Jest test
  `tests/unit/frontend/gen-ui/genui-block-identity.test.ts` (5 cases) failing before the helper existed:
  `TypeError: (0 , fence_1.genuiTextBlockId) is not a function` (5/5 failed).
- Commit `9593949` `fix(genui): key block identity on closed fence content`:
  - `src/ui/gen-ui/fence.ts`: new exported pure helper `genuiTextBlockId(text)` returning
    `genui:<fnv1a-hex>` from the raw bodies of every closed GenUI fence segment (or `null` when none),
    with JSDoc and a `ponytail:` ceiling note for identical-fence cross-message collisions.
  - `src/ui/agent/components/chat-message/chat-message.component.ts`: `genuiContext(part)` derives
    `blockId` for text parts through `genuiTextBlockId(part.text)` (fallback `part.id`), `specId`
    stays `${blockId}:inline`; JSDoc updated.
- Layer rationale: both live and replayed text parts carry the same durable fence text, so keying at
  the renderer boundary fixes reload restore without touching `projectParts`, transport or durable
  events. Old `text:<index>` localStorage keys stay inert (flagged decision above).
- Proof after: `npx jest tests/unit/frontend/gen-ui/genui-block-identity.test.ts --runInBand` -> 5
  passed; `npx jest tests/unit/core/agent/turn-activity.test.ts --runInBand` -> 6 passed;
  `npx eslint <3 changed files>` -> no issues; `npx tsc -p tsconfig.json --noEmit` -> exit 0.
- Documented symbols: `genuiTextBlockId` (new JSDoc in `fence.ts`); `DcfChatMessageComponent.genuiContext`
  JSDoc updated in `chat-message.component.ts`.

## Tokens

- planner: not available
