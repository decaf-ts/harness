# Workspace files tab parity

## Problem

The workspace Files inspector tab (`src/ui/harness/workspaces/harness-workspace-files-tab/`,
registered as `workspaces.files` in `plugins/workspaces/src/index.ts:56-64`) shows one directory
at a time. Opening a folder replaces the list, and an up button walks a back-stack
(`harness-workspace-files-tab.component.ts:184-194`, `:299-306`). Rows come in the server's raw
byte order (`src/core/tools/FileSystemService.ts:559-561`), with a `▸` or `·` glyph instead of
icons (`harness-workspace-files-tab.component.html:54`). Dot-files are always listed. The
`truncated` flag of the listing is never read (`component.ts:164-168`).

The tab has no search, no reload control in its header, no live refresh, no context menu, no
keyboard navigation and no current-file mark. A file opens in an inline preview below the list
(`component.html:62-107`). The DeepSeek harness (dsh) files tab differs:

- The tree expands in place, folders first, in natural order.
- Rows carry folder and file-type icons. Hidden entries are off by default and can be toggled.
- A workspace-wide search highlights matches and shows a count, with configurable exclusions and
  `.gitignore` respect.
- A header shows the workspace path, reload, the search toggle and open-in-app.
- Expanded levels refresh from disk watches.
- File and folder rows have context menus.
- Each level shows its own loading, empty, hidden-only, truncated and failed lines.
- Arrow keys move between rows, and Mod+P focuses the search.
- The current file is marked and scrolled into view.
- A file opens in its own view, with a resizable, hideable tree beside it.

Reference sources: `upstream/packages/client/ui-sidebar-files/src/client/*` and
`upstream/packages/api/workspace-files/src/*` (reference snapshot at
`/home/demerson/development/saaskit/harness/upstream`).

Who pays: every harness user who browses a workspace. Finding a file means clicking down folder by
folder and back up again. The same file can hide under several dot-folders, a change on disk is
not shown until the user navigates away and back, and no row can be opened in an editor, copied
as a path or added to the chat. The owner request (2026-12-21) asks for the tab to equal dsh "in
functionality and appearance". The source gives no other evidence.

When this ships, the Files tab behaves and looks like the dsh files tab:

- a tree that expands in place with icons and dsh row geometry, plus a hidden-entries toggle
- a workspace search with highlight, count, exclusions and `.gitignore`
- a header with the path, reload, search and open-in-app
- live refresh from disk
- file and folder context menus
- per-level states, keyboard navigation and Mod+P
- a current-file mark
- a file view with the tree beside it

## Shape

This reuses the following and duplicates none of them:

- the workspace files REST surface: `WorkspaceFilesController`, `WorkspaceFiles` and the
  realpath confinement of `FileSystemService` (`resolveExisting`, `FileSystemService.ts:316-333`)
- the inspector-tab contribution in `plugins/workspaces`
- `HarnessFilePreviewComponent` for file content
- the open-with plugin (`workdocs/ai/specs/features/open-with-plugin/`, treated as delivered) for
  the workspace-level opener, its app discovery, loopback rule and launcher
- the `@path` mention syntax of the files plugin (`plugins/files/src/backend/mention.ts`) for
  "Add to chat"
- the library `ngx-decaf-button`, `ngx-decaf-icon` (Tabler sprite), `ngx-decaf-dropdown`,
  `ngx-decaf-dropdown-item` and `ngx-decaf-searchbar`

The rules that change an outcome run in pure modules that `tests/unit` and the Angular specs
reach. On the client they live in `src/ui/harness/workspaces/harness-workspace-files-tab/`
(new pure helpers):

- level grouping and folders-first natural order
- the hidden filter
- per-level state derivation
- the match-range highlight
- exclusion-rule normalization
- the navigator geometry clamp

On the server they live in `src/core/workspace/` (new pure helpers):

- search matching and exclusion
- the result budgets
- the `.gitignore` filter
- watch-event coalescing

The per-file launch and reveal rules live in `plugins/open-with/src/backend/`.

1. The user opens the Files inspector tab -> `HarnessWorkspaceFilesTab` (exists, rebuilt) lists
   the root with `GET /workspaces/:id/files/list` through `HarnessUiApi` (exists).
   `WorkspaceFilesController` (exists) -> `WorkspaceFiles.list` (exists) ->
   `FileSystemService.list` (exists) return entries with `truncated`.
