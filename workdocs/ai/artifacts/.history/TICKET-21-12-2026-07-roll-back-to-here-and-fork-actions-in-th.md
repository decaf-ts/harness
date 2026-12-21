---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: Roll back to here and Fork actions in the assistant action row

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## What is missing

Spec question Q2 (`workdocs/ai/specs/features/.history/conversation-body-parity/plan.md:235`,
`:256`): the assistant action row offers copy only in that delivery
(`src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts:45`, copy, vote,
edit, delete). The server side exists: `POST /sessions/:id/rewind` (rewind plugin,
`plugins/rewind/src/backend/http/RewindController.ts:127`, `:146`); session forks live in
`src/core/session/`.

## Suggested start

Frontend, after the owner answers Q2: add the two actions (library buttons, i18n), "Roll back to
here" rewinds to the next user message, "Fork" opens the forked session. Check the fork HTTP route
exists before building; if not, it is an API ticket.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
