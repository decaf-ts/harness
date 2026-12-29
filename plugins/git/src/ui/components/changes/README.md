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
- The tabs swap only what is under the commit box: Changes draws the staged and unstaged bands, History the commits.
  The message, Generate, Commit and their error stay in both, and the graph and the commit details stay below. The tab
  is not saved: the panel opens on Changes. The history is read when its tab is first shown for a checkout, then with
  every refresh, and stays visible while a preview is open.
- The content of `ngx-decaf-tab` goes through one `ngTemplateOutlet`: the library tab takes any template or control
  flow block projected in it for its own panel template, and hides the rest.
- The list has no scrollbar: it would take 10px of the width and the dividers would stop before the edge.
- Refresh is on the line of the two sides and only on the Git one; the session side reads itself.
- A pressed file, commit or operation is previewed at the bottom; no tab and no split.
- Discard, revert and cherry-pick ask with `presentModalConfirm`.
- A repository is sent only when the user picked one of `status.repositories`; `status.root` only
  resolves paths.
- The repository selector is the library `ngx-decaf-select`. Above six repositories its panel starts with a
  search field, focused on open, that filters without regard to case, says when nothing matches, takes arrows,
  Enter and Escape and gives the focus back. Its `theme` input (`harnessGitRepositorySelectTheme`) makes the
  panel a flex column capped at 20rem (320 px) or the space left on screen, with the list as the only part
  that shrinks and scrolls under the fixed field, and cuts a long name with an ellipsis; when the library
  overlay clamps the panel to the space under the trigger, the list shrinks instead of the panel scrolling, so
  the field stays in view. Choosing a repository reloads the checkout; the row is drawn again and the focus
  returns to the selector when the choice lost it.

Spec: `changes.component.spec.ts`.
