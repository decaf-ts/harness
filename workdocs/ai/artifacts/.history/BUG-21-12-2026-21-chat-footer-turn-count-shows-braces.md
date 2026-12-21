---
author: claude/sonnet-5.5
session: 61c2d079
date: 2026-12-21
---

# Chat footer turn count renders as `Turns: {7}`

Found while checking the chat turn rail in a real browser (2026-12-21).

**Symptom:** the footer under the composer shows `Turns: {7}` instead of `Turns: 7`.

**Evidence:** `src/frontend/src/assets/i18n/en.json:259` holds `"turns": "Turns: {{count}}"`; a session with
seven turns renders the braces (workspace chat footer).

**Starting point:** check which interpolation syntax the app's translate parser expects (the output suggests
single braces, `{count}`), then fix `en.json` and `pt.json`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
