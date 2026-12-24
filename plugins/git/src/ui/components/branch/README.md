# DcfHarnessGitBranchComponent

`ngx-decaf-harness-git-branch`: the git branch selector of the Workspace chat footer and its four panels.
It draws nothing outside a repository and while the status is loading.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `workspaceId` | input | Workspace whose repository is read |
| `apiBaseUrl`, `apiToken` | input | Server address and bearer token of the default `GitClient` |
| `transport` | input | Transport override (tests); otherwise `GIT_TRANSPORT` or a `GitClient` |

It injects `GIT_HOST` optionally: `openSessionAt` registers a created worktree and starts a session
in it; when it is absent or fails the worktree is removed again.

The trigger and the popover look like the panel of the model selector of the chat; their classes are in `theme.ts`. The popover lists local branches with the current one checked, the uncommitted count in a neutral badge and
the four actions: create and switch to a new branch, Git graph, start a new session in a worktree and
manage worktrees. The create-branch, create-worktree, Git graph and worktree-manager dialogs are
content of `DcfHarnessModalComponent`; Escape leaves the graph and the worktree manager open.
