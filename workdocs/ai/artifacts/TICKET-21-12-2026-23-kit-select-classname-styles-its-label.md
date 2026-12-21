---
author: claude/opus-5.5
session: new-workspace-dialog extraction, 2026-12-21
date: 2026-12-21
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
