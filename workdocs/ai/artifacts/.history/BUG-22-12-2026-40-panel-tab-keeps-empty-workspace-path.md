---
author: claude/claude-sonnet-5-6
session: git-changes-lane-implementer
date: 2026-12-22
---

# BUG: a right panel tab keeps an empty workspace path

## Symptom

A tab of the right panel created while the workspaces are still loading (the launcher tab of a page
load, then an entry opened in it) keeps `workspacePath: ""`. Every entry that lists
`workspacePath` in `hostInputs` receives the empty string for the life of the tab. In the changes
tab of the git plugin, the file menu has no "Open editor" item.

## Reproduce

Open `/workspace/<id>` with a cold load, open the Changes card in the launcher tab, right click a
changed file. Close the tab and open the card again: the item is there.

## Cause

`contextOf()` in `src/ui/harness/right-panel/harness-right-panel/harness-right-panel.component.ts`
stores `this.page.activeWorkspace()?.path ?? ""` with the tab, and `inputsFor` prefers the stored
context when it has a `workspaceId`.

## Starting point

Fall back to the live path when the stored one is empty. The right panel was left for last by the
owner; it was not changed here.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
