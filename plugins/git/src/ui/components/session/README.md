# DcfHarnessGitSessionComponent

`ngx-decaf-harness-git-session`: the file operations of the session, grouped by file, newest first,
with the filters All, Write, Edit and Read.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `operations` | input | `GitFileOp[]` from `fileOperations` |
| `failed` | input | nothing could be read |
| `selected` | input | id of the previewed operation |
| `pick` | output | the operation pressed |

It reads nothing: the changes tab owns the history poll. Spec: `session.component.spec.ts`.
