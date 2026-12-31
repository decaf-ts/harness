# DcfHarnessGitDiffComponent

`ngx-decaf-harness-git-diff`: the diff of one change. With `target` it is the resizable preview at
the bottom of the changes tab; with `diff` it is the diff tab of the lower pane.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `workspaceId`, `workspacePath` | input | workspace of the change |
| `target` | input | a git change or a session operation to preview |
| `diff` | input | the change of a diff tab; plain data, kept with the tab |
| `embedded` | input | draws one file inline in the Changes panel (no header or resize handle): path, staged/base/commit/untracked, sideBySide, wrap, reload key, comments |
| `hideWhitespace` | input | reads diffs with `whitespace=ignore` |
| `bare` | input | draws a session operation preview without resize handle |
| `find` | input | case-insensitive query whose matching runs get the `findMatch` highlight |
| `height` | model | preview height, 140 px to 70 % of the window, 24 px by arrow key |
| `transport`, `apiBaseUrl`, `apiToken` | input | server access |
| `closeEvent`, `heightEvent` | output | close asked; height settled |
| `statsEvent` | output | added/removed totals of the embedded file, so its outer row can show them |

The line comment draft is bound two-way through the comment box's `text` model; switching the
anchor line clears it, extending a range keeps it.

Contracts:

- Opening a tab or splitting the panel happens only by the arrow, through `GIT_HOST.openDiff`.
- Embedded mode has no per-file header (the file row above shows the name, status word, totals and
  rename origin) and its file is forced open; the standalone preview, diff tab and session
  operation keep their header, and the toggle for a diff with several files. Embedded mode draws
  both line numbers, folds (first fold up arrow, last down arrow, a fold
  between hunks both; arrow reveals 20 lines on that side, text reveals all; lines are materialised
  from both sides only when a fold is revealed), a 3 px gutter bar on changed lines and one line
  comment box (`commentFooter`, `activeLine`) when `comments !== false`. `closeFooter` refocuses
  the line's `+` button. Shift+click or Shift+Enter/Shift+Space on another line of the same side
  extends the box to a contiguous range ("Lines n–m"; removed and added lines never share a range,
  a shift-click on the other side starts a single-line selection there). A line number marks its line
  without opening the box (Shift on another line number marks the range above or below; Escape clears
  it); `+` on a marked line then opens the box already showing "Lines n–m". Send submits `` `path` line n: text ``,
  `` `path` lines n-m: text `` or `` `path`: text `` through `DcfHarnessComposerInsertService.submit`; the pencil
  adds the comment to `DcfHarnessGitCommentsService` (composer chip).
- Embedded state lives outside the row (`helpers/diff-state.ts`, `DcfHarnessGitDiffStateStore`,
  one store per Changes panel, keyed by file and reload key): the loaded patch, folds, show-all-rows,
  open line comment with its range and its typed text, and the marked lines (`markAnchor`/`markEnd`)
  come back unchanged when the row scrolls out
  of the window and enters it again, with no second diff read while the reload key is the same.
  Nothing stale is kept: the panel drops a path's state when it leaves the file list and drops all
  state on a branch or HEAD change, and the reload key includes the checkout identity.
- Source files start open; tests, documents and generated files closed.
- An empty asked side shows the other; an untracked file shows as added; a fold whose sides cannot
  be read says so.
- Operations mask secrets until the user turns it off; the server keeps the choice (`GitSettings.redactDiff`) and
  secrets stay hidden while it cannot be read.
- The HTML frame keeps its static `sandbox` attribute; never bind it.

Icon-only buttons (refresh, open in tab, close, fold arrows) name themselves with the kit tooltip
`[ngx-decaf-tooltip]` and keep their `aria-label`; no native `title` is used.

Spec: `diff.component.spec.ts`.
