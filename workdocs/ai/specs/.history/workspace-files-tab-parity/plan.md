# Workspace files tab parity

**Approved**: 2026-12-21 - user: "commands-parity, hooks-parity, skills-parity e workspace-files-tab-parity pode aprovar" (the open questions were not answered one by one: the recommended option of each was applied)

**Approved** (amend 1 - API slices in scope, verbatim): 2026-12-21 - user: "as que eu aprovei, sim, sao coisas novas"

**Approved** (amend 2 - placement, verbatim): 2026-12-21 - user: "a de arquivos hoje so fica la, mas eh um plugin pode ficar onde for chamado" ("la" is the right panel; it replaces the earlier topbar decision)

**Approved** (amend 4, verbatim): 2026-12-22 - user: "[...] tu ta pegando a porra das coisas do lugar errado, ja to vendo que vai ter que refazer. [...]"

**Amend 4 in one line**: `amendment-1.md` is approved and wins over this file where they differ. A criterion that starts with "(Replaced by ...)" or "(Changed by ...)" is kept for its number only, or read with the amendment.

**Amend 3 - owner plugin, verbatim**: 2026-12-21 - user: "veja que ja temos plugin pra isso dos arquivos, eh fazer por cima do nosso e nao escrever outro!, presta atenção. trazendo de lá a parte de edição e outras funcionalidades que nao temos", then "OU MELHOR PARIDADE DE COMPORTAMENTO". Building on `plugins/files` is applied here. Editing and the other missing behaviours are in `amendment-1.md`, approved on 2026-12-22 (amend 4).

## Problem

The workspace files component `HarnessWorkspaceFilesTab`
(`src/ui/harness/workspaces/harness-workspace-files-tab/`) never reaches the screen. The right panel
already has a Files card, but it is a stub: `src/frontend/src/app/plugins/panel-stubs.registration.ts`
registers `stub.files` with a placeholder component. The only other contribution, `workspaces.files`
(`kind: "inspectorTab"`, `plugins/workspaces/src/index.ts`), has no host that renders it.

The component also lags the dsh files tab. It shows one directory at a time: opening a folder
replaces the list, and an up button walks a back-stack. Rows come in the raw byte order of the server
(`src/core/tools/FileSystemService.ts`, `list`), with a `▸` or `·` glyph instead of icons. Dot-files
are always listed, and the `truncated` flag of the listing is never read. There is no search, reload
control, live refresh, context menu, keyboard navigation or current-file mark. A file opens in an
inline preview below the list.

The harness has a files plugin, `plugins/files` (`@decaf-ts/harness-files`), with a workspace walker,
a path-confined opener and the `@path` mention syntax, but the files component does not use it and
its Angular code lives outside it.

The dsh files tab differs from ours:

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

Who pays: every harness user who browses a workspace. Clicking Files today shows a placeholder. The
owner request (2026-12-21) asks for the tab to equal dsh "in functionality and appearance", later
restated as behaviour parity. The source gives no other evidence.

When this ships, the Files card of the right panel opens the workspace tree with the behaviours listed
above, built on our files plugin and with our tokens and components.

## Shape

This reuses the following and duplicates none of them:

- the core routes `files/list`, `files/read`, `files/raw` and `files/meta`
  (`WorkspaceFilesController`), unchanged
- the files plugin: `indexWorkspace` (`plugins/files/src/backend/files.ts`) as the search walk,
  `FileSearchService`, `resolveOpenTarget` for realpath confinement, `FileOpenService` for reveal, and
  the `@path` mention syntax (`backend/mention.ts`)
- the open-with plugin (delivered) for the header opener, application discovery and launcher
- the right panel registry (`registerRightPanelEntry`), as the terminal and the browser use it
- `HarnessWorkspaceFilesTab`, moved into the plugin, and `HarnessFilePreviewComponent` through
  `@harness/ui`. The preview stays in core: `HarnessWorkspacesPage` (core) uses it, and core may not
  import a plugin
- the terminal plugin as the model of a plugin-owned UI: transport interface in `shared/`, token and
  default client in `ui/transport/`
- the library `ngx-decaf-button`, `ngx-decaf-icon` (Tabler sprite), `ngx-decaf-dropdown`,
  `ngx-decaf-dropdown-item` and `ngx-decaf-searchbar`

No new Angular component is planned: the tree, menus, search settings panel and file view are parts of
the moved `HarnessWorkspaceFilesTab`. Rules that change an outcome run in pure modules: tree order,
hidden filter, level state, match ranges and icons in `ui/helpers/files-tree.ts`; the width rules in
`ui/helpers/navigator-layout.ts`; stored preferences in `ui/helpers/search-preferences.ts`; exclusion
rules in `shared/search-rules.ts`, used by both the client and the server.

