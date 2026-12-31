# DcfHarnessGitChangesComponent

`ngx-decaf-harness-git-changes`: the Changes panel of the right side: one header, filters, a
collapsible file list with commits, an inline diff list with folds and line comments, a find bar,
commit and graph dialogs, and session history.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `workspaceId`, `workspacePath`, `sessionId` | input | workspace of the panel, its folder (for relative paths/open file) and the active conversation for Last turn and history |
| `transport`, `apiBaseUrl`, `apiToken` | input | read and write transport; defaults to `GIT_TRANSPORT` or `GitClient` |
| `savedState`, `saveState` | input | filter, file list width/height, preview height and viewed marks kept with the tab |

Layout and behavior:

- Header (`ngx-decaf-harness-git-header`): file-list toggle, graph, branch, filter, Large diff chip,
  Commit and more; a detached HEAD is labelled `HEAD`. Below 640 px side-by-side diffs draw inline
  and Automatic file position stacks; below 480 px the file list becomes an overlay drawer and
  Commit is icon only.
- Filters: Unstaged (default, untracked included), Staged, All branch changes (merge-base to
  worktree, disabled without a base), Last turn (writes and edits of file tools after the last
  `turn/start`), plus Uncommitted and a single commit from the Commits section. Each filter reads
  the files it owns through `helpers/git-panel.ts`.
- File list: flat or grouped by folder (`fileTree`), shows counts and the collapsible Commits
  section (All changes disabled with its reason without a base, Uncommitted changes, branch commits
  newest first, infinite scroll adds 20 more at the bottom with a loading row and a Retry row on
  error, context menu copies, views in a tab, reverts and cherry-picks after confirmation). Its width resizes 180–360 px and is saved; position may be Left, Right or
  Automatic. Below 480 px the file list is an overlay drawer toggled from the header, opened by the
  toggle and closed by choosing a file, Escape or the toggle.
- Diff list: one scroll, each file row (`ngx-decaf-harness-git-file-row`) with viewed mark (viewed
  files collapse and dim; marks are keyed by repo/worktree/filter/path and drop when counts or
  status change, at most 500), open file (in the file modal, see below), file menu and inline embedded diff
  (`ngx-decaf-harness-git-diff`). Rows of the diff list have no divider borders; a row highlights on
  hover and focus-within, and an expanded block is separated from the rows around it by its top and
  bottom border and a small vertical margin (`data-expanded="true"`). The row carries the status word (Added/Deleted/Renamed), the
  +N/−N totals (the embedded diff fills them in for untracked files, whose status has none) and
  the rename origin (`← old path`); the embedded diff has no header of its own. A diff is read
  only when its file is expanded; source files start open, more than 100 files or 5000 changed
  lines show Large diff and collapse all rows.
- Windowed rows (`*dcfVirtualFor` of the library): only the file blocks around the scroll viewport
  are drawn, keyed by path, with spacer divs for the rest; the directive measures row heights as
  they render and replaces the estimates (33 px collapsed, 400 px expanded). The diff scroll
  container is given to the directive explicitly (`scroller`). A focused row stays rendered while
  the window scrolls away and keeps the focus; when a focused row leaves the list itself (filter or
  refresh), focus goes to the diff scroll container. The directive has no API to drop a measured
  height by key, so an expanded-state change off the window keeps the old height until the row
  renders again and is re-measured. An expanded diff is created and read only while its
  row is in the window, but its loaded patch, folds, show-all-rows, open comment range, marked lines
  and typed drafts live in the panel's `DcfHarnessGitDiffStateStore` (`helpers/diff-state.ts`), so a
  row that scrolls back keeps them and reads no diff again while its reload key is unchanged. The
  kept state of a path is dropped when the path leaves the file list, and every kept state is
  dropped when the checked-out branch or HEAD changes (the reload key also carries that identity);
  the open file comment box and its typed text are kept by the panel the same way and closed with
  them. Expansion, viewed marks, find counts, selection, Go to file and Find work over the full
  file list: `scrollToPath` expands the target and calls `scrollTo` of the directive to move the
  window to it before focusing it.
- View options (side-by-side, wrap, hide whitespace, file list open/position, folder tree) apply at
  once and persist through `POST /view-options`; a failed save keeps the choice on screen.
- Panel menu: Go to file (`Ctrl+P`), Show file list (`Ctrl+Shift+Y`), File position submenu, Find
  in changes (`Ctrl+F`), Collapse/Expand all, Side by side, Line wrap, Hide whitespace, More
  settings (Group by folder, Hide secrets, Git settings), Stage all/Unstage all, Session history
  and Reload. Expansion is kept across reloads; a status change (polled every 2000 ms while
  visible) reloads only open diffs whose signature changed and drops late answers of a left
  checkout/filter.
