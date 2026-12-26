---
author: claude-code/claude-sonnet-5-6
session: 5371d145-c3da-440b-a723-f1d1771b0b40
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: the `@` file picker never navigates into a folder on double click

- Found during: writing the spec of the picker (`workdocs/ai/specs/features/plugin-structure`, slice S10, criterion 47).
- Status: open, reproduced in jsdom with the full event sequence; not tried in a browser.

## Symptom

A double click on a folder row accepts the folder (`pick` once) and `navigate` is never emitted, although the
component's README says a row `dblclick` navigates.

Reproduce: mount `DcfHarnessChatAtFilePickerComponent` with one `dir` candidate and dispatch `mousedown`,
`mouseup`, `click`, `mousedown`, `mouseup`, `click`, `dblclick` on the row. Result: `pick` 1, `navigate` 0.

## Cause

`plugins/chat/src/ui/components/at-file-picker/at-file-picker.component.ts`: the first `click` calls `choose`, which
sets `leaving`. `navigateCandidate` returns while `leaving` is true, and the template removes the panel as well.

## Suggested fix

Decide what a single click on a folder does (navigate, or wait for the double-click interval before accepting).
`ArrowRight` (`navigateActive`) works today. Read `plugins/chat/src/ui/components/chat/` for how the host takes
`pick` of a folder.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
