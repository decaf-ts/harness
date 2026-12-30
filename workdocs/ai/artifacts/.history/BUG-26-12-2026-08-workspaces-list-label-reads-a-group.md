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

# Bug: the label of the workspaces list reads a group of texts

- **Date**: 2026-12-26
- **Severity**: low (accessibility)
- **Found while**: moving our texts out of the library catalogue

## Symptom

`src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.html` sets `aria-label` to
`'harness.workspaces.list' | translate`. In our catalogue that key is a group, which wins over the string of the library, so the label
is not a text. By reading the code; not checked in the browser.

## Proposed fix

A key of its own for the label (`harness.workspaces.list.aria`, "Workspaces"). Check `harness.workspaces.files`, used the same way
on the next pane: the files plugin has a group of that name.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