- File menu: Attach as context (`@path` reference in the composer), Ask in side conversation (only
  when `HARNESS_WORKSPACE_PAGE.openSideConversation` exists; opens one and adds the reference
  there), Copy submenu (relative/absolute/name/diff), Mark as viewed, Open file, Open in and Show
  in file manager through the optional open-in-app plugin, Stage/Unstage by filter, Discard with
  confirmation (not untracked, not in commit/Last turn), Open diff in tab. Destructive actions
  re-check branch and HEAD after the question and report "target changed" when they moved.
- Inline diff: embedded mode has no header or resize handle, folds with up/down arrows (20 lines on
  that side) and text (all lines), both line numbers, find highlight, and one line comment box at a
  time (`+` on hover/focus; Escape closes and returns focus). Shift+click or Shift+Enter/Shift+Space
  on another line of the same side marks a contiguous range ("Lines n–m", ringed rows); removed and
  added lines stay separate sides. Send submits `` `path` line n: text ``, `` `path` lines n-m: text ``
  or `` `path`: text `` through the composer submitter, or is disabled when no chat is on screen;
  the pencil adds a removable row to the composer chip "Comments on changes (n)".
- File comment: the "Add comment" button of a file row (expanded or collapsed) opens the same
  comment box under that row for the whole file ("File {path}", no line) with the same Send and
  pencil actions: Send submits `` `path`: text `` and the pencil adds a row named by the path to
  the chip. One file box is open at a time, keeps its typed text while its row is out of the
  window; switching filter, commit view, checkout or a file that leaves the filter closes it.
- Commit dialog (`ngx-decaf-harness-git-commit-dialog`): branch/totals, message with Generate,
  Include unstaged with file list when off, Commit/Commit and push/Push with busy lock and push
  failure kept. The typed message survives closes and persists until a commit or checkout change.
- Graph dialog (`ngx-decaf-harness-git-graph`, size xlarge): filter/refresh, details, row menu for
  View diff/copies/Revert/Cherry-pick, infinite scroll pages of 100 up to 1000 (the backend cap),
  a loading row and a Retry row on error; opening View diff closes the graph and shows the commit.
- Open file (row arrow and file menu "Open file"): opens the harness modal
  (`ngx-decaf-harness-modal`, `size="large"`, resizable and with the fullscreen toggle, no fixed height, title =
  workspace-relative path) showing the Files
  plugin viewer (`ngx-decaf-harness-workspace-files-tab`) with an `openRequest` for the path when
  the files plugin is active (`GIT_HOST.openFile` present). It reuses the tab viewer: edit, preview,
  save, drafts, quotes and the unsaved buffer keyed by the workspace root. Closing asks the viewer
  (`canClose()`); when the viewer refuses (unsaved text with the files setting `askUnsaved` on),
  the modal opens again on the same file with a new request token. With `askUnsaved` off the
  unsaved text stays in the page buffer, so closing never drops it silently.
  The modal uses `bodySize="blank"` and passes `hiddenControls="['path', 'tree']"` to the files tab:
  the title already names the file, and no tree or search shows.
- Session history replaces the body with Back to changes, `ngx-decaf-harness-git-session` filters
  and the session preview diff (resizable, redaction and reading views); the operation count badge
  stays.
- Find: opens by Ctrl/Cmd+F or panel menu; reads one whole-scope diff when opened (413 falls
  back to loaded expanded diffs with "Only opened files were searched"); counts path and patch
  matches for every file of the filter, steps through them expanding the target file and marking
  the matched text in the embedded diff.
- Keyboard: a window capture listener acts only while focus is inside the panel (so the side
  panel's Ctrl+P does not also run), calls `preventDefault` and stops propagation for Ctrl/Cmd+P,
  Ctrl/Cmd+Shift+Y and Ctrl/Cmd+F; Escape closes the narrow overlay drawer.

Gotchas:

- The shared menu emits `closeEvent` before `selectEvent`; `handleFileMenu` and `handleLogMenu`
  keep a context copy so the chosen action still knows its file/commit.
- Open-in-app is an optional peer: discovery uses `/open-in-app/apps`; a missing plugin (404/failed
  fetch) leaves Open in and Show in file manager out of the menu with no error.

Spec: `changes.component.spec.ts`, `changes-large.component.spec.ts` (window bounds, visible diff
reads, reaching rows outside the window and keeping diff/comment state across a scroll out); pure filter/view rules are in `helpers/git-panel.ts`.
