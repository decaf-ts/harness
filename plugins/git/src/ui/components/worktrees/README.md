# worktrees

`DcfHarnessGitWorktreesComponent` (`ngx-decaf-harness-git-worktrees`): the rows of the Worktrees section of the
settings (key `worktrees`, group `data`), drawn by the settings standard: one settings card
(`ngx-decaf-harness-settings-card`) with the rows through `ngx-decaf-harness-settings-rows`, each row a
`ngx-decaf-harness-settings-item` with the branch as label, the whole folder as help text and as the row `title`,
and the workspace, who made it, changes not committed and last use under it (`[itemText]`).

- The title with Remove the unused ones and Refresh, and the filter line (workspace select, count and search, tied by
  `bindSettingsFilter`) are in `../../layout/WorktreesLayoutModel.ts` through
  `../../handlers/worktrees-section.handler.ts`. The Refresh button and the search field are named by this list after
  render in the language of the page; the workspace select takes its accessible name from its placeholder and hides
  the clear button.
- One list for every registered workspace, the last used first and the never used last; the filter keeps the rows of
  one workspace and the search matches branch, folder and workspace name. The workspace filter, the search and the
  count never change the list of unused worktrees.
- A worktree belongs to the workspace of its main checkout (the `main` entry of the git list), not to whichever
  registered workspace came first; removals go through the main workspace, or through a registered workspace that is
  not a worktree when the main checkout is not registered. When no such workspace exists, the worktree of the owning
  workspace is removed last.
- Who made it: the task of the board whose `taskId` the git worktree list carries from its workspace record
  (`harness.git.worktrees.madeByTask`, while the task is not `done` nor `cancelled`; tasks that could not be read
  count as open), else a conversation bound to the registered workspace of the worktree folder (with a link to it),
  the agent tool (a registration titled `wt: ...` with no conversation), a person, or unknown when the conversations
  could not be read. Last use is the latest update of that conversation or of the registration; the git worktree
  list carries neither creator nor time. The folder of an open task is never unused and has no Remove in its menu;
  a folder that stayed after its task ended is treated as any other.
- Changes are shown only when git read them; a failed read leaves the count out and nothing counts as unused.
- The row menu (`ngx-decaf-harness-menu`) holds Open conversation, Open in (the applications of `open-in-app` while on
  and the worktree is a registered workspace), Copy path and Remove. The menu button is the kit icon button
  (`harnessSettingsRowButtonClass`) named with `harness.git.worktrees.menu` (accessible name and kit tooltip). The menu offers no Remove for a checkout
  outside the worktrees folder.
- Remove always asks first, naming branch, folder and the conversation when there is one, and saying when the
  conversations could not be read; it refuses to proceed while a conversation of that worktree is running. The
  section reads the worktrees and conversations again before the question and before removing; when the
  conversation state changed while the question was open it asks again naming the new state. Remove calls
  `POST /workspaces/:id/git/worktree-remove` with no losses; a `worktree-dirty` refusal opens the kit question
  naming each loss, and the confirmed call sends those losses only (`acceptLosses`), never `--force` without that
  second question. A successful removal also unregisters the workspace of the folder and says the `wt/` branch
  stays (the branch manager keeps its own checkbox).
- Remove the unused ones is a button of the title line, disabled while the conversations were not read or nothing is
  unused; its window lists every unused worktree (no change, no commit of its own and no conversation), reads
  everything again on confirm and removes only rows still unused, with Cancel before Remove in the footer.
- The worktree folder and the isolation stay in the Git settings, linked at the top.
- Empty, no results and the failure with Retry live inside the card.

Test ids: `worktrees-list`, `worktrees-card`, `worktrees-git-settings-link`, `worktrees-sessions-unknown`,
`worktrees-row`, `worktrees-workspace`, `worktrees-maker`, `worktrees-changes`, `worktrees-last-use`,
`worktrees-menu-button`, `worktrees-menu-<path>-<id>`, `worktrees-unused-modal`, `worktrees-unused-list`,
`worktrees-unused-cancel`, `worktrees-unused-confirm`, `worktrees-empty`, `worktrees-no-results`.
Spec: `worktrees.component.spec.ts` (alone); `../../layout/WorktreesLayoutModel.spec.ts` (inside the screen).
