---
author: claude-code/deepseek-v4.1-flash-2
session: not available
date: 2026-12-21
---

# BUG: GenUI block interaction state does not restore after reload (text part ids drift live -> replay)

## Found while

Reviewer run of the group-1 spec (`workdocs/ai/specs/features/group-1-genui-naming-and-blocks/`,
checks C28 and C27), worktree branch `task/genui-2f58d598`, head `77e32aa`, base
`cf7d325230df8f697295a87bbe5ed4c188410364`, 2026-12-21: live two-fence browser walk in
the workspace chat (real provider, model `pdm`) and reload of the same persisted session.

## Symptom

Per-block GenUI state is persisted under `decaf.genui.state:<sessionId>:<blockId>:<specId>`,
but after reloading a session the replayed blocks receive different part ids and their saved
state is not rehydrated.

## Evidence

- Two `decaf-ui` fences in one assistant text part, session
  `9ab73f70-532b-46a4-aa84-2145b82e6383`. Before reload the live DOM carried
  `[["text:6","text:6:inline:0"],["text:6","text:6:inline:1"]]`, inputs held `alpha` in the
  first block and `beta` in the second, and localStorage held:
  - `decaf.genui.state:9ab73f70-532b-46a4-aa84-2145b82e6383:text:6:text:6:inline:0`
    -> `{"fields":{"first":"alpha"},...}`
  - `decaf.genui.state:9ab73f70-532b-46a4-aa84-2145b82e6383:text:6:text:6:inline:1`
    -> `{"fields":{"second":"beta"},...}`
- After reloading `?sessionId=9ab73f70-532b-46a4-aa84-2145b82e6383` the replayed blocks carried
  `[["text:0","text:0:inline:0"],["text:0","text:0:inline:1"]]`, both inputs were empty, and the
  `text:6` storage entries were left untouched. New empty entries appeared under `text:0`.
- The same drift affects single-fence parts (pre-existing, not caused by the group-1 change):
  the C23 table session (`agent-chat-1797839431047-1`) live block was `text:5` / `text:5:inline`
  with key `decaf.genui.state:agent-chat-1797839431047-1:text:5:text:5:inline`; the implementer
  recorded the equivalent single-fence drift live `text:6` vs replay `text:1`.
- Root cause: `AgentChatService.projectParts` (`src/ui/agent/services/AgentChatService.ts:399`)
  assigns text parts `id: \`text:${index}\`` from the parts array index. Live messages fold the
  step's reasoning/tool-call/text parts into one message (text part at index 5 or 6), while
  `sessionTranscript` (`src/ui/harness/workspaces/harness-session-transcript.ts`) replays each
  `assistant/message` event as a separate message whose first part starts at index 0.
- Base proof: `git show cf7d325:src/ui/agent/services/AgentChatService.ts` line 399 is identical
  (`id: \`text:${index}\``); the base `DcfChatMessageComponent.genuiContext`
  (`src/ui/agent/components/chat-message/chat-message.component.ts:367-373`) uses
  `blockId: part.id, specId: \`${part.id}:inline\``; `AgentChatService.ts` and
  `harness-session-transcript.ts` are untouched by the group-1 diff. A single-fence part
  therefore already failed to restore at base under the same live/replay part-id drift. The
  group-1 change makes multi-fence identities distinct (C26/C27 satisfied, action relay carries
  `specId: text:6:inline:1`) but still derives them from `part.id`, so it neither causes nor
  newly reaches this failure.

## Suggested fix

Give text/reasoning parts stable ids independent of array position:
`projectParts`/`sessionTranscript` should derive the part id from durable message identity
(for example the `assistant/message` event id plus a content-part discriminator) or both sides
should key `genuiContext` on a stable message id plus the fence segment index instead of
`text:${index}`. Add a reload regression (unit or browser) that stores a value, reloads, and
asserts the input and relayed `blockId`/`specId` restore for both single- and multi-fence parts.
Review evidence: `workdocs/ai/specs/features/group-1-genui-naming-and-blocks/evidence/review-head-c28-before-reload.png`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
