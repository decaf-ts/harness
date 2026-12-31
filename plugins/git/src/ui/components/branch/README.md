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
The graph dialog draws the shared `ngx-decaf-harness-git-graph` table read-only (`toolbar` and
`actions` off): rows show details but offer no row actions. The list is infinite: the graph asks
the next 100 commits (`GRAPH_STEP`) when the modal body scrolls near its bottom or the first page
does not fill it, capped at `GRAPH_MAX` (1000, the backend limit); Retry after a failed first page
asks `GRAPH_INITIAL` (200). The modal is `xlarge`. There is no Load more button and no footer.

It follows its workspace through `HARNESS_UPDATES.observe(GIT_WORKSPACE_UPDATES, workspaceId, ...)` and reads
the status and branches again when told, on window focus (at most once per 5 s) and at start. A change of
workspace observes the new workspace before leaving the old one; destroyed, it stops observing.
