# worktrees

`DcfHarnessGitWorktreesComponent` (`ngx-decaf-harness-git-worktrees`): the Worktrees section of the settings
(key `worktrees`, group `data`). Lists the linked worktrees of every registered repository in one core settings card
for each main repository workspace (title above the card, rows with a line between them): branch (the row label),
folder, who made it, changes not committed and last use. Action buttons are at the right, named with the action and
the branch (`ariaLabel`).

- Worktrees are grouped by the main checkout (the `main` entry of the git list), not by whichever registered
  workspace came first; removals go through the main workspace, or through a registered workspace that is not a
  worktree when the main checkout is not registered. When no such workspace exists, the worktree of the owning
  workspace is removed last.
- Who made it: a conversation bound to the registered workspace of the worktree folder (with a link to it), the
  agent tool (a registration titled `wt: ...` with no conversation), a person, or unknown when the conversations
  could not be read. Last use is the latest update of that conversation or of the registration; the git worktree
  list carries neither creator nor time.
- Changes are shown only when git read them; a failed read leaves the count out and nothing counts as unused.
- Row actions: Open conversation, Open in (the applications of `open-in-app` while on and the worktree is a
  registered workspace), Copy path and Remove.
- Remove always asks first, naming branch, folder and the conversation when there is one, and saying when the
  conversations could not be read; it refuses to proceed while a conversation of that worktree is running. The
  section reads the worktrees and conversations again before the question and before removing; when the
  conversation state changed while the question was open it asks again naming the new state. Remove calls
  `POST /workspaces/:id/git/worktree-remove` with no losses; a `worktree-dirty` refusal opens the kit question
  naming each loss, and the confirmed call sends those losses only (`acceptLosses`), never `--force` without that
  second question. A successful removal also unregisters the workspace of the folder and says the `wt/` branch
  stays (the branch manager keeps its own checkbox).
- "Remove the unused ones" is shown only when the conversations were read and is enabled while there are worktrees
  with known zero changes, known zero own commits (`ownCommits` of `GET .../git/worktrees`) and no conversation; its
  modal lists them, reads everything again on confirm and removes only rows listed there that are still unused.
- The worktree folder and the isolation stay in the Git settings, linked at the top.
- Empty state, loading and the failure with Retry. No git command runs here.

Test ids: `worktrees-list`, `worktrees-remove-unused`, `worktrees-git-settings-link`, `worktrees-group-<id>`,
`worktrees-row`, `worktrees-branch`, `worktrees-path`, `worktrees-maker`, `worktrees-changes`,
`worktrees-last-use`, `worktrees-open-conversation`, `worktrees-open-in`, `worktrees-copy-path`,
`worktrees-remove`, `worktrees-unused-modal`, `worktrees-unused-list`, `worktrees-unused-confirm`,
`worktrees-sessions-unknown`, `worktrees-empty`, `worktrees-error`, `worktrees-retry`.
Spec: `worktrees.component.spec.ts`.
