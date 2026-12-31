# DcfHarnessGitArtifactDiffComponent

`ngx-decaf-harness-git-artifact-diff`: a text diff, or one hunk of it, inline, with the line numbers of both sides.
The git diff component draws one per hunk and gives the coloured text of each line through `lineTemplate`; the
gen-ui `diff` block draws one per file with `showHeader`.

| Input | Meaning |
|:--|:--|
| `previous`, `current` | the two texts, or their lines (which tell one empty line from none) |
| `previousStart`, `currentStart` | number of the first line of each |
| `lineTemplate` | optional (plain text without it); gets the line as `$implicit` and its `side` |
| `showHeader` | header with the added and removed counts; two equal texts show a notice instead |
| `sideBySide` | two columns, previous left and current right, filler rows where one side has none (default off, inline as before) |
| `wrap` | wraps long lines (default on); off scrolls the lines sideways |
| `gutterBar` | 3 px bar at the left of added and removed lines |
| `lineAction` | accessible name and tooltip of the round `+` shown on each hovered or focused line; absent, no `+` is drawn |
| `lineFooter` | template drawn under the line whose `+` was pressed; gets the line (`$implicit`), its `side`, its `key`, its `range` (`{ side, from, to }`) and `close`. Its presence turns line numbers into controls and enables marks |
| `activeLine` | two-way model of the key (`<side>:<number>`) of the anchor line whose footer is open, or `null` |
| `rangeEnd` | two-way model of the key (`<side>:<number>`) of the last line of the range on the anchor's side, or `null` for one line |
| `markAnchor`, `markEnd` | two-way models of the marked lines (`markAnchor` the first key, `markEnd` the last on its side or `null` for one line), so a host that remounts the diff can keep the mark; marks are shown while no footer is open |
| `lineActionEvent` | output with `{ key, side, line }` when a `+` opens a new footer |
| `theme` | class slots merged over `artifactDiffTheme` |
| `className` | classes joined to the root |

Contracts (do not regress):

- Without `showHeader`, equal texts still draw their lines.
- Each added or removed line says so to a screen reader. The texts are the `component.agent.artifact_diff` keys of
  the application catalogue (`en.json`, `pt.json`).
- Over 250,000 cells the comparison is skipped and the whole block is shown as replaced.
- Without `sideBySide`, `gutterBar`, `lineAction` and `lineFooter` the markup and classes are those of the inline block as before; `wrap` off only adds the sideways scroll.
- Shift+click on another line action, or Shift+Enter/Shift+Space on the focused action, extends the open footer to a contiguous range on the anchor's side (`activeLine` stays the anchor, `rangeEnd` the last line). Lines in the range carry `data-line-selected="true"` and the `lineRange` ring. A shift-click on the other side (removed vs added) starts a new single-line selection there. Clicking the anchor closes; clicking another line without Shift opens one line there.

- Line numbers (marking): with `lineFooter` set, each line number is a button with an accessible
  name ("Mark line {n}", key `component.agent.artifact_diff.mark_line`) and `aria-pressed` while
  marked. Clicking a line number marks that line without opening the footer; Shift+click (or
  Shift+Enter / Shift+Space) on another line number on the same side marks the range above or below,
  and a shift-click on the other side starts a new single-line mark there. Enter or Space marks the
  focused line; Escape clears the mark. Marked lines carry `data-line-selected="true"` and the
  `lineRange` ring (brand token, visible in light and dark). Pressing `+` on a line inside the mark
  opens the footer for the marked range: `activeLine` becomes the anchor and `rangeEnd` the last line,
  so the footer shows "Lines n–m". The `+` with Shift on another `+` keeps working as before. Without
  `lineFooter` line numbers are plain spans and nothing changes.

Spec: `artifact-diff.component.spec.ts`.
