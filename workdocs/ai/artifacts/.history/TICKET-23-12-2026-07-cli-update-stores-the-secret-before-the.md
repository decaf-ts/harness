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

# `CliService.update` stores a new secret before the row write

Found on 2026-12-23 during the closing pass of the `claude-cli-provider` spec, from REVIEW-E note 3.
Not started: the closing pass only files it.

## What is missing

In `plugins/providers/src/cli/backend/services/CliService.ts`, `update` stores a new secret before
the row write. A write failure after `variablesOf` succeeded would leave a stored secret whose
variable is not in the row (the `dropped` cleanup runs only after a successful save). The window is
narrow — everything is validated before the store — and the next save or removal cleans it, but the
order can be inverted: write the row first, store the secret second, with the variable list the row
now names.

## What stands in its place

The next save or removal removes the orphaned secret; no request sees it.

## Where to start

The write ordering at the end of `update` in `CliService.ts`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
