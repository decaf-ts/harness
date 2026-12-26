---
author: claude/opus-5.5
session: new-workspace-dialog extraction, 2026-12-21
date: 2026-12-21
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: TICKET-25-12-2026-08-classes-given-to-a-field-also-style-its.md"
---

# ngx-decaf-select applies className to its internal label

Found on 2026-12-21 when the owner reported the "Project" label of the New workspace dialog drawn inside a bordered box.

## Missing

`ngx-decaf-select` forwards its `className` both to the trigger and to the `ngx-decaf-label` it renders for `[label]`
(library `src/lib/components/form-elements/select/select.component.html`, the three `ngx-decaf-label ... [className]="className()"`
blocks around lines 192-217 and 300-306). A consumer cannot style the trigger without styling the label. Workaround in
`src/ui/harness/workspaces/harness-new-workspace-dialog/`: no `className` on the select (README Gotchas).

## Suggested fix

Add a separate `labelClassName` input (or stop forwarding `className` to the label) in `@decaf-ts/for-angular`, and
note it in the select README.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
