---
author: claude-code/claude-sonnet-5-6
session: 1eb57f82-e0b6-44df-9bb9-3a4a6fa4f531
date: 2026-12-26
status: open
resolved_by: "claude-code/claude-sonnet-5-6"
resolved_session: "1eb57f82-e0b6-44df-9bb9-3a4a6fa4f531"
resolved_at: "2026-12-26"
resolution: "fixed"
---

# Bug: screens ask for texts that no catalogue has

- **Date**: 2026-12-26
- **Severity**: low
- **Found while**: collecting the keys of our screens for `tests/unit/structure/own-texts.test.ts`

## Symptom

These keys are asked for and are neither in our catalogues nor in the one of `@decaf-ts/for-angular`. By reading the code, the screen
shows the key (or the fallback written in the template).

- `harness.approvals.errors.expired`, `harness.approvals.errors.unauthorized`: `src/frontend/src/app/utils/errors.ts`
- `rewind.confirm.running.label`, `rewind.confirm.running.value`: `src/ui/harness/chat/harness-rewind-confirm/`
- `harness.sessionPanel.activities`, `harness.sessionPanel.activityStatus.*`: `src/ui/harness/chat/session-activities/` (English fallback in pt too)

## Proposed fix

Write the texts in en and pt, then take the keys out of `NO_TEXT` in `tests/unit/structure/own-texts.test.ts`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
