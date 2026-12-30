---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# TICKET: active goals never start their rounds

Found on 2026-12-21 while planning `workdocs/ai/specs/features/commands-parity`, whose `/goal <objective>`
creates a goal from the chat.

## What is missing

Nothing calls `GoalRoundDriverService.run` (`src/core/goal/GoalRoundDriverService.ts`). It is initialized by
`src/plugins/builtin/base.bundle.ts` (`harness-goal-round-driver`) and never run: a search of `src` and
`plugins/*/src` finds no caller, and `GoalService.nextRound` is called only by that driver.

## What stands in its place

`GoalService.create` stores the goal as `active` and `armed`, and the model can read it through the goal tools
in a turn the user starts. No turn starts by itself. In dsh an armed goal continues round by round until it
ends or reaches its cap.

## What is blocked

`/goal <objective>` and `/goal resume` will record the goal and show its state, but the agent does not work on
it until the user sends a message.

## Where to start

Decide what starts the driver (the end of a turn, or a goal change on an idle session), one driver per
session, and what stops it: a stopped turn, `/goal pause`, a server restart, and the budget hard stop.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
