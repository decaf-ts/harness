---
author: claude/opus-5.5
session: not available
date: 2026-12-21
---

# BUG: gen-ui blocks of one fence part share one identity

## Found while

Planner run of the gen-ui task (`BUG-21-12-2026-02` + `BUG-21-12-2026-01`), worktree branch
`task/genui-2f58d598` at `f14c39f`, 2026-12-21: real-model run in the workspace chat, reply with two
`dsh-ui` fences in one text part. Out of that task's scope.

## Symptom

Every `ngx-decaf-genui-block` rendered from one message text part gets the same
`GenuiRenderContext`. Measured in the browser for a reply with two fences:
`[["text:6","text:6:inline"],["text:6","text:6:inline"]]` (`data-genui-block`, `data-genui-spec`
of both blocks).

## Evidence

- `src/ui/agent/components/chat-message/chat-message.component.ts` `genuiContext(part)` builds
  `blockId: part.id`, `specId: \`${part.id}:inline\`` per part, not per fence; its JSDoc claims it
  keeps "each fence's interaction state independent", which is false for two fences in one part.
- `src/ui/gen-ui/components/genui-fence/genui-fence.component.html` passes the same `context()` to
  every `ngx-decaf-genui-block` segment.
- `src/ui/gen-ui/components/genui-block/genui-block.component.ts` persists and restores interaction
  state by `loadBlockState`/`saveBlockState(context, ...)`, keyed by session, block and spec id, so
  two blocks of one part read and write the same stored state. Not yet observed at runtime (a
  form/choice in each block, reload, compare restored values).
- The relay also sends the same `blockId`/`specId` for both blocks, so the server cannot tell which
  block an action came from.

## Suggested fix

Give each fence segment its own identity where the segments are produced (the fence component
suffixing the segment index to `specId`, or `chat-message` building one context per segment), then
check that persisted state of existing single-fence parts keeps its key. Prove it in the browser:
two blocks with an input each, type different values, reload, each block restores its own value.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
