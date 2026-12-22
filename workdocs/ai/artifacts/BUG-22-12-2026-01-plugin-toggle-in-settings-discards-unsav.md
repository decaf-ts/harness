---
author: claude-code/opus-5.6
session: planner of BUG-21-12-2026-16
date: 2026-12-21
---

# BUG: toggling a plugin in its settings form discards unsaved edits

## Found while

Fixing `BUG-21-12-2026-16-settings-form-is-recreated-after-save.md`. Same symptom family, another
path: this one does not go through the save.

## Symptom

In a settings section whose model has an `enabled` field and whose plugin is installed (`files`),
type in another field and, without saving, switch the plugin on or off. The form is rebuilt from the
last loaded values and the typed text is lost. A failed toggle does the same.

## Evidence

- `MainComponent.applyPluginEnabled`
  (`src/frontend/src/app/components/main/main.component.ts`) republishes the plugin status on success
  and bumps `modelRevision` on failure. Both make `renderModel` build a new instance, and the
  renderer destroys the form for every new `model` reference.
- `main.component.spec.ts`, "keeps the submitted values in the form a toggle rebuilds when the
  refresh failed", asserts that the input element after a failed toggle is a new one. The loss of
  unsaved text follows from that; it was not run in the browser.

## Expected

The toggle changes only the `enabled` control; the other fields keep what the user typed.

## Suggested fix

Set the `enabled` control on the mounted form (the `fieldControl` helper already reaches it) instead
of handing the renderer a new model.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
