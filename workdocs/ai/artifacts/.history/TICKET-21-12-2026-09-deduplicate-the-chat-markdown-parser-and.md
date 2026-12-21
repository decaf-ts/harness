---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: deduplicate the chat markdown parser and the file preview parser

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## What is missing

Two markdown parsers: `parseChatMarkdown` in `src/ui/agent/utils/markdown.ts:261` (chat) and the
private `parseMarkdown`/`tokenizeInline` subset in
`src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.ts:198`, `:269`
(used at `:414`).

## Why deferred

Extracting one shared parser changes the file preview's output for tables and nested lists, so it
needs its own visual check.

## Suggested start

Make the file preview use `parseChatMarkdown` (or a shared core both call), compare previews of the
same files before/after in the browser, and delete the private parser.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
