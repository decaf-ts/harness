---
author: claude-code/glm-5.3-flash
session: usage-and-claude-cli-closing
date: 2026-12-23
priority: low
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# CLIs tab: dead placeholder keys and quota rows that outlive the switch

Found on 2026-12-23 during the closing pass of the `claude-cli-provider` spec, from REVIEW-J notes
N1 and N2. Not started: the closing pass only files it.

Update of 2026-12-23: item 1 is done, the two keys were removed. Item 2 is open.

## What is missing

Two small gaps of the CLIs tab UI (`plugins/providers/src/ui`):

1. The i18n keys `harness.ai.cli.mcpPlaceholder` and `harness.ai.cli.environmentPlaceholder` are
   dead: nothing binds a placeholder to the two text areas (the model declares `type: "textarea"`
   with no placeholder), so the line format reaches the user only through the error messages
   (`mcpLine`, `variableLine`). Flagged decision 3 of REPORT-J says "The format is in the
   placeholder only" — either bind the placeholders (the settings item would need the input) or
   drop the keys and fix the decision's wording.
2. The quota rows and model switches of a CLI stay drawn when the switch turns it off; only a
   refresh or another load clears them (the re-read key omits `view.on`). No AC is violated and a
   quota refresh while off shows the server's reason; a one-word addition to the key would do.

## What stands in its place

The error messages carry the format; the stale rows carry the last known state.

## Where to start

The tab's i18n JSON files and the quota/model re-read key in the tab component.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
