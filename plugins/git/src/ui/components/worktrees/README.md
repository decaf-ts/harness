# worktrees

`DcfHarnessGitWorktreesComponent` (`ngx-decaf-harness-git-worktrees`): the Worktrees section of the settings
(key `worktrees`, group `data`). For every registered workspace it lists the linked worktrees of its repository:
branch, folder, who made it, changes not committed and last use.

- Who made it: a conversation bound to the registered workspace of the worktree folder (with a link to it), the
  agent tool (a registration titled `wt: ...` with no conversation) or a person. Last use is the latest update of
  that conversation or of the registration; the git worktree list carries neither creator nor time.
- Row actions: Open conversation, Open in (the applications of `open-in-app` while on and the worktree is a
  registered workspace), Copy path and Remove.
- Remove calls `POST /workspaces/:id/git/worktree-remove` with no losses. A `worktree-dirty` refusal opens the
  kit question naming each loss; the confirmed call sends those losses only (`acceptLosses`), never `--force`
  without that second question. A successful removal also unregisters the workspace of the folder.
- "Remove the unused ones" is enabled while there are worktrees with no changes, no own commits (`ownCommits` of
  `GET .../git/worktrees`) and no conversation; its modal lists them before removing.
- The worktree folder and the isolation stay in the Git settings, linked at the top.
- Empty state, loading and the failure with Retry. No git command runs here.

Test ids: `worktrees-list`, `worktrees-remove-unused`, `worktrees-git-settings-link`, `worktrees-group-<id>`,
`worktrees-row`, `worktrees-branch`, `worktrees-path`, `worktrees-maker`, `worktrees-changes`,
`worktrees-last-use`, `worktrees-open-conversation`, `worktrees-open-in`, `worktrees-copy-path`,
`worktrees-remove`, `worktrees-unused-modal`, `worktrees-unused-list`, `worktrees-unused-confirm`,
`worktrees-empty`, `worktrees-error`, `worktrees-retry`.
Spec: `worktrees.component.spec.ts`.
