---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: queued composer messages are lost on reload

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## What is missing

Messages typed while a turn runs are queued only in client memory:
`src/ui/harness/workspaces/workspace.service.ts:229-230` (`readonly queued = signal<...>([])`,
"flushed one by one when it goes idle"), cleared at `:402`; the composer emits them
(`src/ui/agent/components/chat-composer/chat-composer.component.ts:54`, `:177-180`). Nothing persists
them; a reload while a turn runs loses them.

## Suggested start

Decide client persistence (session-scoped storage keyed by session id, restored on open) or a
server-side queue (API, reflected in the event log). Client storage is the small fix; a server queue
also survives other devices. Owner decides.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
