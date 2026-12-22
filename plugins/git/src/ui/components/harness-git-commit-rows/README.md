# DcfHarnessGitCommitRowsComponent

`ngx-decaf-harness-git-commit-rows`: commits of a graph page, each with its rails, short hash,
subject, refs, author and age. Used by the changes tab and by the graph panel.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `entries` | input | `GitGraphEntry[]`, children before parents |
| `currentBranch` | input | ref marked as checked out when the commit carries HEAD |
| `selected` | input | full hash of the pressed row |
| `label` | input | accessible name of the list |
| `pick` | output | the commit pressed |

It loads nothing and keeps no state. Spec: the graph cases of the changes component spec.
