# DcfHarnessGitWorktreeToggleComponent

`ngx-decaf-harness-git-worktree-toggle`: the worktree checkbox at the end of the new-conversation
row above the composer. It draws nothing while the git plugin offers no worktree choice for the
open conversation.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `uid` | input | Unique id of the checkbox and the description it points at |

The component reads the choice and its availability from the open Workspace page through
`HARNESS_WORKSPACE_PAGE` (`@decaf-ts/harness-core/ui/common`, bound to `WorkspaceService` by the application):
`newSessionIsolationAvailable`, `newSessionIsolate` and `newSessionIsolating`. A checkbox change
calls `setNewSessionIsolate` on that page, which keeps the choice for that conversation only;
`WorkspaceService.sendMessage` creates the worktree from it when the first message is sent.

The checkbox carries the translated label as its accessible name and points
`aria-describedby` at the visually hidden description of what it does. It is disabled while the
worktree of the first message is being created.

Spec: `worktree-toggle.component.spec.ts`.
