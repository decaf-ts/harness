---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: TICKET-25-12-2026-02-input-without-a-pattern-renders-an-empty.md"
---

# `ngx-decaf-input` renders `pattern=""`, which rejects every typed value

Found on 2026-12-21 during BUG-22-12-2026-11. Belongs to `@decaf-ts/for-angular`, read-only from here.

With no `pattern` input, the component still renders the attribute empty. Chromium then marks any typed value as
invalid ("Please match the requested format.") and a form with native validation never submits.
Proof: `workdocs/ai/tasks/BUG-22-12-2026-11-src-ui-specs-fail-once-included-in-the-f/evidence/empty-pattern.txt`.
`min`, `max` and `step` are rendered as `"null"` in the same element.

The harness works around it with `novalidate` on its forms (`3a274af`), guarded by
`tests/unit/frontend/harness-ui/forms-novalidate.test.ts`.

Suggested fix, in the library: bind `[attr.pattern]="pattern() ?? null"`, and the same for `min`, `max` and `step`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
