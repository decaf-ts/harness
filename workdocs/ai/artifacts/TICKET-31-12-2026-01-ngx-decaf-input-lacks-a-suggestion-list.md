---
author: harness/implementer
session: not available
date: 2026-12-31
---

# TICKET: `ngx-decaf-input` has no suggestion list for typed values

Found: 2026-12-31 while fixing the review of board-columns slice 7. The
status mapping of Settings > Board sources offers the statuses seen by the
server (`BoardSourceSettingsView.statuses`) beside the new-status input
(`plugins/board/src/ui/components/sources/sources.component.html`) only as
buttons that fill the input. `ngx-decaf-input` (`@decaf-ts/for-angular`,
`src/lib/components/form-elements/input-field/`) has no `list`, `datalist` or
suggestion input, so a value the person types cannot get the browser list of
known statuses, and the user can type a name that differs in case from the
server's.

Wanted: an optional suggestions input on `ngx-decaf-input` (for example a list
of strings rendered as a `<datalist>` bound to the native input, or a
combobox-like hint list with keyboard support). The board source status input
then passes `source.statuses` and drops its row of buttons.

Closing: The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a
team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
