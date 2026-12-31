# HarnessWorkspaceFilesTab (`ngx-decaf-harness-workspace-files-tab`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Host-agnostic workspace files navigator of the files plugin, exported as
`@decaf-ts/harness-files/ui` from `plugins/files/src/ui/public-api.ts`. It renders a
tree under a root row (name order with folders first, sort menu,
chevrons, link marks, one state line per directory), a header with the search
field, hidden-entry and rules controls, sort, refresh and the row menus,
a workspace search with exclusions, `.gitignore` respect, highlights and a live
count, live refresh of the shown folders, file and folder context menus, a
file view beside a resizable hideable tree, and keyboard navigation with the
current file marked and revealed.

The component reaches the server only through `WORKSPACE_FILES_TRANSPORT`
(default `DcfHarnessWorkspaceFilesService`) and chat only through the optional
`WORKSPACE_FILES_CHAT`. It imports no host service and knows no page. The app
mounts it through the right-panel entry `files.panel`, which forwards
`workspaceId` and `workspacePath`; the right panel handles
`Mod+P` by requesting that entry with a fresh `focusRequest`, and the root
shell opens the right region (or its narrow drawer). Styling comes from
`harnessWorkspaceFilesTabTheme` (`theme.ts`); it implements `IDecafComponent`,
carries `@Dynamic()` and OnPush, and follows the media service's dark palette.

## Consumer API

```html
<ngx-decaf-harness-workspace-files-tab
  [workspaceId]="activeWorkspaceId()"       <!-- string | null; default null -->
  [workspacePath]="activeWorkspacePath()"   <!-- absolute root; used in header and copy path -->
  [focusRequest]="focusSequence()"          <!-- opens and focuses the search field -->
  (fileSelected)="onFile($event)"           <!-- WorkspaceFilesListEntry -->
  [className]="extra"                       <!-- appended to the root slot -->
  [enableDarkMode]="true"                   <!-- follows NgxMediaService.isDarkModeSignal() -->
/>
```

| Member | Kind | Contract |
| --- | --- | --- |
| `workspaceId` | input, default `null` | Registered workspace whose files are shown. A change aborts requests, closes the stream, clears the tree/search/file view and lists the root of the new workspace; `null` renders the pick-a-workspace line without requests. |
| `workspacePath` | input, default `""` | Absolute workspace root; the root row shows its folder name with the full path in its `title`, `Copy path` builds the absolute path from it, and it keys the search preferences. |
| `focusRequest` | input, default `null` | A new value (number or string) opens the search bar and focuses the field after the render, including on mount. |
| `hiddenControls` | input, default `[]` | Controls of the open file to leave out: `path`, `save` (Ctrl+S still saves), `reload`, `tree` (no folder toggle, tree, tree header or search). |
| `fileSelected` | output | Emits the activated `WorkspaceFilesListEntry` when a file opens. |

`workspaceId` changes reset state; the component holds one listing record
(`entries`, `truncated`, `status`, `error`) per listed directory keyed by
relative path plus the expanded set. Rows, state lines and observed folders
are derived from the two.

### Tokens

| Token | Contract |
| --- | --- |
| `WORKSPACE_FILES_TRANSPORT` | `InjectionToken<IWorkspaceFilesTransport>` with root default `DcfHarnessWorkspaceFilesService`. `provideWorkspaceFilesTransport(Class)` replaces it for the application. |
| `HARNESS_UPDATES` | Required (`@decaf-ts/harness-core/ui/shell`, provided in the injector of the plugin): the tab calls `observe("WorkspaceFolder", id, changed)` for each shown folder. |
| `WORKSPACE_FILES_CHAT` | Optional `InjectionToken<{ addReference(path: string): void }>`; no default. Without a provider the `Add to chat` item is omitted; with one, `addReference` receives the workspace-relative path once. |

The transport interface (`plugins/files/src/shared/workspace-files.ts`) is
promise- and `AbortSignal`-based: `list`, `read`, `blob`, `search`,
`download`, `reveal`, `launch`, and an optional `apps` discovery method.

## Behaviour contracts

- **Tree:** plain case-insensitive name order, folders first; the sort menu
  also orders by type and turns folders first off. Rows are 28 px high; the
  left padding is `min(level * 22px + 6px, 100cqw - 168px)` (the old 22 px
  indent until the panel cannot hold the icon, chevron, link mark, `@` action,
  right padding and a 72 px minimum name; rename field and search results use
  the same expression over the tree or row container). Past the limit the
  levels share one indent: from level 5 at 280 px, level 11 at 400 px and
  level 29 at 800 px. Dot entries are always listed, dimmed. A folder is
  listed before it opens (2 s at most), an empty one stays closed, and the
  folders open below a closed one are remembered. Links open like their target
  and carry a mark. Listing uses the tree route and falls back to the core list
  route on `404`. Each level shows one state line
  (loading, empty, hidden-only, truncated, or the failure line for
  `FS_NOT_FOUND`, `FS_PATH_ESCAPE`, `FS_NOT_DIRECTORY`, or any other error);
  a failed re-list keeps drawing its previous entries. Rows use a 6 px icon-label gap and an ellipsis
  label with the full name in the row `title`, the `@` chat action stays
  visible, and the tree and search results scroll vertically only (long or
  deep names never scroll sideways). The current file carries
  `aria-current="true"` and the active fill.
