---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: approval dock in the workspace chat (spec slice S6, not implemented)

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## What is missing

`workdocs/ai/specs/features/.history/conversation-body-parity/plan.md:206` (S6, AC 47-49, checks
C49-C51) was left out of that round (`REPORT.md:131`). A `chat-approval` component exists in
`src/ui/agent/components/chat-approval/`, but nothing in `src/ui/harness` or `src/frontend/src`
renders an approval dock (`grep -rni "approval.dock\|ApprovalDock"` finds nothing). Tool approvals
and user questions come from the terminal plugin's interactions (`plugins/terminal`).

## Blocked by its absence

Tools that need approval, and user questions, cannot be answered from the workspace chat.

## Suggested start

Spec route from the archived S6 criteria: wire the terminal plugin's pending interactions to a dock
above the composer, reusing `chat-approval`. Related: `TICKET-20-12-2026-03` (composer approval mode
must reach the server).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
