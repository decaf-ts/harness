# Proposals — GenUI block state restore after reload

Bug: `decaf.genui.state:<sessionId>:<blockId>:<specId>` is keyed from
`AgentChatMessagePart.id`, which `projectParts` derives from the parts-array
index (`text:${index}`). Live folds all steps into one SDK message, replay
emits one message per durable `assistant/message`, so the same fence gets
different ids before and after reload.

All three lenses apply; none is n/a.

---

## P1 — Minimal and local

**Where it changes**
- `src/ui/agent/components/chat-message/chat-message.component.ts`:
  `DcfChatMessageComponent.genuiContext` stops using `part.id` verbatim and
  derives a stable block id from the fence content itself (a deterministic
  hash over the complete `decaf-ui` fence segments in the part text, plus
  the fence-segment ordinal within the part for duplicate identical specs).
  `GenuiFenceComponent.segmentContexts` / `genuiSegmentContext` keep handling
  multi-fence suffixes as today.
- Optionally extract the hash helper into a pure, Angular-free module under
  `src/ui/gen-ui/` (e.g. a new `block-identity.ts`) so Jest can import it
  without the Angular runtime.

Nothing else moves: `projectParts`, `sessionTranscript`,
`mergeActionTranscript`, transport and durable events stay untouched.

**Cross-live/replay identity**
Both sides already carry the same fence text: live `UIMessage` text parts and
replayed `sessionTranscript` text parts hold the identical durable message
text. Content-hash of the completed fence is therefore available on both
sides without any new durable field. No dependency on message ids, part
indices, or `step-start` presence.

**Streaming stability**
Hash only the parsed fence segment (the `decaf-ui` fenced block), not the
surrounding prose. `splitGenuiFences` only yields a GenUI segment once the
closing fence is present, so while later tokens append after the fence the
derived id does not change. While the fence itself is incomplete no block is
rendered yet, so there is no churn while a block is on screen. Caveat: a
provider that streams a fence token-by-token could in principle emit a
complete-looking early fence and later extend it; normal markdown fence
completion avoids this, but the helper should treat the block as keyed only
once the segment is closed.

**Collisions**
Identical fence specs in the same part are disambiguated by the fence-segment
ordinal (already applied to `specId`; apply it in the block key too).
Identical fence content in two different messages of the same session still
collides: `genuiContext` has no session-wide message ordinal or durable message
id. This is the known ceiling of the local lens; document it and accept it
until a boundary/structural fix lands. Specs that differ only by whitespace
hash differently, which is acceptable (they are distinct configs), but the
hash must be over the normalized fence payload or raw segment consistently.

**Migration of existing localStorage keys**
Old keys are `...:<oldBlockId>:<oldBlockId>:inline[:<segment>]`. They cannot
be reconstructed in general because the old block id was the transient live
array index (`text:6`) or replay index (`text:0`). Best effort only: on a
still-live session the component can still compute the legacy `text:<index>`
alias from the current live part index and copy it to the new key on hydrate;
after a reload the prior live index is gone and old entries remain orphaned.
State already lost across a reload cannot be recovered by this proposal.

**Regression test**
Pure helper in a new Angular-free module under `src/ui/gen-ui/`, imported by
`genuiContext`. Add a Jest test in `tests/unit/frontend/gen-ui/` (the runner
runs `tests/unit/**`, and pure TS without Angular imports loads there):
construct a live-shape assistant message part list (with `step-start`,
reasoning, tool, prose, fence) and a replay-shape message from
`sessionTranscript` with the same fence, run both through a pure
`genuiContext`-equivalent helper, and assert equal `blockId`/`specId`. Include
a two-fence fixture and an identical-spec-two-message fixture documenting the
known collision. Do not rely on `src/ui/**/*.spec.ts`; those are not runnable
by the current frontend runner.

**Blast radius**
One component file plus a small pure helper and one Jest test. Every relayed
`blockId`/`specId` (action provenance, server attribution, existing
`tests/unit/core/agent/turn-activity.test.ts` expectations around `text:4`)
changes shape from `text:<index>` to the new opaque id.

**Pros**
- Smallest diff; no transport, durable event or transcript changes.
- Works for both live and replay with existing data.
- Pure helper is cheap to unit test.

**Cons**
- Cross-message identical blocks in one session collide (real data-sharing
  bug ceiling).
- Not a true session-unique identity; future features assuming unique block
  ids remain fragile.
- Migration only recovers open live sessions; old reload-orphaned keys lost.

**Risk**
Medium-low implementation risk, medium correctness ceiling due to hash
collisions on identical content and hash stability assumptions for streamed
fences. Action protocol id format changes may affect any consumer expecting
`text:N`.

---

## P2 — At the boundary

