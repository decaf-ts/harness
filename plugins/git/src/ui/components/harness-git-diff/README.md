# DcfHarnessGitDiffComponent

`ngx-decaf-harness-git-diff`: the diff of one change. With `target` it is the resizable preview at
the bottom of the changes tab; with `diff` it is the diff tab of the lower pane.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `workspaceId`, `workspacePath` | input | workspace of the change |
| `target` | input | a git change or a session operation to preview |
| `diff` | input | the change of a diff tab; plain data, kept with the tab |
| `height` | model | preview height, 140 px to 70 % of the window, 24 px by arrow key |
| `transport`, `apiBaseUrl`, `apiToken` | input | server access |
| `closeEvent`, `heightEvent` | output | close asked; height settled |

Contracts:

- Opening a tab or splitting the panel happens only by the arrow, through `GIT_HOST.openDiff`.
- Source files start open; tests, documents and generated files closed.
- An empty asked side shows the other; an untracked file shows as added; a fold whose sides cannot
  be read says so.
- Operations mask secrets until the user turns it off; the server keeps the choice (`GitSettings.redactDiff`) and
  secrets stay hidden while it cannot be read.
- The HTML frame keeps its static `sandbox` attribute; never bind it.

Spec: `harness-git-diff.component.spec.ts`.
