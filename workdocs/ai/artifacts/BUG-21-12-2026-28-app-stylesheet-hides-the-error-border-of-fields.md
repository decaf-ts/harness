---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The app stylesheet hides the error border of invalid fields

## Context

Found on 2026-12-21 in the live walk of `workdocs/ai/specs/features/harness-path-input`. The new
workspace dialog has the same field.

## Symptom

An `ngx-decaf-input` with `[error]="true"` carries `border-error-500`, but its computed border is
`oklch(0 0 0 / 0.08)`, the same as a valid field. Only the message next to it shows the error.

## Cause

`src/frontend/src/global.scss`, rule `input.border:not([type="checkbox"], [type="radio"])` (near line
388), sets `border-color` for every field. The rule is unlayered, so it wins over the Tailwind utility.
Only its nested focus rule excludes `border-error` and `border-success`.

## Where to start

Apply the same exclusion to the resting `border-color`, and check the dark palette.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