**Where it changes**
Fix identity where parts enter the system, not at the renderer:
- `src/ui/harness/workspaces/harness-session-transcript.ts`
  (`sessionTranscript`): assign each projected part an explicit stable `id`
  from the durable assistant message identity plus content-block ordinal
  (and use the same identity for `reasoning`/`text`/`tool` parts so indices
  are never involved). Durable `assistant/message` events carry `runId`,
  `stepId`, and `message.id`; `sessionTranscript` currently only reads
  `event.payload.message.content` and discards those fields.
- `src/ui/agent/services/AgentChatService.ts` (`projectParts`): stop deriving
  `text:${index}` / `reasoning:${index}` / `code:${index}` / `file:${index}`
  from array position. Read the stable id carried by the SDK message part or
  message metadata; when absent, fall back to a deterministic discriminator
  rather than raw index.
- `src/frontend/src/app/transport/harness-event-mapping.ts`
  (`HarnessTurnFolder.foldAssistantMessage`, `foldStreamChunk`,
  `parts`) and `src/ui/agent/services/agentEnvelopeChunks.ts`
  (`AgentChatEnvelopeChunkProducer`): propagate durable `runId`/`stepId` and
  the durable assistant message id (`payload.message.id` when present) into
  the live chunk stream. The producer already computes stable per-step text
  ids (`${messageId}:text:${sequence}`); align those with the durable
  formula, and carry the id through the AI SDK chunk path (for example via
  part/message metadata or a side map keyed by message id and step) because
  `TextUIPart` itself has no id field.
- `src/ui/agent/components/chat-message/chat-message.component.ts`
  (`genuiContext`) stays keyed on `part.id`; it simply receives a stable id.

**Cross-live/replay identity**
Use the durable `assistant/message` identity that exists on both sides:
`runId` + `stepId` (or `payload.message.id`) plus the content-block ordinal
within that durable message, and the fence-segment ordinal for multi-fence
text. Replay gets all of these directly from durable events and their
`step/start`/`assistant/message` ordering. Live gets `stepId`/message id from
the same events as they arrive through `HarnessTurnFolder`; streaming
`llm/stream` text starts under the in-flight `runId`+`stepId`, and the durable
assistant message identity for that step must match. Verify the live
`runId` (graph run descriptor id) equals durable `payload.runId`; if not,
carry `payload.message.id` from the `assistant/message` event and key on it,
using `runId`+`stepId` only as the pre-durable streaming identity.

**Streaming stability**
`AgentChatEnvelopeChunkProducer` already opens one text chunk stream per
step (`textId` changes only when a step ends, not per token). Reuse that
per-step identity as the part id; `projectParts` must not recompute from
array index on each `messages` projection. Result: id stays constant while
tokens stream and aligns with the replayed durable step.

**Collisions**
Durable message identity separates identical texts/blocks across messages,
steps, and turns. The block ordinal separates multiple parts inside one
durable message; the fence-segment ordinal separates identical fences inside
one text part. No cross-message collision by construction.

**Migration of existing localStorage keys**
Introduce a versioned key scheme (for example a new prefix or version segment
in `genuiStateKey`). Best-effort migration: while a session is live, the
projection still knows the legacy array index; read the old `text:<index>`
key and write it under the new key at hydrate. After reload the old live
index is lost, so old orphaned keys cannot be mapped safely; leave or clean
them with a session-scoped sweep, and document that pre-fix state under old
keys is not recovered after reload. Do not guess by fence ordinal across
messages.

**Regression test**
Jest test in `tests/unit/core/agent/` (next to `turn-activity.test.ts`, which
already imports `sessionTranscript` and `mergeActionTranscript` directly from
pure TS):
extract/export the pure projection (`projectParts`/`agentChatMessagesFromUI`)
into an Angular-free module importable from Jest. Feed (a) a live-shape
`UIMessage` list matching the existing fixture (`step-start`, reasoning,
tool, prose, fence) and (b) durable events through `sessionTranscript` for
the same step/turn, run both through the pure projection and
`genuiContext` derivation, and assert byte-identical `blockId` and `specId`
for single- and multi-fence parts, plus no collision for identical fences in
two messages. Also assert `mergeActionTranscript` keeps existing live part
objects (existing constraints in `turn-activity.test.ts`; update its
`text:4` expectations to the new stable id).

**Blast radius**
Transcript projection, live transport/envelope mapping, chunk producer,
component contract, action relay ids, persisted key format, and existing
transcript tests. Larger than P1 but still client-side only; durable event
schema is unchanged (relies on fields already present in
`assistant/message` payloads). If `payload.message.id` is not reliably
populated by every provider, `runId`+`stepId` fallback must be verified
across providers.

**Pros**
- Truly unique per durable message/step/block within a session; no content
  collision or hashing.