- **Search:** the trimmed query calls `search` with enabled exclusion rules,
  `hidden` and `gitignore`; a new query or preference change aborts the prior
  request; results render as a pruned fully expanded tree with `<mark>`
  highlights and a polite `Results: <n>` line; clearing (Escape or clear
  control) restores the tree with its previous expansion. The settings panel
  lists rules newest first with enable checkbox, path and remove control, adds
  a rule at the top, refuses invalid input with its reason, offers
  `Respect ignore files (.gitignore, etc.)` checked by default and a restore
  control only while the list differs from the defaults. Escape or the close
  control closes it and returns focus to the settings toggle (or the search
  field). Rule edits persist on panel close; the eye and `.gitignore` checkbox
  persist at once. Storage key
  `dcf-harness-workspace-files-search.v1` stores preferences per workspace root
  and only the fields that differ from the defaults; malformed values read as
  defaults.
- **Header and refresh:** header order is search field, hidden entries, rules,
  sort and refresh. The
  eye changes the search only. Refresh and a window `focus` re-list the root
  and every expanded directory in place while keeping drawn rows, and reruns a
  non-empty search. While visible the tab observes the root and expanded
  folders in tree order (at most 64) through `HARNESS_UPDATES`, and lists again
  only a folder it is told about, once also when its watch starts. New folders
  are observed before old ones are left. A `404` from the tree route while
  `files/list` answers marks the plugin disabled: search, reveal, add-to-chat,
  download and save-as disappear and nothing is observed. The connection and its
  reconnection belong to the core plugin, not to the tab.
- **Menus:** drawn by `ngx-decaf-harness-menu` of the core plugin (boxes, keys and place: its README).
  `Open with` is a box beside the row menu. A file lists Open with default app, the pinned applications, Open
  with (the application list with icons, each with a pin kept in `pinnedApps`), Show in
  file manager, Download, Open, Add to chat, Save as, Copy relative path and Copy
  absolute path (Open, Add to chat and Save as come from the first delivery); a folder and
  the root row the same without the file-only items. A failed action shows an
  alert with a close control; a copy labels its row for 1200 ms. Each row has a
  chat button that adds a `file` or `folder` chip (`addQuote`, else the `@path`
  mention), disabled for a path with whitespace or `@`.
- **File view and layout:** opening a file emits `fileSelected` and shows the
  file in place of the tree. The tree control opens the tree on the right (240
  px, 160 to 480; under 400 px it covers the file and a choice closes it) and the
  choice is kept for the next files. The separator is on the left edge of the
  tree (ArrowLeft widens, 20 px a key, Home and End). The header path is a field:
  Enter opens the typed path, Escape or leaving it restores the open one.
- **Split view:** setting `splitView` (on by default; `filesSplitView` in `helpers/split-view.ts` is its
  one owner on the page). A file clicked in a tab that shows no file always asks the host for the side; the
  request carries `minWidth: 640` so the shell grows the docked right panel to it (limited by the center
  minimum, never shrunk) and the side panel opens beside the tree when the final width is 560 px or more,
  falling back to a tab under it. From a tab that shows a file it opens in its own tab.
  The host inputs `split` and `setSplit` of the right panel drive the button `workspace-files-split` of the
  file view (file tabs only): it joins or splits the panes and saves the setting.
- **Tree alone (`treeOnly`, default `false`):** the same component in the side menu of the Workspace
  (`FilesSidebarPanel`, slot `workspace.sidebar.view`). A file always opens in the right panel, never in place
  and with no side, whatever the settings say, and the last one opened from here stays marked. The root row is
  not drawn and the first level starts at indent 0; the empty area below the files takes the drop and the
  context menu of the root. With `treeTitle` the component draws the first line (folder icon, the repository
  name once, the menu and the `x` that emits `closeEvent`) and the search sits below it with the short
  placeholder (`harness.workspaces.files.searchShort`). The header is then one line with the search field and
  the menu (`workspace-files-more`, `workspace-files-more-menu-<row>`): new file, new folder, copy path (copies
  the absolute folder of the root), hidden
  entries (checked), search settings, sort (submenu), refresh, upload files and upload folder; with the plugin
  off, sort and refresh. Without `treeTitle` the menu sits on the search line. The background is transparent
  (`rootMenu`, `treePaneMenu`). `Mod+P`, `savedState` and `focusRequest` belong to the tab of the right panel
  only.
- **One tab per file:** when the host
  provides `WORKSPACE_FILES_TABS`, choosing a file asks it for a tab and the
  `openRequest` input shows a file in the tab. Without the token the file opens
  in place.
