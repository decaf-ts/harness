---
author: claude/claude-opus-5-6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# Harness modal resize has no keyboard way

Found on 2026-12-21 while building the `harness-modal` spec (slice S3, commit 26ca189).

## Missing

`ngx-decaf-harness-modal` with `[resizable]="true"` can only be resized with a pointer drag
(`src/ui/harness/modal/harness-modal/harness-modal.component.html`, `modal-resize-handle`). The
handle is `aria-hidden` and not focusable, so a keyboard user cannot reach it. This matters for
WCAG 2.2 AA 2.1.1 (keyboard) and 2.5.7 (dragging movements).

## What stands in its place

The approved plan (criteria 25 to 27) asks for the pointer drag only. A caller that also sets
`[fullscreenToggle]="true"` gives keyboard users one larger size, not a free one. Nothing is blocked.

## Suggested fix

Amend the plan first: the handle becomes a focusable control with a translated name, and the arrow
keys change `draggedSize` in steps through `resizeModal` (`modal-resize.ts`), which already clamps.
Add its keys to `en.json` and `pt.json`, and count it in the focus trap.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