2. Expanding a folder row lists that directory with the same route and keeps the expanded set in
   the tab. The tree draws only the expanded levels, through the pure tree helpers (new).
3. The tab opens `GET /workspaces/:id/files/changes` (door 2) as SSE.
   `WorkspaceFilesController` (exists) -> `WorkspaceFileWatcher` (new) runs one recursive
   `fs.watch` per workspace with reference counting and sends coalesced
   `{ type: "change", dirs }` frames. The tab re-lists each expanded directory named.
4. Typing in the search field calls `GET /workspaces/:id/files/search` (door 1).
   `WorkspaceFilesController` (exists) -> `WorkspaceFiles.search` (new) -> `WorkspaceSearch`
   (new) walks the workspace under the exclusions, hidden and `.gitignore` filters and the
   budgets, and returns `{ matches, count, truncated, incomplete }`. The tab draws the matches as
   a pruned tree with highlight.
5. "Download" and "Save as..." call `GET /workspaces/:id/files/download` (door 3).
   `WorkspaceFilesController` (exists) -> `WorkspaceFiles.raw` (exists) returns the bytes as an
   attachment.
6. "Open in <app>" and "Show in folder" on a row post to `POST /open-with/launch-path` and
   `POST /open-with/reveal` (door 4). `OpenWithController` (exists after open-with) ->
   `OpenWithService` (exists after open-with) applies the loopback rule, resolves the workspace
   through `WorkspaceRegistry` (exists) and confines `path` with realpath (new rule).
   `buildLaunchSpec` (exists after open-with) builds the argv with the file path and
   `buildRevealSpec` (new) builds the reveal argv. `launchDetached` (exists after open-with)
   spawns it.
7. "Add to chat" inserts a mention token into the workspace composer through a composer
   insertion seam (new; the builder places it). "Copy path" writes the absolute path to the
   clipboard.
8. Activating a file row opens the file view inside the tab: `HarnessFilePreviewComponent` (exists)
   beside the tree, with the tree resizable and hideable. The current-file mark and
   reveal follow that file.
9. Out: the drawn tree, search results, the file view, SSE change frames, attachment bytes, and
   detached application processes. Search preferences go to browser `localStorage`
   (door 5).

