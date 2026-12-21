---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: per-turn timer and its panel (spec slices S3a and S3b, not implemented)

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## What is missing

Specified in `workdocs/ai/specs/features/.history/conversation-body-parity/plan.md` (S3 at `:154`,
AC 18-34, 47-51) and left out of that round by the owner's scope override
(`.../conversation-body-parity/REPORT.md:83`, `:128-133`):

- S3a: `projectSessionTurns` in `src/shared/session/projections.ts` (absent: `grep -rn
  projectSessionTurns src plugins` finds nothing); a durable failed `turn/end` (closes
  `BUG-08-12-2026-04`); `ts` on live frames.
- S3b: `chat-telemetry` `variant="turn"`, the timer and the panel, the error/retry block.

## Open decision (owner)

Placement: A = "Completed in 12s" line below the user prompt and above the divider (upstream `dsh`
and the spec); B = duration chip in the assistant action row on hover.

## Blocked by its absence

No turn duration, no failed-turn record on reopen, no panel of inputs/prompts (also needs
`TICKET-21-12-2026-04`).

## Suggested start

Spec route: resume from the archived plan/checks (AC and checks C19-C34, C57, C58 listed in the
REPORT), S3a (shared + API) before S3b (frontend).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
