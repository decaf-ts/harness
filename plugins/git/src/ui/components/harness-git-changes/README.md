# DcfHarnessGitChangesComponent

`ngx-decaf-harness-git-changes`: the changes tab of the right panel, with the Git and the Session
side over one preview pane.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `workspaceId`, `workspacePath`, `sessionId` | input | what to read (host inputs of the panel) |
| `apiBaseUrl`, `apiToken`, `transport` | input | server access |
| `savedState`, `saveState` | input | side and preview height, kept with the tab |

Contracts:

- Status each 2000 ms and worktrees each 15th time, session history each 2500 ms, only on screen.
- Worktree, repository or workspace change drops the old rows before the answer; a late answer of
  the old checkout is ignored.
- A pressed file, commit or operation is previewed at the bottom; no tab and no split.
- Discard, revert and cherry-pick ask with `presentModalConfirm`.
- A repository is sent only when the user picked one of `status.repositories`; `status.root` only
  resolves paths.

Spec: `harness-git-changes.component.spec.ts`.
