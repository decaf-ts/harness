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

# The usage UI helpers have no standalone specs

Found on 2026-12-23 during the closing pass of the `usage-accounts` spec, from the REVIEW-A notes.
Not started: the closing pass only files it.

## What is missing

The helpers of `plugins/usage/src/ui/helpers/` (`charts.ts`, `export.ts`, and the rest) have no
standalone specs. The guide suggested "tested alone"; the checks bind and do not require it, and
the rendered-output tests exercise them indirectly. A standalone spec for `charts.ts` and
`export.ts` would be cheap and would pin the CSV formula-neutralization and the chart scales
independently of a rendered page.

## What stands in its place

C36/C39/C51 of the usage-accounts spec exercise them through rendered output.

## Where to start

`plugins/usage/src/ui/helpers/`, beside the existing specs of the plugin's components.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
