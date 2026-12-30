# DcfHarnessGitCommentBoxComponent

`ngx-decaf-harness-git-comment-box`: the box opened under a diff line to tell the agent what to change.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `line` | input | one-based line number; absent for a comment on the whole file |
| `lineEnd` | input | last line of a range on the same side, shown as "Lines {from}–{to}"; omitted or equal to `line` for one line |
| `file` | input | file path used in the label of a file comment ("File {path}") |
| `removed` | input | line belongs to the removed side; label reads "Line n (removed)" or "Lines n–m (removed)" |
| `sendDisabled` | input | no chat can take the message; Send is disabled with title "No conversation on screen" |
| `text` | model | typed text; a two-way binding keeps the draft outside a windowed row and brings it back with the box |
| `sendEvent` | output | trimmed text, Enter or Send arrow |
| `addEvent` | output | trimmed text from the pencil ("Add to next message") |
| `closeEvent` | output | Escape, box asks to close and clears its text |

The textarea takes focus when the box renders empty; a box brought back with a draft does not steal
focus. Enter sends (when text exists and send is allowed),
Shift+Enter inserts a newline, Escape closes and drops the text. Both actions stay disabled while
the trimmed text is empty; `sendDisabled` also disables Send with its title, not the pencil.
Theme classes live in `theme.ts`. The action icons come from the library sprite (`pencil`,
`arrow-up`); `plugins/git/src/ui/helpers/icons.spec.ts` proves every static icon of the Git panel
exists in `icons-sprites.svg`.

Spec: `comment-box.component.spec.ts`.