0. The right panel opens `files.panel` and mounts `HarnessWorkspaceFilesTab` (exists, moved and
   rebuilt) with the inputs of AC 33.
1. The component lists the root through the transport of door 6; the default client calls the
   existing `GET /workspaces/:id/files/list`.
2. Expanding a folder row lists that directory with the same route. The tree draws only the expanded
   levels.
3. While visible, the component opens the change stream of door 2. The plugin controller subscribes
   in the watch service, which holds one non-recursive `fs.watch` per named directory with reference
   counting and sends coalesced `{ dirs }` frames. The component re-lists each directory named.
4. Typing in the search field calls the search route of door 1. `FileSearchService` (exists,
   extended) walks the workspace with `indexWorkspace` (exists, extended) under the exclusions,
   hidden and `.gitignore` filters and the budgets.
5. Download and Save as... call the route of door 3. The plugin confines the path with
   `resolveOpenTarget` (exists) and streams the bytes as an attachment.
6. Show in folder posts to `POST /files/open` (exists, extended by door 4). Open in an application
   posts to `POST /open-with/launch-path` (door 4), which reuses discovery, the loopback rule and
   `launchDetached` (exists).
7. Add to chat calls the chat token of door 6. The harness host provides it and inserts the mention
   at the composer caret.
8. Activating a file row opens the file view inside the component: `HarnessFilePreviewComponent`
   (exists) beside the tree.
9. Out: the drawn tree, search results, the file view, change frames, attachment bytes and detached
   application processes. Search preferences go to browser `localStorage` (door 5).