```mermaid
sequenceDiagram
    participant T as HarnessWorkspaceFilesTab (exists, rebuilt)
    participant A as HarnessUiApi (exists)
    participant C as WorkspaceFilesController (exists)
    participant F as WorkspaceFiles (exists)
    participant S as WorkspaceSearch (new)
    participant W as WorkspaceFileWatcher (new)
    participant O as OpenWithController (exists after open-with)
    participant P as HarnessFilePreviewComponent (exists)
    T->>A: 1-2. list(path)
    A->>C: GET /workspaces/:id/files/list
    C->>F: list
    F-->>T: entries + truncated
    T->>C: 3. GET /workspaces/:id/files/changes (SSE)
    C->>W: subscribe(workspace)
    W-->>T: 3. change { dirs }
    T->>C: 4. GET /workspaces/:id/files/search
    C->>F: search
    F->>S: walk with filters and budgets
    S-->>T: matches, count, truncated, incomplete
    T->>C: 5. GET /workspaces/:id/files/download
    C-->>T: attachment bytes
    T->>O: 6. POST /open-with/launch-path or /open-with/reveal
    O-->>T: 201 or error
    T->>P: 8. file view beside the tree
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "Workspace files tab" meant a one-level browser with an inline preview. It now means a dsh tree navigator with a file view. The only consumer is the `workspaces.files` inspector-tab contribution, and its component id `HarnessWorkspaceFilesTab` stays. |
| stored data | Nothing server-side. Search preferences (exclusion rules, show hidden, respect `.gitignore`) persist in browser `localStorage` per workspace root, under door 5. No migration. |
| readers | `HarnessWorkspaceFilesTab` reads `truncated` (dropped today). The `fileSelected` output keeps firing for every file activation, for any host that binds it. The existing `files/list`, `files/read`, `files/raw` and `files/meta` routes keep their contracts. |
| open-with contract | `POST /open-with/launch` and its AC 7 stay unchanged (a `path` key still answers `400`). Two new routes carry the per-file path (door 4). |

```mermaid
erDiagram
    WorkspaceRecord ||--o{ WorkspaceFileEntry : "lists"
    WorkspaceRecord ||--o{ SearchPreferences : "keyed by root in localStorage"
    WorkspaceRecord ||--o{ OpenWithPathRequest : "resolved by workspaceId"
```

New: nothing persisted on the server - read only. `SearchPreferences` is a client
`localStorage` entry. One-way constraints: the storage key and shape (door 5).

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Loading : expand
    Loading --> Ready : list 200
    Loading --> Failed : list error
    Ready --> Refreshing : change frame or reload
    Refreshing --> Ready : list 200 (rows kept while listing)
    Refreshing --> Failed : list error (known rows kept)
    Failed --> Loading : reload
    Ready --> Collapsed : collapse
    Failed --> Collapsed : collapse
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /workspaces/:workspaceId/files/search` | `q` (1-256 chars), `exclude` (repeatable, at most 64, each a normalized rule), `hidden` (`true`/`false`, default `false`), `gitignore` (`true`/`false`, default `true`) | `{ query, matches: [{ path, type }], count, truncated, incomplete }`, `path` workspace-relative with `/` | `200`, `400`, `401`, `404`, `503` | Harness REST clients (bearer token when configured, loopback bind otherwise). A missing token gets `401`, an unknown workspace `404`, invalid input `400`, and a timed-out walk `503` |
| `GET /workspaces/:workspaceId/files/changes` | none | SSE: `ready` once, then `change` frames `{ dirs: string[] }` or `{ reset: true }` | `200`, `401`, `404`, `429` | Harness REST clients as above. An unknown workspace gets `404`. The ninth concurrent stream per workspace gets `429` |
| `GET /workspaces/:workspaceId/files/download` | `path` | raw bytes, `Content-Type: application/octet-stream`, `Content-Disposition: attachment` | `200`, `400`, `401`, `403`, `404`, `413` | Harness REST clients as above. An escape gets `403`, a missing entry `404`, a directory `400`, and a file above `maxReadBytes` `413` |
| `POST /open-with/launch-path` | `{ workspaceId, appId, path }` only | `{ opened: true, appId, appName }` | `201`, `400`, `401`, `403`, `404`, `502` | Loopback callers that also pass the REST rule. Non-loopback gets `403`, a path escape `403`, an unknown workspace or entry `404`, a bad body or undiscovered app `400`, and a launch failure `502` |
| `POST /open-with/reveal` | `{ workspaceId, path }` only | `{ revealed: true }` | `201`, `400`, `401`, `403`, `404`, `502` | Same as `launch-path` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Workspace search route | `GET /workspaces/:workspaceId/files/search?q=<text>&exclude=<rule>&exclude=<rule>&hidden=false&gitignore=true` -> `200 { query, matches: [{ path, type: "file" \| "directory" }], count, truncated, incomplete }`. Budgets: `maxResults` 512, listed-entry cap 100000, deadline 30000 ms (dsh `api/workspace-files/src/index.ts:228-233`). `.gitignore` is applied through `git ls-files -co --exclude-standard -z` spawned without a shell. | Extending `GET /files/search` of the files plugin: it indexes only the server-configured root, not a workspace id. Bundling ripgrep as dsh does: a new binary dependency, while `rg` exists only on this machine. |
| 2. Workspace change stream | `GET /workspaces/:workspaceId/files/changes` SSE. Frames are `ready`, then `change` `{ dirs: ["<rel dir>", ...] }` (root is `"."`), coalesced over 200 ms, and `{ reset: true }` past 256 dirs in one window. One recursive `fs.watch` per workspace with reference counting, closed on the last disconnect. At most 8 streams per workspace. | One watch per expanded directory as dsh does: one SSE connection per directory runs out the browser's six HTTP/1.1 connections per origin. A new `chokidar` dependency: `fs.watch` recursive is native on Node 24, and `SkillFsProvider` already uses `fs.watch`. |
| 3. Download route | `GET /workspaces/:workspaceId/files/download?path=<rel>` -> bytes with `application/octet-stream`, `Content-Disposition: attachment; filename="<sanitized>"; filename*=UTF-8''<encoded>`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: no-store`. Capped by `maxReadBytes` through `WorkspaceFiles.raw`. | Widening `files/raw` beyond images: it is an inline preview route that refuses non-images with `415` on purpose. |
| 4. Per-file open-with routes | `POST /open-with/launch-path` with body exactly `{ workspaceId, appId, path }`, and `POST /open-with/reveal` with body exactly `{ workspaceId, path }`. `path` is workspace-relative. Before resolution, NUL, absolute paths (`/`, `~`, drive letters), `..` segments and paths over 4096 chars are refused (`400`). The path is then resolved with `realpath` and refused when outside the workspace root, a symlink target included (`403`), and it must exist (`404`). Replies never carry an absolute path. Reveal argv: Linux discovered file manager with the parent directory, macOS `open -R <path>`, Windows `explorer.exe /select,<path>`. All are spawned with `shell: false`. | Adding `path` to `POST /open-with/launch`: open-with AC 7 makes a `path` key a `400`, and its door 2 promises the route never takes a path. |
| 5. Search preference storage | `localStorage` key `dcf-harness-workspace-files-search.v1`, value `{ "<workspace root>": { rules?: [{ path, enabled }], showHidden?: boolean, respectGitignore?: boolean } }`. Only fields that differ from the defaults are stored, and a missing or malformed field reads as its default (dsh `search-rules.ts:174-220`). | A server settings group: the owner did not ask for cross-device sync, and the settings row is shared by every client. |

- Nothing else in this change is hard to reverse.

## Criteria

### S1: Tree in place (P1)

The tab lists the workspace as a dsh tree: it expands in place, puts folders first in natural
order, draws icons, hides hidden entries by default, gives each level its own state line and uses
the dsh row geometry.

**Acceptance Criteria**

1. WHEN the tab opens for a workspace THEN it SHALL list the root, with no up button and no back-stack. WHEN the user activates a collapsed folder row THEN that folder SHALL expand in place below its row, keep every other expanded folder expanded, and set `aria-expanded="true"` on the row. Activating it again SHALL collapse it and its descendants.
2. The tab SHALL order every level folders first, then the rest, each by `Intl.Collator(undefined, { numeric: true, sensitivity: "base" })` (dsh `FileTree.tsx:136-195`).
   - `file10`, `file2`, `B`, `a/` (folder) -> `a/`, `B`, `file2`, `file10`; `Zeta/` and `alpha/` -> `alpha/`, `Zeta/`
3. The tab SHALL draw a closed-folder icon on a collapsed folder and an open-folder icon on an expanded one. A file SHALL get a 16 px file-type icon chosen by extension.
   - `.ts` -> code; `.md` -> markdown/text; `png` -> image; `.json` -> json; `Makefile` -> generic file
4. WHILE show-hidden is off (the default) the tab SHALL leave out every entry whose name starts with `.`, and the subtree below a hidden folder. WHEN the user presses the eye control THEN hidden entries SHALL be drawn subdued and the control SHALL report `aria-pressed="true"`.
5. The tab SHALL give each directory exactly one state line from `FileSystemService.list`:
   - while its first listing is pending, a loading line
   - an empty listing, an empty line
   - a listing whose every entry is hidden while hidden entries are off, a hidden-only line
   - `truncated: true`, a truncated line after the drawn entries
   - a failed listing, a failure line by code: `FS_NOT_FOUND` -> not found, `FS_PATH_ESCAPE` -> outside the workspace, `FS_NOT_DIRECTORY` -> not a directory, any other error -> "Read failed: <message>"
   A failed re-list SHALL keep the entries already drawn.
6. The tab SHALL indent each nested level by 22 px (`calc(16px + 6px)`, dsh `FileTree.module.css:9-10`). Each row button SHALL span the full row width with a hover fill on the whole row, inner padding `5px 10px`, a 6 px icon-label gap and a single-line label with ellipsis. The current row SHALL get the active fill. Every colour SHALL come from palette tokens with its `dark:` pair.
7. IF an entry is a symlink or another non-file, non-directory type THEN the tab SHALL draw it with no expand and no open action and SHALL NOT descend into it.

### S2: Workspace search (P1)

The search field finds files and folders across the whole workspace, with highlight, a count,
exclusions, a hidden-entries filter and `.gitignore` respect.

**Acceptance Criteria**

8. WHEN the user types a query with more than whitespace THEN the tab SHALL call `GET /workspaces/:id/files/search` with the trimmed `q`, every enabled exclusion rule as `exclude`, `hidden` from the eye and `gitignore` from the settings. It SHALL draw the matches as a tree pruned to them, every level expanded, each occurrence of the query in a name wrapped in `<mark>` ignoring case, and a polite live line `Results: <count>`. A new query or preference change SHALL abort the running request. Clearing the field (clear control or Escape) SHALL draw the tree again with its expansion as it was.
9. WHEN the search route runs THEN a query without `/` SHALL match entry names and a query with `/` SHALL match workspace-relative paths, both ignoring case. A rule without `/` SHALL exclude every entry of that name at any depth, and a rule with `/` SHALL exclude that one path. An excluded, hidden (when `hidden=false`) or ignored directory SHALL never be entered.
   - `q=app` matches `src/App.ts` and folder `apps`; `q=src/app` matches `src/app.ts` but not `lib/app.ts`; `exclude=node_modules` skips `a/node_modules/x.js`; `exclude=src/gen` skips `src/gen` but not `lib/gen`
10. IF `gitignore=true` and the workspace is inside a git repository THEN the route SHALL leave out the entries `git ls-files -co --exclude-standard` excludes. IF the workspace is not in a git repository THEN `.gitignore` SHALL NOT apply.
    - `dist/` listed in `.gitignore` -> `dist/main.js` absent with `gitignore=true`, present with `gitignore=false`; the same tree with no `.git` -> present
11. The route SHALL return at most 512 matches with `truncated: true` when more matched, and SHALL set `incomplete: true` when the walk passed 100000 entries or a directory could not be read. IF the walk passes 30000 ms THEN it SHALL answer `503` `WorkspaceSearchTimeout`. The walk SHALL NOT follow a symlink.
    - 513 matching files -> 512 matches, `truncated: true`, `count: 512`; a symlink `link -> /etc` -> no `link/passwd` match
12. IF `q` is empty, longer than 256 characters or contains NUL, or there are more than 64 `exclude` values, or any `exclude` value fails dsh `normalizeRulePath` (empty, NUL, absolute, `.` or `..` segment, glob character `* ? [ ] { } !`) THEN the route SHALL answer `400` `ValidationError` and walk nothing. An unknown workspace SHALL answer `404`.
    - `exclude=../x` -> `400`; `exclude=*.log` -> `400`; `exclude=/etc` -> `400`; `exclude=./dist/` -> accepted as `dist`
13. WHEN the user opens search settings THEN a panel SHALL list the exclusion rules newest first, each with an enable checkbox, its path and a remove control. It SHALL have an add field that refuses invalid paths with the dsh reason text, a "Respect ignore files (.gitignore, etc.)" checkbox (checked by default), and a restore control shown only while the list differs from the dsh default list (`search-rules.ts:48-51`). Rule edits SHALL be saved when the panel closes. The eye and the `.gitignore` checkbox SHALL save at once.
14. WHEN a search returns no match THEN the tab SHALL show "No matches", plus an information control naming the filters that were on (hidden, excluded, ignored). It SHALL show the truncated line when `truncated` and the incomplete line when `incomplete`. A failed search SHALL show the reason and a Retry control instead of an empty result.

### S3: Header, reload and live refresh (P1)

The header shows the workspace path and the tab controls, and expanded levels follow the disk.

**Acceptance Criteria**

15. WHEN the tab renders for a workspace THEN its header SHALL show, in order:
    - the workspace root path, with subdued directories and a primary final segment; a clipped path keeps its trailing characters and shows the full path on hover
    - a reload control
    - a search toggle that expands or hides the search bar and focuses the field when it opens
    - the open-with split button of the open-with plugin, given this workspace's `workspaceId` and path
16. WHEN the user presses reload THEN the tab SHALL re-list the root and every expanded directory in place, keeping drawn rows until each answer arrives. WHILE the search field holds text it SHALL also run the search again.
17. WHEN a file is created, deleted or renamed inside an expanded directory (root included) THEN the stream SHALL send a `change` frame naming that directory within 1000 ms, and the tab SHALL re-list it with no user action. A change in a collapsed directory SHALL trigger no list request. IF a coalescing window sees more than 256 directories THEN the stream SHALL send `{ reset: true }` and the tab SHALL re-list every expanded directory.
18. IF the change stream fails or closes THEN the tab SHALL keep working without live refresh and reconnect with backoff (1 s, 2 s, 4 s, capped at 30 s). IF a ninth stream is opened for one workspace THEN the server SHALL answer `429`. WHEN the last stream of a workspace closes THEN its `fs.watch` handle SHALL be closed.

### S4: Context menus (P1)

File and folder rows open the dsh menus. Per-file opening reuses the open-with discovery through
the per-file routes.

**Acceptance Criteria**

19. WHEN the user opens the context menu of a file row (right-click or the keyboard menu key) THEN a menu SHALL list, in order: Open in sidebar, Open in float, Show in folder (Finder on macOS), Open in <default app name>, Copy path, a separator, Add to chat, a separator, Download, Save as... Each item SHALL have an icon and a label. WHEN the user opens the menu of a folder row THEN it SHALL list Show in folder and Copy path. Escape SHALL close either menu and return focus to the row.
20. WHEN the user chooses an item THEN the tab SHALL do the following:
    - Open in sidebar: open the file view in the tab
    - Open in float: open the file view with the right shell region set to `floating`
    - Show in folder: post `POST /open-with/reveal` with `{ workspaceId, path }`
    - Open in <app>: post `POST /open-with/launch-path` with `{ workspaceId, appId, path }`, where `appId` is the workspace `defaultEditor` when it is discovered, else the discovered file manager
    - Copy path: write the absolute path to the clipboard and show a translated confirmation
    - Add to chat: insert `@<relative path>` and a trailing space at the workspace composer caret
    - Download: save the file through `files/download` with an anchor `download`
    - Save as...: use `showSaveFilePicker` where the browser has it, else fall back to Download
    A failure SHALL show a `role="alert"` message naming the action and the reason.
21. IF `POST /open-with/launch-path` or `/open-with/reveal` gets a body with any key outside its exact shape, a `path` containing NUL, an absolute `path` (`/x`, `~/x`, `C:\x`), a `..` segment or more than 4096 characters THEN it SHALL answer `400` and launch nothing. IF the realpath of `path` falls outside the workspace root (a symlink to `/etc` included) THEN it SHALL answer `403`. IF the entry does not exist THEN it SHALL answer `404`. IF the peer is not loopback THEN it SHALL answer `403` before any lookup, as open-with AC 8 does. No reply SHALL contain an absolute path.
    - `{ workspaceId, path: "src/a.ts" }` -> `201`; `path: "../etc/passwd"` -> `400`; `path: "link"` where `link -> /etc` -> `403`; `path: "missing.ts"` -> `404`; `{ workspaceId, path, command: "rm" }` -> `400`
22. WHEN reveal runs THEN `buildRevealSpec` SHALL build `open -R <abs>` on macOS, `explorer.exe /select,<abs>` on Windows, and on Linux the discovered file manager with the parent directory. It SHALL be spawned with `shell: false`. WHEN launch-path runs THEN `buildLaunchSpec` SHALL substitute the file's absolute path for the `%f`/`%F`/`%u`/`%U` codes.
23. IF `GET /workspaces/:id/files/download` gets a `path` that escapes the root (`403`), is missing (`404`), is a directory (`400`) or is above `maxReadBytes` (`413`) THEN it SHALL send no bytes. A served file SHALL carry the five headers of door 3.
24. IF the open-with plugin is disabled (its routes answer `404`) THEN the file menu SHALL leave out Show in folder and Open in <app>, the folder menu SHALL leave out Show in folder, and the header SHALL render no opener.

### S5: Keyboard and current file (P2)

The tree is usable from the keyboard, and the file on view is marked and revealed.

**Acceptance Criteria**

25. WHEN focus is in the search field and the user presses ArrowDown THEN focus SHALL move to the first drawn row. ArrowDown and ArrowUp SHALL move between rows in document order, ArrowUp on the first row SHALL return to the field, and Enter on a row SHALL act as a click. A key with a modifier or during IME composition SHALL be ignored.
26. WHEN the user presses Ctrl+P (Cmd+P on macOS) while the workspace page has focus THEN the browser print dialog SHALL be prevented, the Files tab SHALL be shown, the search bar SHALL open and the search field SHALL take focus.
27. WHILE a file is on view in the file view THEN its row SHALL carry `aria-current="true"` and the active fill. WHEN the file view shows a file whose ancestors are collapsed THEN the tab SHALL expand them one level at a time and scroll the row into view. IF the user collapses an ancestor during that reveal THEN the reveal SHALL end.

### S6: File view beside the tree (P2)

A file opens in its own view with the tree beside it, as dsh opens a file in its own tab.

**Acceptance Criteria**

28. WHEN the user activates a file row THEN the tab SHALL replace the inline preview below the list with a file view (path header plus `HarnessFilePreviewComponent`), and the tree SHALL stay beside it. `fileSelected` SHALL still emit the entry. A close control SHALL return to the tree alone.
29. WHILE the file view is shown the tree's layout SHALL follow the measured row width:
    - 560 px or more: beside the view, taking width from it
    - from 400 px up to 560 px: floating over its right part
    - under 400 px: covering the whole row
    The default width SHALL be 260 px, clamped to at least 180 px and to the row width minus
    room for a 320 px view (dsh `store.ts:19-58`, `navigator-layout.ts:4`).
30. WHEN the user drags the separator, or presses ArrowLeft or ArrowRight on it (20 px per step), Home (minimum) or End (maximum), THEN the tree width SHALL change within the clamp. The separator SHALL expose `role="separator"`, `aria-orientation="vertical"` and `aria-valuemin`, `aria-valuemax` and `aria-valuenow`. A toggle SHALL hide and show the tree and report `aria-expanded`.
31. The system SHALL keep every new UI string exist with a non-empty value under `harness.workspaces.files.*` in both `src/frontend/src/assets/i18n/en.json` and `pt.json`.

## Out of scope

| Excluded | Why |
| --- | --- |
| Rename, delete, create, drag-and-drop in the tree | dsh lists them as not supported ("Listing only", `ui-sidebar-files/README.md:113`). |
| Content (full-text) search | dsh searches names and paths only. |
| `.ignore` files and global Git excludes beyond what `git ls-files --exclude-standard` applies | `--exclude-standard` already covers `.gitignore`, `.git/info/exclude` and `core.excludesFile`. `.ignore` is a ripgrep-only convention and would need ripgrep. |
| Changes to `POST /open-with/launch`, open-with discovery or its Default editor setting | Delivered by the open-with spec. This feature adds routes beside it and does not respecify it. |
| Windows hidden-file attribute | dsh judges hidden by a leading `.` except on a Windows host. The harness keeps the name rule only. |
| A library context-menu component in `@decaf-ts/for-angular` | The library has none. The menu is built in `src/ui` from `ngx-decaf-dropdown`, and the gap needs a library ticket (open decision 5). |
| Copy image, open URL and other dsh menu targets that are not file or folder rows | Not part of the files tab rows. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Visual parity source | Criteria carry the dsh CSS values cited by file and line. No capture binds until the owner supplies dsh screenshots. | No dsh capture came with the request, and the reference is source code. | n |
| Per-file open-in-app | New routes `POST /open-with/launch-path` and `POST /open-with/reveal` in the open-with plugin (door 4) | Keeps open-with AC 7 and door 2 true. Reuses discovery, loopback and launcher. | n |
| Search engine | Node walk in `WorkspaceSearch` plus `git ls-files -co --exclude-standard -z` for `.gitignore`, no new dependency | `rg` is not a harness dependency, and `ignore`/`chokidar` are only transitive. | n |
| Watch transport | One SSE stream per workspace over one recursive `fs.watch` | The browser connection limit rules out one stream per directory. Node 24 has recursive watch on Linux, macOS and Windows. | n |
| Auto refresh toggle | Always on, no toggle drawn | dsh keeps its toggle hidden (`README.md:71`). | n |
| Ctrl+P binding | Mod+P on the workspace page, overriding print, on web too | dsh uses Mod+P on desktop and Mod+Alt+P on web. The harness is a web client, but the owner names Ctrl+P. | n |
| Open in float | Opens the file view with the right shell region in `floating` position (`right.component.ts:29`) | The harness shell already has a floating right-region mode, and has no separate float tab host. | n |
| Copy path value | Absolute path: the workspace root joined with the relative path | dsh `menu.copyPath` copies the absolute path. | n |
| Add to chat format | `@<relative path>` token, the files plugin mention syntax | The server already expands `@path` mentions (`plugins/files/src/backend/mention.ts`). | n |
| Hidden rule | A name starting with `.` | dsh `isHiddenEntry` (`search-rules.ts:231-233`). | n |
| Listing entry cap | Keep `maxListEntries` 1000 (dsh uses 2000) and show the truncated line | Existing server limit, and the truncated line makes the cut visible. | n |
| Search preferences scope | Per workspace root, in browser `localStorage` (door 5) | Same as dsh. No server state. | n |

**Open questions:**

1. `blocks go-live` - Visual parity evidence: should the owner supply dsh screenshots of the
   tree, the search, the menus and the file view as binding captures? Recommended: yes. Until
   then, parity is checked against the cited CSS values only.
2. `blocks` - Per-file open-with door: the plan adds `POST /open-with/launch-path` and
   `POST /open-with/reveal` to the open-with plugin, or amends open-with to accept a path.
   Recommended: the new routes (door 4). Record the answer as an AD in
   `workdocs/ai/specs/STATE.md`.
3. `open` - Search through a Node walk plus `git ls-files`, or ship ripgrep as a dependency.
   Recommended: the Node walk.
4. `open` - Ctrl+P on web overrides the browser's print. Recommended: override it on the
   workspace page only.
5. `open` - Context-menu gap in `@decaf-ts/for-angular`: the menu is built in `src/ui` on
   `ngx-decaf-dropdown`, and a library ticket must be filed. Recommended: file the ticket.
6. `open` - Doors 1, 2, 3 and 5 reach past this feature (new public routes and a client storage
   key). Recommended: record them as ADs in `workdocs/ai/specs/STATE.md` on approval.

## Differences from the source

None - no capture binds yet (open question 1). The dsh source code is the reference, and every
known departure is an `Out of scope` row or an `Assumptions` row.

## Sources

- Owner request 2026-12-21: the workspace files tab equal to the dsh one in functionality and
  appearance. The open-with plugin is treated as delivered and reused for open-in-app and
  show-in-folder. Binding for scope.
- dsh reference (non-modifiable): `upstream/packages/client/ui-sidebar-files/src/client/`
  (`FileTree.tsx`, `FileNavigator.tsx`, `workspace-tree.ts`, `directory-node.ts`, `store.ts`,
  `search-rules.ts`, `search-workspace.ts`, `locales.ts`, `FileTree.module.css`,
  `FilesBody.module.css`, `index.ts` shortcut), `README.md`;
  `upstream/packages/api/workspace-files/src/index.ts` and `search.ts`;
  `upstream/packages/client/ui-file-actions/src/client/context-menus.tsx`,
  `ui-open-in-app/src/client/context-menus.tsx`, `ui-reference/src/client/context-menu.ts`.
  Reference for behaviour and CSS values.
- `workdocs/ai/specs/features/open-with-plugin/plan.md` and `checks.md`, the delivered premise
  (AC 7 and AC 8, doors 2 and 5).
- Harness code read: `src/ui/harness/workspaces/harness-workspace-files-tab/*`,
  `plugins/workspaces/src/index.ts`, `src/server/controllers/workspace-files.controller.ts`,
  `src/core/workspace/WorkspaceFiles.ts`, `src/core/tools/FileSystemService.ts`,
  `plugins/files/src/backend/http/FilesController.ts`, `plugins/files/src/backend/mention.ts`,
  `src/frontend/src/app/plugins/right-panel.registration.ts`,
  `src/frontend/src/app/components/shell/right/right.component.ts`.

## Skills

| Skill | Why it applies |
| --- | --- |
| `harness-ui-components` (repo) | Placement: every UI component lives in `src/ui/harness` (`@harness/ui`). |
| `decaf-angular-consumer` (repo) | The tab is a consumer screen that uses library components first and follows the gap workflow for the missing context menu. |
| `decaf-angular-component` (repo) | New and rebuilt components in `src/ui` need the `theme.ts` class map, `@Dynamic`, naming and the `dcf-` prefix. |
| `decaf-angular-styling` (repo) | Tailwind 4 tokens with `dark:` pairs, for the dsh geometry and fills. |
| `decaf-angular-testing` (repo) | The Angular `*.spec.ts` beside the tab and the helpers. |
| `harness-plugin` (repo) | The inspector-tab contribution and the new open-with plugin routes. |
| `angular` (global) | Signals, OnPush, keyboard handling and SSE consumption in a standalone component. |
| `frontend-design` (global) | The mandatory frontend gate, held to the existing kit and dsh. |
| `accessibility-audit` (global) | Tree roles, `aria-expanded`/`aria-current`, the separator, menus and live regions (WCAG 2.2 AA). |
| `typescript` (global) | Pure helpers and the backend search and watch modules. |
| `security-check` (global) | Path confinement, symlink refusal, input limits and spawn without a shell on the new routes. |

Not applicable: `decaf-angular-pages` (no new route or page), `decaf-angular-renderer` (no model
rendering), `decaf-angular-route-access` (no access rule), `decaf-angular-storybook` (no
stories).
