---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: record tool schemas and the final request in the session log

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## What is missing

The event type `request/header` is registered (`src/shared/session/models.ts:328-330`, "The request
epoch header snapshot") and folded by the token projection (`src/shared/session/projections.ts:395`),
but no producer appends it: `grep -rn "request/header" src/core src/server plugins --include=*.ts`
outside tests finds no emitter. The tool schemas and the final assembled request (system prompt,
messages, tools) sent to the provider are not recorded.

## Blocked by its absence

The per-turn timer panel (`TICKET-21-12-2026-05`) needs the inputs and prompts used before the response;
token accounting has no request header to fold; debugging a turn means re-deriving the prompt.

## Suggested start

API. Append `request/header` (and, if needed, a bounded `request/context`) from the agent loop just
before each provider call, with the tool schema list and a redacted, size-bounded request snapshot
(no keys, no secrets; cap or hash large bodies). Keep the log append-only. Proof: a real turn's
`GET /sessions/:id/events` contains one header per provider call; the projection fold picks it up.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