```mermaid
sequenceDiagram
    participant R as HarnessRightPanelComponent (exists, edited)
    participant T as HarnessWorkspaceFilesTab (exists, moved)
    participant X as default transport client (new, door 6)
    participant L as WorkspaceFilesController (exists, core)
    participant C as FilesWorkspaceController (new, files plugin)
    participant S as FileSearchService (exists, extended)
    participant W as FileWatchService (new, files plugin)
    participant F as FilesController and FileOpenService (exist, extended)
    participant O as OpenWithController (exists, extended)
    participant P as HarnessFilePreviewComponent (exists)
    R->>T: 0. mount with workspaceId and paths
    T->>X: 1-2. list(path)
    X->>L: GET /workspaces/:id/files/list
    L-->>T: entries + truncated
    X->>C: 3. GET /workspaces/:id/files/changes (SSE)
    C->>W: subscribe(directories)
    W-->>T: 3. change { dirs }
    X->>C: 4. GET /workspaces/:id/files/search
    C->>S: walk with filters and budgets
    S-->>T: matches, count, truncated, incomplete
    X->>C: 5. GET /workspaces/:id/files/download
    C-->>T: attachment bytes
    X->>F: 6. POST /files/open (reveal)
    X->>O: 6. POST /open-with/launch-path
    T->>R: 7. addReference through the host token
    T->>P: 8. file view beside the tree
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "Workspace files tab" was a one-level browser with an inline preview that no host rendered. It is now plugin UI: a tree navigator with a file view that any host can mount. |
| ownership | The component moves from `src/ui/harness/workspaces/` to `plugins/files/src/ui/` and is imported as `@decaf-ts/harness-files/ui`. `@harness/ui` stops exporting it. Class name and selector stay, as for the terminal. |
| stored data | Nothing server-side. Search preferences persist in browser `localStorage` per workspace root (door 5). No migration. |
| readers | The four core file routes keep their contracts. `GET /files/search` (the `@` picker index) keeps its contract. `POST /files/open` without `workspaceId` keeps its contract. |
| right panel host | It supplies three more host inputs (`workspaceId`, `workspacePath`, `defaultEditor`) and accepts a request to open an entry. |

```mermaid
erDiagram
    WorkspaceRecord ||--o{ WorkspaceFileEntry : "lists"
    WorkspaceRecord ||--o{ SearchPreferences : "keyed by root in localStorage"
    WorkspaceRecord ||--o{ FileOpenRequest : "resolved by workspaceId"
```

New: nothing persisted on the server - read only. `SearchPreferences` is a client `localStorage`
entry. One-way constraints: the storage key and shape (door 5) and the public transport and chat
tokens (door 6).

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

All three `GET` routes are served by the files plugin. While it is disabled they answer `404`.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /workspaces/:workspaceId/files/search` | `q` (1-256 chars), `exclude` (repeatable, at most 64, each a normalized rule), `hidden` (`true`/`false`, default `false`), `gitignore` (`true`/`false`, default `true`) | `{ query, matches: [{ path, type }], count, truncated, incomplete }`, `path` workspace-relative with `/` | `200`, `400`, `401`, `404`, `503` | Harness REST clients (bearer token when configured, loopback bind otherwise). A missing token gets `401`, an unknown workspace `404`, invalid input `400`, a timed-out walk `503` |
| `GET /workspaces/:workspaceId/files/changes` | `dir` (repeatable, 1-64 workspace-relative directories, `.` is the root) | SSE: `ready` once, then `change` frames `{ dirs: string[] }` | `200`, `400`, `401`, `403`, `404`, `429` | Harness REST clients as above. An unknown workspace gets `404`, an escape `403`, the ninth concurrent stream per workspace `429` |
| `GET /workspaces/:workspaceId/files/download` | `path` | raw bytes, `Content-Type: application/octet-stream`, `Content-Disposition: attachment` | `200`, `400`, `401`, `403`, `404`, `413` | Harness REST clients as above. An escape gets `403`, a missing entry `404`, a directory `400`, a file above the limit `413` |
| `POST /files/open` | with a workspace: `{ workspaceId, path, action }` only, `action` `open` or `reveal` | `{ opened: true, path, action, dryRun }`, `path` workspace-relative | `201`, `400`, `401`, `403`, `404`, `502` | Loopback callers that also pass the REST rule. Non-loopback gets `403`, a path escape `403`, an unknown workspace or entry `404`, a bad body `400`, a launch failure `502` |
| `POST /open-with/launch-path` | `{ workspaceId, appId, path }` only | `{ opened: true, appId, appName }` | `201`, `400`, `401`, `403`, `404`, `502` | Same as `POST /files/open`; an undiscovered application gets `400` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Workspace search route (superseded by door 1 of `amendment-1.md`) | `GET /workspaces/:workspaceId/files/search?q=<text>&exclude=<rule>&exclude=<rule>&hidden=false&gitignore=true` -> `200 { query, matches: [{ path, type: "file" \| "directory" }], count, truncated, incomplete }`, served by the files plugin. Budgets: `maxResults` 512, entry cap 100000, deadline 30000 ms. `.gitignore` is applied through `git ls-files -co --exclude-standard -z` spawned without a shell. | A second walker in `src/core/workspace`: the plugin has one (owner, amend 3). Bundling ripgrep: a new binary dependency. |
| 2. Workspace change stream | `GET /workspaces/:workspaceId/files/changes?dir=.&dir=src` SSE. Frames are `ready`, then `change` `{ dirs: ["<rel dir>", ...] }`, coalesced over 200 ms. One non-recursive `fs.watch` per named directory with reference counting, at most 64 directories per stream and 8 streams per workspace. | One recursive `fs.watch` per workspace, the first version of this door: on this repository it blocked the server for 2.9 s and took 233535 inotify watches (`evidence/recursive-watch-probe.md`). One stream per directory: it runs out the six connections per origin of the browser. |
| 3. Download route | `GET /workspaces/:workspaceId/files/download?path=<rel>` -> bytes with `application/octet-stream`, `Content-Disposition: attachment; filename="<sanitized>"; filename*=UTF-8''<encoded>`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: no-store`. Limit `files.download.maxBytes`, 33554432 by default. | Widening `files/raw` beyond images: it is an inline preview route that refuses non-images with `415` on purpose. The 1 MiB read limit of the core routes: dsh saves files up to 32 MiB. |
| 4. Per-file open routes | `POST /files/open` accepts `workspaceId` beside `path` and `action`; with it the body is exact, the peer must be loopback and the reply path is relative. `POST /open-with/launch-path` takes exactly `{ workspaceId, appId, path }`. `path` is workspace-relative; NUL, absolute paths, `..` segments and paths over 4096 chars are refused before resolution, then the realpath must stay inside the root. | `POST /open-with/reveal` with its own argv builder: `FileOpenService` already reveals files on the three platforms. Adding `path` to `POST /open-with/launch`: open-with AC 7 makes a `path` key a `400`. |
| 5. Search preference storage (superseded by door 6 of `amendment-1.md`) | `localStorage` key `dcf-harness-workspace-files-search.v1`, value `{ "<workspace root>": { rules?: [{ path, enabled }], showHidden?: boolean, respectGitignore?: boolean } }`. Only fields that differ from the defaults are stored, and a missing or malformed field reads as its default. | A server settings group: the owner did not ask for cross-device sync, and the settings row is shared by every client. |
| 6. Host contract of the plugin UI (extended by door 8 of `amendment-1.md`) | `@decaf-ts/harness-files/ui` exports `HarnessWorkspaceFilesTab`, `WORKSPACE_FILES_TRANSPORT: InjectionToken<IWorkspaceFilesTransport>` with a root default, `provideWorkspaceFilesTransport(Class)`, and `WORKSPACE_FILES_CHAT: InjectionToken<{ addReference(path: string): void }>` without a default. Inputs: `workspaceId`, `workspacePath`, `defaultEditor`, `focusRequest`. | Injecting `WorkspaceService`: the component could live in one page only. An output for Add to chat: the right panel mounts through `ngComponentOutlet`, which binds no outputs. |

- Nothing else in this change is hard to reverse.

## Criteria

### S1: Tree in place (P1)

The tab lists the workspace as a dsh tree: it expands in place, puts folders first in natural
order, draws icons, hides hidden entries by default, gives each level its own state line and uses
the dsh row geometry.

**Acceptance Criteria**

1. (Replaced by amendment 1, AC 201, 203.) WHEN the tab opens for a workspace THEN it SHALL list the root, with no up button and no back-stack. WHEN the user activates a collapsed folder row THEN that folder SHALL expand in place below its row, keep every other expanded folder expanded, and set `aria-expanded="true"` on the row. Activating it again SHALL collapse it and its descendants.
2. (Replaced by amendment 1, AC 204.) The tab SHALL order every level folders first, then the rest, each by `Intl.Collator(undefined, { numeric: true, sensitivity: "base" })`.
   - `file10`, `file2`, `B`, `a/` (folder) -> `a/`, `B`, `file2`, `file10`; `Zeta/` and `alpha/` -> `alpha/`, `Zeta/`
3. (Replaced by amendment 1, AC 201, 205.) The tab SHALL draw a closed-folder icon on a collapsed folder and an open-folder icon on an expanded one. A file SHALL get a 16 px file-type icon chosen by extension.
   - `.ts` -> code; `.md` -> markdown/text; `png` -> image; `.json` -> json; `Makefile` -> generic file
4. (Replaced by amendment 1, AC 202.) WHILE show-hidden is off (the default) the tab SHALL leave out every entry whose name starts with `.`, and the subtree below a hidden folder. WHEN the user presses the eye control THEN hidden entries SHALL be drawn subdued and the control SHALL report `aria-pressed="true"`.
5. (Replaced by amendment 1, AC 203, 205; the truncated and failure lines stay.) The tab SHALL give each directory exactly one state line from `FileSystemService.list`:
   - while its first listing is pending, a loading line
   - an empty listing, an empty line
   - a listing whose every entry is hidden while hidden entries are off, a hidden-only line
   - `truncated: true`, a truncated line after the drawn entries
   - a failed listing, a failure line by code: `FS_NOT_FOUND` -> not found, `FS_PATH_ESCAPE` -> outside the workspace, `FS_NOT_DIRECTORY` -> not a directory, any other error -> "Read failed: <message>"
   A failed re-list SHALL keep the entries already drawn.
6. (Replaced by amendment 1, AC 201.) The tab SHALL indent each nested level by 22 px (`calc(16px + 6px)`). Each row button SHALL span the full row width with a hover fill on the whole row, inner padding `5px 10px`, a 6 px icon-label gap and a single-line label with ellipsis. The current row SHALL get the active fill. Every colour SHALL come from palette tokens with its `dark:` pair.
7. (Replaced by amendment 1, AC 205.) IF an entry is a symlink or another non-file, non-directory type THEN the tab SHALL draw it with no expand and no open action and SHALL NOT descend into it.

### S2: Workspace search (P1)

The search field finds files and folders across the whole workspace, with highlight, a count,
exclusions, a hidden-entries filter and `.gitignore` respect.

**Acceptance Criteria**

8. (Replaced by amendment 1, AC 208.) WHEN the user types a query with more than whitespace THEN the tab SHALL call `GET /workspaces/:id/files/search` with the trimmed `q`, every enabled exclusion rule as `exclude`, `hidden` from the eye and `gitignore` from the settings. It SHALL draw the matches as a tree pruned to them, every level expanded, each occurrence of the query in a name wrapped in `<mark>` ignoring case, and a polite live line `Results: <count>`. A new query or preference change SHALL abort the running request. Clearing the field (clear control or Escape) SHALL draw the tree again with its expansion as it was.
9. (Replaced by amendment 1, AC 206, 209.) WHEN the search route runs THEN a query without `/` SHALL match entry names and a query with `/` SHALL match workspace-relative paths, both ignoring case. A rule without `/` SHALL exclude every entry of that name at any depth, and a rule with `/` SHALL exclude that one path. An excluded, hidden (when `hidden=false`) or ignored directory SHALL never be entered.
   - `q=app` matches `src/App.ts` and folder `apps`; `q=src/app` matches `src/app.ts` but not `lib/app.ts`; `exclude=node_modules` skips `a/node_modules/x.js`; `exclude=src/gen` skips `src/gen` but not `lib/gen`
10. (Replaced by amendment 1, AC 209: there is no `.gitignore` filter.) IF `gitignore=true` and the workspace is inside a git repository THEN the route SHALL leave out the entries `git ls-files -co --exclude-standard` excludes. IF the workspace is not in a git repository THEN `.gitignore` SHALL NOT apply.
    - `dist/` listed in `.gitignore` -> `dist/main.js` absent with `gitignore=true`, present with `gitignore=false`; the same tree with no `.git` -> present
11. (Changed by amendment 1, AC 209: 200 matches.) The route SHALL return at most 512 matches with `truncated: true` when more matched, and SHALL set `incomplete: true` when the walk passed 100000 entries or a directory could not be read. IF the walk passes 30000 ms THEN it SHALL answer `503` `WorkspaceSearchTimeout`. The walk SHALL NOT follow a symlink.
    - 513 matching files -> 512 matches, `truncated: true`, `count: 512`; a symlink `link -> /etc` -> no `link/passwd` match
12. (Replaced by amendment 1, AC 206, 209.) IF `q` is empty, longer than 256 characters or contains NUL, or there are more than 64 `exclude` values, or any `exclude` value fails `normalizeRulePath` (empty, NUL, absolute, `.` or `..` segment, glob character `* ? [ ] { } !`) THEN the route SHALL answer `400` `ValidationError` and walk nothing. An unknown workspace SHALL answer `404`.
    - `exclude=../x` -> `400`; `exclude=*.log` -> `400`; `exclude=/etc` -> `400`; `exclude=./dist/` -> accepted as `dist`
13. (Replaced by amendment 1, AC 206, 247.) WHEN the user opens search settings THEN a panel SHALL list the exclusion rules newest first, each with an enable checkbox, its path and a remove control. It SHALL have an add field that refuses invalid paths with the fixed reason text, a "Respect ignore files (.gitignore, etc.)" checkbox (checked by default), and a restore control shown only while the list differs from the default list. Rule edits SHALL be saved when the panel closes. The eye and the `.gitignore` checkbox SHALL save at once.
14. (Replaced by amendment 1, AC 208.) WHEN a search returns no match THEN the tab SHALL show "No matches", plus an information control naming the filters that were on (hidden, excluded, ignored). It SHALL show the truncated line when `truncated` and the incomplete line when `incomplete`. A failed search SHALL show the reason and a Retry control instead of an empty result.

### S3: Header, reload and live refresh (P1)

The header shows the workspace path and the tab controls, and expanded levels follow the disk.

**Acceptance Criteria**

15. (Replaced by amendment 1, AC 207.) WHEN the tab renders for a workspace THEN its header SHALL show, in order:
    - the workspace root path, with subdued directories and a primary final segment; a clipped path keeps its trailing characters and shows the full path on hover
    - a reload control
    - a search toggle that expands or hides the search bar and focuses the field when it opens
    - the open-with split button of the open-with plugin, given this workspace's `workspaceId` and path
16. (Changed by amendment 1, AC 207.) WHEN the user presses reload THEN the tab SHALL re-list the root and every expanded directory in place, keeping drawn rows until each answer arrives. WHILE the search field holds text it SHALL also run the search again.
17. WHILE the tab is visible it SHALL hold one change stream that names the root and the expanded directories, at most 64, in tree order. WHEN a file is created, deleted or renamed directly inside a named directory THEN the stream SHALL send a `change` frame naming that directory within 1000 ms, and the tab SHALL re-list it with no user action. A change in a collapsed directory SHALL trigger no list request. WHEN the expanded set changes THEN the tab SHALL open the stream for the new set before it closes the earlier one.
18. IF the change stream fails or closes THEN the tab SHALL keep working without live refresh and reconnect with backoff (1 s, 2 s, 4 s, capped at 30 s), re-listing the root and every expanded directory after a reconnect. IF a ninth stream is opened for one workspace THEN the server SHALL answer `429`. IF a `dir` value is absolute, holds NUL or a `..` segment, or there are more than 64 THEN it SHALL answer `400`; a `dir` whose realpath leaves the workspace SHALL answer `403`. WHEN the last stream that names a directory closes THEN the `fs.watch` handle of that directory SHALL be closed.

### S4: Context menus (P1)

File and folder rows open the dsh menus. Show in folder reuses `FileOpenService` of the files
plugin; opening in a chosen application reuses the open-with discovery.

**Acceptance Criteria**

19. (Replaced by amendment 1, AC 210.) WHEN the user opens the context menu of a file row (right-click or the keyboard menu key) THEN a menu SHALL list, in order: Open, Show in folder (Finder on macOS), Open in <default app name>, Copy path, a separator, Add to chat, a separator, Download, Save as... ("Open in float" is left out until open question 8 is answered). Each item SHALL have an icon and a label. WHEN the user opens the menu of a folder row THEN it SHALL list Show in folder and Copy path. Escape SHALL close either menu and return focus to the row.
20. (Replaced by amendment 1, AC 210 to 214.) WHEN the user chooses an item THEN the tab SHALL do the following:
    - Open: open the file view inside the Files component
    - Show in folder: post `POST /files/open` with `{ workspaceId, path, action: "reveal" }`
    - Open in <app>: post `POST /open-with/launch-path` with `{ workspaceId, appId, path }`, where `appId` is the workspace `defaultEditor` when it is discovered, else the discovered file manager
    - Copy path: write the absolute path to the clipboard and show a translated confirmation
    - Add to chat: call `addReference` of the chat token the host provides with the workspace-relative path. The harness host inserts `@<relative path>` and a trailing space at the composer caret. IF no host provides the token THEN the menu SHALL leave the item out. IF the path holds whitespace or `@` THEN the item SHALL be disabled, because the mention syntax cannot carry it (dsh disables the item when no mention can be formed)
    - Download: save the file through `files/download` with an anchor `download`
    - Save as...: use `showSaveFilePicker` where the browser has it, else fall back to Download
    A failure SHALL show a `role="alert"` message naming the action and the reason.
21. IF `POST /open-with/launch-path`, or `POST /files/open` carrying a `workspaceId`, gets a body with any key outside its exact shape, a `path` containing NUL, an absolute `path` (`/x`, `~/x`, `C:\x`), a `..` segment or more than 4096 characters THEN it SHALL answer `400` and launch nothing. IF the realpath of `path` falls outside the workspace root (a symlink to `/etc` included) THEN it SHALL answer `403`. IF the entry does not exist THEN it SHALL answer `404`. IF the peer is not loopback THEN it SHALL answer `403` before any lookup, as open-with AC 8 does. No reply SHALL contain an absolute path.
    - `{ workspaceId, path: "src/a.ts" }` plus `appId` or `action` -> `201`; `path: "../etc/passwd"` -> `400`; `path: "link"` where `link -> /etc` -> `403`; `path: "missing.ts"` -> `404`; an extra key `command: "rm"` -> `400`
    - `POST /files/open` without `workspaceId` keeps its present contract
22. WHEN reveal runs THEN `openCommandFor` SHALL build `open -R <abs>` on macOS, `explorer /select,<abs>` on Windows and `xdg-open <parent directory>` on Linux, spawned without a shell. WHEN launch-path runs THEN `buildLaunchSpec` SHALL substitute the file's absolute path for the `%f`/`%F`/`%u`/`%U` codes, and the working directory SHALL be the workspace root.
23. (Changed by amendment 1, AC 205: a link inside the workspace is served.) IF `GET /workspaces/:id/files/download` gets a `path` that escapes the root (`403`), is missing (`404`), is a directory (`400`) or is above the download limit (`413`, 32 MiB by default) THEN it SHALL send no bytes. A served file SHALL carry the five headers of door 3.
24. (Replaced by amendment 1, AC 214.) IF the open-with plugin is disabled (its routes answer `404`) THEN the file menu SHALL leave out Open in <app> and the header SHALL render no opener. IF the files plugin is disabled THEN AC 38 applies.

### S5: Keyboard and current file (P2)

The tree is usable from the keyboard, and the file on view is marked and revealed.

**Acceptance Criteria**

25. WHEN focus is in the search field and the user presses ArrowDown THEN focus SHALL move to the first drawn row. ArrowDown and ArrowUp SHALL move between rows in document order, ArrowUp on the first row SHALL return to the field, and Enter on a row SHALL act as a click. A key with a modifier or during IME composition SHALL be ignored.
26. (Changed by amendment 1, AC 208: the field is always on screen.) WHEN the user presses Ctrl+P (Cmd+P on macOS) while the workspace page is on screen THEN the host SHALL prevent the browser print dialog, show the right region (its drawer at narrow widths), open the Files entry of the right panel (one tab, added when absent) and send the component a focus request. WHEN the component receives a focus request THEN it SHALL open the search bar and focus the search field.
27. (Changed by amendment 1, AC 215: the tree is closed while a file opens, so nothing is revealed.) WHILE a file is on view in the file view THEN its row SHALL carry `aria-current="true"` and the active fill. WHEN the file view shows a file whose ancestors are collapsed THEN the tab SHALL expand them one level at a time and scroll the row into view. IF the user collapses an ancestor during that reveal THEN the reveal SHALL end.

### S6: File view beside the tree (P2)

A file opens in its own view with the tree beside it, as dsh opens a file in its own tab.

**Acceptance Criteria**

28. (Replaced by amendment 1, AC 215.) WHEN the user activates a file row THEN the component SHALL replace the inline preview below the list with a file view (path header plus `HarnessFilePreviewComponent`), and the tree SHALL stay beside it. `fileSelected` SHALL still emit the entry. A close control SHALL return to the tree alone.
29. (Replaced by amendment 1, AC 215.) WHILE the file view is shown the tree's layout SHALL follow the measured width of the component:
    - 560 px or more: beside the view, taking width from it
    - from 400 px up to 560 px: floating over its right part
    - under 400 px: covering the whole row
    The default width SHALL be 260 px, at least 180 px when the row allows it, and at most the
    component width less 336 px beside the view and less 120 px floating (dsh `navigatorGeometry`,
    `store.ts:19-58`, `navigator-layout.ts:4`). WHEN a file opens while the tree covers the whole
    row THEN the tree SHALL hide so that the file shows, and the toggle SHALL bring it back (dsh
    README, "The navigator"). The right region is 320 px wide by default, so this is the first case
    a user meets.
30. (Replaced by amendment 1, AC 216.) WHEN the user drags the separator, or presses ArrowLeft or ArrowRight on it (20 px per step), Home (minimum) or End (maximum), THEN the tree width SHALL change within the clamp. The separator SHALL expose `role="separator"`, `aria-orientation="vertical"` and `aria-valuemin`, `aria-valuemax` and `aria-valuenow`. A toggle SHALL hide and show the tree and report `aria-expanded`.
31. (Changed by amendment 1, every new key.) The catalogues `src/frontend/src/assets/i18n/en.json` and `pt.json` SHALL hold a non-empty value for every translation key the component and the preview it hosts use: the new ones under `harness.workspaces.files.*`, plus `harness.workspaces.fileLoading` and `harness.workspaces.preview.image`, which are missing today.

### S7: Files entry of the right panel (P1)

The component is plugin UI that does not know where it is mounted. In this delivery the right panel
is its only host.

**Acceptance Criteria**

32. WHEN the workspace page loads THEN the right panel SHALL list one Files entry, `files.panel`, with the label, description, icon and order (20) of the present `stub.files`, which it replaces. Opening it SHALL mount `HarnessWorkspaceFilesTab`.
33. (Changed by amendment 1, AC 254, door 8.) The host SHALL pass `workspaceId`, `workspacePath`, `defaultEditor` and the focus request as inputs. The component SHALL reach the server only through `WORKSPACE_FILES_TRANSPORT` and the chat only through `WORKSPACE_FILES_CHAT`, and SHALL import no host: neither `WorkspaceService`, the session strip, the chat component nor the right panel.
    - mounted alone in a test with a fake transport and `workspaceId="w1"` -> it lists the root of `w1`
34. WHILE the component is hidden (its measured width is 0, as in an inactive right-panel tab) it SHALL keep its expanded set, search, file view and scroll, and SHALL hold no change stream. WHEN it is shown again THEN it SHALL open the stream and re-list the root and every expanded directory, keeping drawn rows until each answer arrives.
35. WHEN `workspaceId` changes THEN the component SHALL abort the running requests, close the stream, clear the expanded set, the search text and the file view, and list the new workspace (dsh replaces a tree whose root changed). WHILE `workspaceId` is `null` it SHALL show the pick-a-workspace line and send no request.
36. WHEN the component is destroyed THEN it SHALL close its stream, abort its requests and revoke its object URLs.
37. `provideWorkspaceFilesTransport(Class)` SHALL replace the default client for the whole application, and the default client SHALL send the bearer token on every request, the change stream and the download included.
38. (Changed by amendment 1, AC 256.) IF the files plugin is disabled (its routes answer `404` while `files/list` answers `200`) THEN the component SHALL leave out the search control, Show in folder, Add to chat, Download and Save as..., SHALL stop reconnecting the stream, and SHALL keep the tree, reload and the file view working.
39. The session tab strip, the chat main slot and the tab state of `WorkspaceService` SHALL NOT change.

## Out of scope

| Excluded | Why |
| --- | --- |
| Editing, creating, renaming, deleting and uploading files; git state; the document viewers | In `amendment-1.md`. |
| Any host other than the right panel | Owner decision, amend 2. The component is ready for another host; none is wired. |
| The session tab strip, the chat main slot and the tab state of `WorkspaceService` | Another subject (coordinator, on the owner's words of 2026-12-21). |
| Moving `HarnessFilePreviewComponent` and `src/ui/files` into the plugin | Core code uses both (`HarnessWorkspacesPage`, the chat `@` picker), and core may not import a plugin. |
| Content (full-text) search | dsh searches names and paths only. |
| `.ignore` files | A ripgrep-only convention. `git ls-files --exclude-standard` already covers `.gitignore`, `.git/info/exclude` and `core.excludesFile`. |
| `POST /open-with/launch`, open-with discovery and its Default editor setting | Delivered by the open-with spec. |
| Windows hidden-file attribute | The harness judges hidden by a leading `.` only. |
| A library context-menu component in `@decaf-ts/for-angular` | The library has none. The menu is built from `ngx-decaf-dropdown`, and the gap needs a library ticket. |
| dsh "Open in float" | It moves a file tab to a floating pane; our right panel has no such destination. |
| The unrouted `HarnessWorkspaceSessionPage` and the other dead `inspectorTab` contributions | Not needed here. The `workspaces.files` contribution is removed, because it names a component the workspaces plugin no longer describes. |
| The root-level re-export shims of `plugins/files/src` | They exist for older deep imports; removing them is its own task. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Visual parity source | Criteria carry the dsh CSS values cited by file and line. No capture binds until the owner supplies dsh screenshots. | No dsh capture came with the request, and the reference is source code. | n |
| Search engine | `indexWorkspace` plus `git ls-files -co --exclude-standard -z`, no new dependency | `rg` is not a harness dependency. | n |
| Auto refresh toggle | Always on, no toggle drawn | dsh keeps its toggle hidden (`README.md:71`). | n |
| Ctrl+P binding | Mod+P on the workspace page, overriding print, on web too | dsh uses Mod+P on desktop and Mod+Alt+P on web. The harness is a web client, but the owner names Ctrl+P. | n |
| Workspace the tab lists | The active workspace of the page | The host passes it; dsh follows the working directory of the session. | n |
| Copy path value | Absolute path: the workspace root joined with the relative path | dsh `menu.copyPath` copies the absolute path. | n |
| Open in an application | The workspace `defaultEditor` when discovered, else the discovered file manager | Approved AC 20. dsh opens the application associated with the file type. | n |
| Listing entry cap | Keep `maxListEntries` 1000 (dsh uses 2000) and show the truncated line | Existing server limit, and the truncated line makes the cut visible. | n |
| Search preferences scope | None: door 5 is superseded by door 6 of `amendment-1.md` | the patterns live in the settings. | n |

**Open questions:**

1. `blocks go-live` - Visual parity evidence: no dsh screenshots were supplied, so appearance is checked
   against the cited CSS values only. The limit stays visible in `REPORT.md`.
2. Settled on 2026-12-22: the files plugin is on by default (`amendment-1.md`, AC 255).

The questions of the first version were settled by the approval (recommended option applied) or
removed by amend 2.

## Differences from the source

None - the product matches the source: the binding sources are the owner's words at the top of this
plan, and nothing here departs from them. dsh is the reference for behaviour, not a binding source.
Every departure from it is an `Out of scope` row, an `Assumptions` row or a flagged decision in
`REPORT.md`.

## Sources

- The owner's words of 2026-12-21 quoted at the top of this plan. Binding for scope, placement and
  owner plugin.
- Owner rule 2026-12-21 (`workdocs/ai/project/instructions.md`, Decisions; skill
  `harness-ui-components`): a plugin owns its UI, new classes are named `DcfHarness<Name><Type>`,
  existing names are not renamed. Binding for structure.
- `workdocs/ai/specs/.history/open-with-plugin/`, the delivered premise (AC 7 and AC 8).
- `workdocs/ai/specs/.history/terminal-plugin-owned-ui/`, the model of a plugin that owns its UI.
- `evidence/recursive-watch-probe.md`.

## Skills

| Skill | Why it applies |
| --- | --- |
| `harness-ui-components` (repo) | Placement of plugin UI, wiring table, naming. |
| `harness-plugin` (repo) | Extending the files and open-with plugins: services, controllers, manifest. |
| `decaf-angular-consumer` (repo) | Library components first, and the gap workflow for the missing context menu. |
| `decaf-angular-component` (repo) | The `theme.ts` class map, `@Dynamic`, `IDecafComponent`. |
| `decaf-angular-styling` (repo) | Tokens with `dark:` pairs for the dsh geometry and fills. |
| `decaf-angular-testing` (repo) | The Angular specs beside the component, the helpers and the client. |
| `angular` (global) | Signals, OnPush, keyboard handling and stream consumption. |
| `frontend-design` (global) | The mandatory frontend gate, held to the existing kit and dsh. |
| `accessibility-audit` (global) | Tree rows, `aria-expanded`/`aria-current`, separator, menus and live regions (WCAG 2.2 AA). |
| `typescript` (global) | Pure helpers and the backend modules. |
| `security-check` (global) | Path confinement, symlink refusal, input limits and spawn without a shell. |

Not applicable: `decaf-angular-pages` (no new route or page), `decaf-angular-renderer` (no model
rendering), `decaf-angular-route-access` (no access rule), `decaf-angular-storybook` (no stories).
