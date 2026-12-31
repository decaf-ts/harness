# DcfHarnessGitFileRowComponent

`ngx-decaf-harness-git-file-row`: header row of one file in the Changes diff list.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `file` | input (required) | `GitPanelFile`: path, optional `from` (old path of a rename), letter, counts, `untracked`, signature |
| `open` | input | whether the diff of this file is expanded (chevron and `aria-expanded`) |
| `viewed` | input | viewed mark; row dims and the viewed control is pressed |
| `active` | input | current row (marked after file list or Go to file) |
| `canOpen` | input | draws the Open file arrow; false outside the workspace or without the files host |
| `toggle` | output | chevron or name pressed |
| `commentRequest` | output | "Add comment" button pressed: the panel opens the comment box for the whole file |
| `viewedChange` | output | next viewed state, `true` or `false` |
| `openFile` | output | Open file arrow pressed |
| `menuRequest` | output | menu point from the `⋯` button, `contextmenu` or `Shift+F10` |

The row shows chevron, type icon, middle-truncated name with the folder beside it (hidden below
390 px), the rename origin `← old path` when `file.from` is set, the status word (`Added`,
`Deleted`, `Renamed`; a plain letter for any other non-modified status; hidden for modified),
locale counts (`+n −m`) or "binary", then Add comment, viewed, Open (when `canOpen`, disabled for
a deleted file) and more. Added and untracked names are green, deleted and conflicts red, others
foreground. The row has no divider border (a flat list, like Claude Code's): it highlights with the
interactive-hover token on hover and while any control of the row has focus, and the focus outline
of the controls stays visible. Every icon-only control (chevron, comment, viewed, open, menu) and the name button show the
kit tooltip `[ngx-decaf-tooltip]` with the full path (or `old → new` for a rename), so a narrow panel
with the folder hidden still identifies each row; no element of the row carries a native `title`, so
no native tooltip shows over the kit one. Theme classes live in `theme.ts`.

Spec: `file-row.component.spec.ts`.
