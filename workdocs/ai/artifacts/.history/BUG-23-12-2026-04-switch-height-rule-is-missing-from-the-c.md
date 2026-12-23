---
author: claude/claude-opus-5-6
session: b428aa16-6a14-42ea-acb3-7f8855c569de
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "5fb55c04-aa97-41a1-94a5-b1443821d8ba"
resolved_at: "2026-12-23"
resolution: "fixed"
---

# The compiled stylesheet has no height rule for the library switch

## Context

Found on 2026-12-22 while moving the registration of the git screens into the git plugin (`DECAF-895`), in the jest run before any edit.

## Symptom

`tests/unit/frontend/harness-ui/checkbox-switch-css.test.ts:25`, "sizes the library switch below the field height, from one
rule": the rule of `ngx-decaf-checkbox label:has(> input[role="switch"])` holds only the layout (`display`, `width`,
`flex-direction`, ...) and not `--dcf-control-height: 1.5rem`.

Reproduce: `npx jest --modulePathIgnorePatterns "/.claude/" --testPathPatterns checkbox-switch-css`.

## Where to start

Find whether the height was dropped on purpose (`git log -S"--dcf-control-height" -- src/ui/harness/styles src/frontend/src`).
Then either put it back in the rule that lays the switch out, or remove the case.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
