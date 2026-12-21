---
author: claude/opus-5.5
session: not available
date: 2026-12-21
---

# BUG: gen-ui table rows have no hover background in either palette

## Found while

Implementer run of `BUG-21-12-2026-02` (chat renders gen-ui from `src/ui/gen-ui`), worktree branch
`task/genui-2f58d598`, 2026-12-21: the bug's suggested fix asks to verify in the browser that
"table rows hover, in both palettes". After switching the chat to `@harness/gen-ui`, measured row
hover background is transparent in light and dark.

## Symptom

Hovering a table row inside a rendered gen-ui block changes nothing; row and cell background stay
transparent in both light and dark palettes.

## Evidence

- `workdocs/ai/tasks/BUG-21-12-2026-02-chat-renders-gen-ui-from-the-stale-libra/evidence/after-palette.txt`:
  `{"hoverLightRowBg":"rgba(0, 0, 0, 0)","hoverLightTdBg":"rgba(0, 0, 0, 0)","hoverMatched":true}`
  and the same for dark (`hoverDarkRowBg` / `hoverDarkTdBg`, `hoverMatched: true`).
- `src/ui/gen-ui/components/genui-node/theme.ts:397-398` (`TABLE_CELL_BASE`) and `:545-553`
  have no `hover:` utility; `src/ui/gen-ui/components/genui-node/genui-node.component.html:274-277`
  renders `<tr>` and `<td>` without a hover class.

## Suggested fix

Add a token-based row hover utility (light and dark pair) to the gen-ui table row/cell theme, e.g.
a `hover:bg-gray-50 dark:hover:bg-white/5` on the row/cells, and re-measure the hover background in
both palettes.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
