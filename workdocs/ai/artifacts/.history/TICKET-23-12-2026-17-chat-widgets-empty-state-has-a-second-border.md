---
author: claude/sonnet-5.6
session: unknown
date: 2026-12-23
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "obsolete"
---

# Empty states of the unmounted chat widgets draw a second border

## Context

Found while removing the double border of the empty states of the plugin screens. `chat-telemetry` and
`chat-approval` were fixed; the widgets below were left, as no screen of the application mounts them today.

## What is missing

Under `src/ui/agent/components/`, these draw `ngx-decaf-empty-state`, which has a card of its own, inside a
bordered root: `chat-workflow-status`, `chat-tool-orders`, `chat-attachment-part`, `chat-artifact`,
`chat-artifact-document`, `chat-artifact-editor`, `chat-artifact-console`.

## Suggested fix

Pass `border-0! bg-transparent! shadow-none!` through the `className` of the empty state, as
`chat-progress/theme.ts` does.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.