- Reuses existing producer step-stable ids and durable fields.
- Fixes the class of index-derived ids for all parts, not only GenUI.
- No durable schema migration.

**Cons**
- Touches several layers (mapping, chunks, projection, transcript) and
  requires carrying identity through AI SDK chunks where `TextUIPart` has no
  id.
- Depends on live and replay using the same `runId`/`stepId` identity; needs
  verification against the real provider/run path.
- More test updates; legacy key recovery still partial.

**Risk**
Medium implementation risk concentrated in live chunk/part propagation and
identity matching between live and replay. Risk of silent id mismatch if
`runId`/`stepId` generation diverges; the regression test must pin both
shapes.

---

## P3 — Structural

**Where it changes**
Remove UI-shape coupling from block state identity altogether:
- Define a canonical, durable block identity in a shared pure module (for
  example under `src/shared/` or a pure `src/ui/gen-ui/` identity module
  exported to both sides) keyed by session, durable `assistant/message` event
  identity, content-block ordinal, and fence-segment ordinal.
- Make that identity first-class in the data flow: the server/core side
  (`src/core/agent/AgentLoopService.ts`, durable `assistant/message` content
  or a small block-id field) or the shared session event projection assigns
  stable block ids; the live transport (`harness-event-mapping`,
  `agentEnvelopeChunks`) and replay (`sessionTranscript`) both emit that same
  id instead of recomputing it from UI arrays.
- `AgentChatMessagePart.id` becomes a carried stable identity (projected by a
  single pure projection shared by `AgentChatService` and transcript replay);
  `DcfChatMessageComponent.genuiContext` and `genuiStateKey` consume it.
- `interaction-store.ts` moves to a versioned durable-key format and treats
  legacy `text:<index>` keys as read-only legacy data with an explicit,
  bounded migration policy.
- Remove index-derived ids from `projectParts` and the `reasoning/code/file`
  fallbacks in the same pass so no other part kind keeps the failure mode.

**Cross-live/replay identity**
The durable session log becomes the identity authority: an
`assistant/message` event (and its content blocks/fences) owns the stable
block id. Live receives the same event over the session/run stream and the
transport forwards the durable identity; replay reads it from history. Where
a live UI must render before the durable event exists (mid-stream), use a
deterministic provisional identity from the durable turn/run/step identifiers
and reconcile to the durable id when the message lands; the two formulas
must be specified by one shared pure function, not duplicated in UI code.

**Streaming stability**
Block id is derived from durable turn/run/step/message identity, never from
token content or part array position. It is constant before, during, and
after streaming, and identical after reload.

**Collisions**
Collision-free by construction: durable message identity + content-block
ordinal + fence-segment ordinal (or server-assigned block id). Identical
fence content in one part, identical text across messages, and repeated
messages in a fork all stay distinct because identity is scoped by durable
message/event, not content.

**Migration of existing localStorage keys**
Version the key namespace (`genuiStateKey`). Old `text:<index>` entries have
no durable mapping; migrate only where unambiguous (for example a live
session that still knows its legacy index, or a session with exactly one
candidate block for the given session/segment), otherwise leave them inert
for a bounded cleanup. Document that pre-fix state in old keys cannot be
reconstructed after reload because the transient index was never durable.
Any migration helper is pure and tested without Angular.

**Regression test**
Jest test under `tests/unit/` importing the shared pure identity module,
`sessionTranscript`, and the extracted pure part projection (no Angular
imports): build the same turn as live-shape `UIMessage` chunks and as durable
events through `sessionTranscript`, assert the canonical block context
(`sessionId`, `blockId`, `specId`) is equal, collision-free across two
identical messages/fences, and stable across repeated streaming projections
of growing text. Keep coverage in `tests/unit/**` (Jest) because
`src/ui/**` specs are not runnable by the current frontend runner.

**Blast radius**
Widest: core/durable event shape or server block-id assignment, shared pure
identity module, live transport/chunk mapping, both transcript paths, chat
projection, component, persistence key format, and tests across
`tests/unit/core/agent/` and `tests/unit/frontend/`. Any consumer of part
ids or GenUI action provenance (`blockId`/`specId`) is affected.

**Pros**
- Eliminates the entire class of live/replay identity drift, including
  future part kinds and UI grouping changes.
- Collision-free durable identity; clear streaming stability guarantee.
- Single identity authority and pure testable formula.

**Cons**
- Largest change; touches durable data or server contract and all projection
  layers.
- Requires careful compatibility handling for existing sessions and old
  localStorage keys.
- Overkill for a single reload-restore bug if P2 suffices.

**Risk**
High delivery risk: durable/event contract changes, migration of existing
sessions and keys, cross-layer coordination, and broader regression surface.
Only justified if other features need durable block identity or if P2's
field-based identity proves insufficient across providers.
