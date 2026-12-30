---
author: claude/sonnet-5.6
session: f0e51d43-be76-43da-ade1-bf5dc919d27d
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: BUG-25-12-2026-04-checkbox-partial-state-looks-unchecked.md"
---

# Library checkbox partial state has no fill

**Context:** UI fixes on settings screens. The owner asked to remove the local checkbox recolour
rule from `src/frontend/src/global.scss`, so checkboxes are pure library style.

**Symptom:** from reading the library CSS (not seen on screen), the `indeterminate` state draws a
white dash on a box with no fill. On the light theme the partial "select all" of the knowledge base
selector looks the same as unchecked. The white check mark may also be faint on the pale dark-theme
primary; the owner accepted that part. Same symptom as BUG-22-12-2026-04.

**Suggested fix:** give the partial state a fill in `@decaf-ts/for-angular`. Do not add a local
override here without the owner's approval.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