- **Keyboard, visibility and lifecycle:** from the search field ArrowDown
  focuses the first row; ArrowUp/ArrowDown move between rows; ArrowUp on the
  first row returns to the field; Enter activates a row; modified or composing
  keys are ignored. A focus request opens the search bar and focuses the field.
  Opening a file under collapsed ancestors expands them one level at a time and
  scrolls the row into view; collapsing an ancestor ends the reveal. Measured
  width 0 hides the component without dropping its state or stream; showing it
  again opens one stream and re-lists the root and expanded directories.
  Destroy aborts requests, closes the stream and revokes every object URL.

## Data-testid contract

Static testids only; no dynamic testid or generated id:

- `workspace-files` (root), `workspace-files-header`,
  `workspace-files-reload`, `workspace-files-search-toggle`,
  `workspace-files-search`,
  `workspace-files-search-settings-toggle`, `workspace-files-search-settings`,
  `workspace-files-settings-close`, `workspace-files-rule-input`,
  `workspace-files-rule-add`, `workspace-files-rule-error`,
  `workspace-files-rule-list`, `workspace-files-rule-row`,
  `workspace-files-rule-toggle`, `workspace-files-rule-remove`,
  `workspace-files-respect-gitignore`, `workspace-files-restore-rules`,
  `workspace-files-hidden-toggle`, `workspace-files-list`,
  `workspace-files-entry` (every row, with `data-path` and `data-entry-type`),
  `workspace-files-tree-close` (fill-width overlay), `workspace-files-level-state`, `workspace-files-truncated`,
  `workspace-files-results`, `workspace-files-search-results`,
  `workspace-files-search-empty`, `workspace-files-filter-hint`,
  `workspace-files-search-truncated`, `workspace-files-search-incomplete`,
  `workspace-files-search-error`, `workspace-files-search-retry`.
- `workspace-files-menu`, `workspace-files-menu-submenu` (the applications),
  `workspace-files-menu-with-<app>` and `…-with-<app>-action` (its pin),
  `workspace-files-menu-app-<app>` (pinned on the first level),
  `workspace-files-sort-menu` and `workspace-files-sort-menu-<option>`,
  `workspace-files-menu-open`, `workspace-files-menu-reveal`,
  `workspace-files-menu-open-in`, `workspace-files-menu-copy-path`,
  `workspace-files-menu-chat`, `workspace-files-menu-download`,
  `workspace-files-menu-save-as`.
- `workspace-files-file-view`, `workspace-files-file-path`,
  `workspace-files-file-close`, `workspace-files-tree-toggle`,
  `workspace-files-file-loading`, `workspace-files-file-error`,
  `workspace-files-file-retry`, `workspace-files-separator`,
  `workspace-files-alert`, `workspace-files-status`.

## Translation keys

All strings live under `harness.workspaces.files.*` in
`src/frontend/src/assets/i18n/en.json` and `pt.json`; the preview it hosts adds
`harness.workspaces.fileLoading` and `harness.workspaces.preview.image`. The
panel-title keys stay `harness.workspace.rightPanel.files.*`.

## Gotchas (do not regress)

- **No host imports** in `plugins/files/src/ui`: the component reaches the
  server only through `WORKSPACE_FILES_TRANSPORT` and chat only through
  `WORKSPACE_FILES_CHAT`. The right panel entry and `Mod+P` live in the app
  shell and right-panel host, not here.
- **Object URLs** are tracked and revoked on replacement, close, workspace
  switch, download click (next turn) and destroy. Do not create a plain
  download link; Save as... uses the same download fallback when no picker is
  available.
- **Rule edits save on close**; eye and `.gitignore` save at once without
  persisting pending rule edits. Only changed fields go to
  `dcf-harness-workspace-files-search.v1`.
- **Watches are non-recursive per folder** (root and expanded set, at most 64).
  Never watch recursively; a collapsed folder is not observed and receives no
  list request.
- **Late answers:** every request is tied to its workspace and abort signal; an
  answer of an earlier workspace, query or listing draws nothing.
- **`ngx-decaf-button` aria inputs:** `ariaExpanded`/`ariaPressed` land on the
  inner button; `data-path`, `data-testid`, `title` and `aria-current`
  intentionally sit on the host to identify the row. The host also carries
  `theme.rowHost` (`flex min-w-0 flex-1 overflow-hidden`, with
  `[&>div]:flex [&>div]:min-w-0 [&>div]:w-full` for the button wrapper): without a
  shrinkable host and wrapper the button keeps its long label width and the
  tree gains a horizontal scrollbar.
- **jsdom has no layout and no `ResizeObserver`:** stub `ResizeObserver` in
  specs and leave geometry to the live walk. In the app the host must fill the
  right-panel tabpanel (`:host { width: 100%; height: 100%; min-height: 0 }`).

## Spec

`tab.component.spec.ts` proves the tree, search,
preferences, header, reload, live refresh, menus, file view, layout/resizing,
keyboard and translations; `helpers/*.spec.ts` cover the pure rules and
`transport/workspace.client.spec.ts` covers the default client and
transport replacement.

```bash
NO_COLOR=1 npm run test:frontend -- '../../../plugins/files/src/ui/**/*.spec.ts'
```

`savedState` and `saveState` keep the file opened in place with the host's tab, so it is shown again
when the tab mounts anew.
