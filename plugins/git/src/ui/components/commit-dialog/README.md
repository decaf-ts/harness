# DcfHarnessGitCommitDialogComponent

`ngx-decaf-harness-git-commit-dialog`: modal for committing the chosen files and optionally pushing.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `open` | input | modal open; the panel keeps it true while an action runs |
| `workspaceId`, `repo`, `worktree`, `transport`, `apiBaseUrl`, `apiToken` | input | read and write target |
| `branch`, `base`, `branches` | input | header branch selector (same menu as the header) |
| `files` | input | every changed file of the checkout (`uncommittedFiles`) |
| `stagedPaths` | input | paths staged in the index |
| `commitAiEnabled` | input | draws Generate (spelling sparkles) |
| `pushState` | input | branch, remote, upstream, ahead and `blocked` (`detached` or `no-remote`) |
| `message` | model | commit message kept by the panel across opens until a commit or a checkout change |
| `openChange` | output | open/close request; ignored while busy |
| `chooseBranch` | output | branch chosen in the dialog selector |
| `committed` | output | a commit succeeded; the panel refreshes status and push state |
| `done` | output | an action finished and closed the dialog (`commit`, `commitPush` or `push`) |

Behavior:

- Commit and Commit and push stay disabled while busy, when nothing would be committed, or while
  the trimmed message is empty. Push is disabled while busy, when `blocked` (title gives the
  reason), or when the branch has an upstream and is zero ahead. Commit and push follows both.
- Include unstaged changes is checked on open and sends `{ includeUnstaged: true }`. Unchecked
  lists up to 100 files, staged ones checked, adding 100 rows on scroll near the bottom, and sends
  exactly `{ paths }` of the checked files; a checked partially staged file notes that the whole
  file will be committed when the selection differs from the staged set.
- Generate asks `/suggest` for what will be committed and writes the text into the message box
  for the person to commit; a failure clears the box, shows the error and commits nothing.
- Actions run commit then push (or push only), close on success and call `getNgxToast().success`
  with Committed, Committed and pushed or Pushed. A commit followed by a failing push keeps the
  dialog open with "Committed. Push failed: {reason}", message cleared and Push enabled.
- While an action runs all controls and Escape/mask closing are locked (`closeDisabled`); Ctrl/Cmd+Enter
  commits. The modal uses the shared framed `ngx-decaf-harness-modal` (title and close button from the
  modal, size `default`); Commit, Commit and push and Push are kit buttons in the modal footer, primary
  Commit last, with a small `Ctrl+⏎` hint on it. The dialog body is a `@container`, so the file folder
shows unless the dialog body itself is narrower than 390 px; the branch button fills its host cap
(`max-w-full` inside the header row button, whose wrapper shrinks with `min-w-0` and is clipped by
`overflow-hidden`).

The Generate icon button uses the kit tooltip `[ngx-decaf-tooltip]` and keeps its `aria-label` (no native
`title`).

Spec: `commit-dialog.component.spec.ts`.
