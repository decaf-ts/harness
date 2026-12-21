# Workspace files tab parity

## Problem

The workspace files component `HarnessWorkspaceFilesTab`
(`src/ui/harness/workspaces/harness-workspace-files-tab/`) never reaches the screen. Its only
contribution is `kind: "inspectorTab"` (`workspaces.files`, `plugins/workspaces/src/index.ts:56-64`),
and nothing in `src/frontend` or `src/ui` renders an `inspectorTab` contribution: the right-panel
inspector entry (`src/frontend/src/app/plugins/inspector-panel.registration.ts:16`) mounts
`HarnessWorkspaceInspectorComponent`, which does not host the files tab, and no template uses the
`ngx-decaf-harness-workspace-files-tab` selector. The old `HarnessWorkspaceSessionPage`
(`src/ui/harness/workspaces/harness-workspace-session.page.ts:68`, tabs graph/files/usage/checks)
is only exported (`src/ui/harness/public-api.ts:304`); no route uses it.

The owner decided (2026-12-21) that Files becomes a tab in the session tab strip of the Workspace
topbar (`HarnessWorkspaceTopbarComponent`, `src/ui/harness/workspaces/harness-workspace-topbar/`),
next to the session tabs, and that its content shows in the main area of the Workspace page. The
strip today draws only sessions: `WorkspaceService.openTabs` holds
`WorkspaceTab { sessionId: string; title: string }` (`src/ui/harness/workspaces/workspace.service.ts:48-51`,
`:251`), and the active tab is derived from `activeSessionId`
(`harness-workspace-topbar.component.ts:93-96`).

The component itself also lags the dsh files tab. It shows one directory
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

When this ships, a Files tab opens in the topbar strip beside the session tabs, shows the
workspace tree in the main area, and behaves and looks like the dsh files tab:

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
- the topbar strip of `HarnessWorkspaceTopbarComponent`, the tab state of `WorkspaceService`
  (`openTabs`, `addTab` at `workspace.service.ts:907`) and the main slot
  `HarnessWorkspaceChatComponent` (`src/frontend/src/app/pages/workspace/WorkspacePageModel.ts:45-46`),
  all edited where they are; the right panel (`HarnessRightPanelComponent`) is not touched
- the per-tab strip pattern of the right panel (`role="presentation"` wrapper, `role="tab"` button
  and a sibling close button, `src/ui/harness/right-panel/harness-right-panel/harness-right-panel.component.html:10-31`),
  the same pattern `workdocs/ai/analisys/session-tab-menu-plan.md` (Component design, Tab strip)
  chooses for the session menu
- `HarnessFilePreviewComponent` for file content
- the open-with plugin (`workdocs/ai/specs/features/open-with-plugin/`, treated as delivered) for
  the workspace-level opener, its app discovery, loopback rule and launcher
- the `@path` mention syntax of the files plugin (`plugins/files/src/backend/mention.ts`) and the
  composer insertion seam the chat already uses for `@` references (`composer()?.insertAtCursor`,
  `harness-workspace-chat.component.ts:653`, `:677`, `:729`) for "Add to chat"
- the library `ngx-decaf-button`, `ngx-decaf-icon` (Tabler sprite), `ngx-decaf-dropdown`,
  `ngx-decaf-dropdown-item` and `ngx-decaf-searchbar`

No new Angular component is planned: the tree, menus, search settings panel and file view are
parts of the existing `HarnessWorkspaceFilesTab` template, and the strip and main-area switch are
edits of the existing topbar and chat components (open question 9). The rules that change an
outcome run in pure modules that `tests/unit` and the Angular specs reach. On the client they live in `src/ui/harness/workspaces/harness-workspace-files-tab/`
(new pure helpers):

- level grouping and folders-first natural order
- the hidden filter
- per-level state derivation
- the match-range highlight
- exclusion-rule normalization
- the navigator geometry clamp
- the tab-strip model: tab key, add-or-activate, close and next-active selection (in
  `src/ui/harness/workspaces/workspace-tabs.ts`, beside `workspace.service.ts`)

On the server they live in `src/core/workspace/` (new pure helpers):

- search matching and exclusion
- the result budgets
- the `.gitignore` filter
- watch-event coalescing

The per-file launch and reveal rules live in `plugins/open-with/src/backend/`.

0. The user presses the Files control in the topbar (or Mod+P) -> `HarnessWorkspaceTopbarComponent`
   (exists, strip rebuilt) -> `WorkspaceService.openFilesTab(workspaceId)` (new) adds
   `{ kind: "files", workspaceId }` to `openTabs` when absent and sets `activeTabKey` (new) to
   `files:<workspaceId>`. `activeSessionId`, the chat and the route `?sessionId=` do not change.
   `HarnessWorkspaceChatComponent` (exists, edited) hides its chat region with the `hidden`
   attribute (still mounted: draft, transcript and stream kept) and shows
   `HarnessWorkspaceFilesTab` bound to the tab's `workspaceId`. Activating a session tab sets
   `activeTabKey` to `session:<sessionId>` and calls `openSession` as today, which shows the chat
   again. Every other path that activates a session (sidebar click, `+`/`newSession`, the
   adoption in `sendMessage`, route navigation) also sets `activeTabKey` to that session; only the
   Files control and Mod+P set a `files:` key. Closing the Files tab removes it and destroys the
   files component. Mod+P is owned by the topbar, which is mounted whether or not a Files tab is
   open.
1. `HarnessWorkspaceFilesTab` (exists, rebuilt) lists
   the root with `GET /workspaces/:id/files/list` through `HarnessUiApi` (exists).
   `WorkspaceFilesController` (exists) -> `WorkspaceFiles.list` (exists) ->
   `FileSystemService.list` (exists) return entries with `truncated`.
2. Expanding a folder row lists that directory with the same route and keeps the expanded set in
   the tab. The tree draws only the expanded levels, through the pure tree helpers (new).
3. While its tab is active, the files component opens `GET /workspaces/:id/files/changes`
   (door 2) as SSE; it closes the stream when its tab becomes inactive and re-lists every expanded
   directory when the tab is shown again, so hidden Files tabs hold no connection.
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
7. "Add to chat" activates the session tab of `activeSessionId` (or the no-session chat when none)
   and inserts the mention token at the composer caret through the existing seam
   (`composer()?.insertAtCursor`). "Copy path" writes the absolute path to the clipboard.
8. Activating a file row opens the file view inside the Files tab content in the main area: `HarnessFilePreviewComponent` (exists)
   beside the tree, with the tree resizable and hideable. The current-file mark and
   reveal follow that file.
9. Out: the drawn tree, search results, the file view, SSE change frames, attachment bytes, and
   detached application processes. Search preferences go to browser `localStorage`
   (door 5).

```mermaid
sequenceDiagram
    participant B as HarnessWorkspaceTopbarComponent (exists, strip rebuilt)
    participant K as WorkspaceService (exists, edited)
    participant M as HarnessWorkspaceChatComponent (exists, edited)
    participant T as HarnessWorkspaceFilesTab (exists, rebuilt)
    participant A as HarnessUiApi (exists)
    participant C as WorkspaceFilesController (exists)
    participant F as WorkspaceFiles (exists)
    participant S as WorkspaceSearch (new)
    participant W as WorkspaceFileWatcher (new)
    participant O as OpenWithController (exists after open-with)
    participant P as HarnessFilePreviewComponent (exists)
    B->>K: 0. openFilesTab(workspaceId)
    K-->>M: activeTabKey = files:<workspaceId>
    M->>T: 0. show files content, chat hidden but mounted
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
    T->>M: 7. Add to chat -> activate session tab, insertAtCursor
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "Workspace files tab" meant a one-level browser with an inline preview, contributed as an inspector tab that no host renders. It now means a dsh tree navigator with a file view, opened as a Files tab in the topbar session strip and shown in the main area. A "topbar tab" was always a session; it now has a kind (`session` or `files`). The component class `HarnessWorkspaceFilesTab` and its selector stay. |
| tab state | `openTabs` becomes a list of tab kinds (door 6) and the active tab gets its own key, `activeTabKey`, instead of being derived from `activeSessionId`. `openTabs` stays in memory as today (no persistence, `workspace.service.ts:251`): a reload drops the Files tab. |
| stored data | Nothing server-side. Search preferences (exclusion rules, show hidden, respect `.gitignore`) persist in browser `localStorage` per workspace root, under door 5. No migration. |
| readers | `HarnessWorkspaceFilesTab` reads `truncated` (dropped today). The `fileSelected` output keeps firing for every file activation, for any host that binds it. Readers of `openTabs` (`harness-workspace-topbar.component.ts:87`, `:95`, `:103`, and the existing `harness-workspace-topbar-host/harness-workspace-topbar-host.component.spec.ts`) narrow by `kind`. The existing `files/list`, `files/read`, `files/raw` and `files/meta` routes keep their contracts. |
| open-with contract | `POST /open-with/launch` and its AC 7 stay unchanged (a `path` key still answers `400`). Two new routes carry the per-file path (door 4). |

```mermaid
erDiagram
    WorkspaceRecord ||--o{ WorkspaceFileEntry : "lists"
    WorkspaceRecord ||--o{ SearchPreferences : "keyed by root in localStorage"
    WorkspaceRecord ||--o{ OpenWithPathRequest : "resolved by workspaceId"
```

New: nothing persisted on the server - read only. `SearchPreferences` is a client
`localStorage` entry. The Files tab entry lives only in the in-memory `openTabs` signal. One-way
constraints: the storage key and shape (door 5) and the public `WorkspaceTab` type (door 6).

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

| 6. Tab kinds in the public `WorkspaceTab` type (exported, `src/ui/harness/public-api.ts:314`) | `type WorkspaceTab = { kind: "session"; sessionId: string; title: string } \| { kind: "files"; workspaceId: string }`. Tab key: `session:<sessionId>` or `files:<workspaceId>`. `WorkspaceService.activeTabKey: Signal<string \| null>` names the active tab. Every reader narrows by `kind`. The session-tab menu plan (`workdocs/ai/analisys/session-tab-menu-plan.md`) reads the same union: its kebab menu exists only on `kind: "session"`. | A second signal `openPanels` beside `openTabs`: two lists to order and keep in step in one strip. An optional `kind` on session tabs: readers of `sessionId` would still compile against a files tab. |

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

19. WHEN the user opens the context menu of a file row (right-click or the keyboard menu key) THEN a menu SHALL list, in order: Open, Show in folder (Finder on macOS), Open in <default app name>, Copy path, a separator, Add to chat, a separator, Download, Save as... (dsh "Open in sidebar" becomes "Open", and dsh "Open in float" is left out until open question 8 is answered). Each item SHALL have an icon and a label. WHEN the user opens the menu of a folder row THEN it SHALL list Show in folder and Copy path. Escape SHALL close either menu and return focus to the row.
20. WHEN the user chooses an item THEN the tab SHALL do the following:
    - Open: open the file view in the Files tab content in the main area
    - Show in folder: post `POST /open-with/reveal` with `{ workspaceId, path }`
    - Open in <app>: post `POST /open-with/launch-path` with `{ workspaceId, appId, path }`, where `appId` is the workspace `defaultEditor` when it is discovered, else the discovered file manager
    - Copy path: write the absolute path to the clipboard and show a translated confirmation
    - Add to chat: activate the session tab of `activeSessionId` (or the no-session chat when none), then insert `@<relative path>` and a trailing space at the composer caret through `insertAtCursor`. IF the Files tab's `workspaceId` differs from `activeWorkspaceId` THEN the item SHALL be disabled (open question 7)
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
26. WHEN the user presses Ctrl+P (Cmd+P on macOS) while the workspace page has focus THEN the topbar SHALL prevent the browser print dialog, the Files tab of the active workspace SHALL be opened in the topbar strip (added when absent) and activated, the search bar SHALL open and the search field SHALL take focus once the files component has rendered.
27. WHILE a file is on view in the file view THEN its row SHALL carry `aria-current="true"` and the active fill. WHEN the file view shows a file whose ancestors are collapsed THEN the tab SHALL expand them one level at a time and scroll the row into view. IF the user collapses an ancestor during that reveal THEN the reveal SHALL end.

### S6: File view beside the tree (P2)

A file opens in its own view with the tree beside it, as dsh opens a file in its own tab.

**Acceptance Criteria**

28. WHEN the user activates a file row THEN the Files tab content in the main area SHALL replace the inline preview below the list with a file view (path header plus `HarnessFilePreviewComponent`), and the tree SHALL stay beside it. `fileSelected` SHALL still emit the entry. A close control SHALL return to the tree alone.
29. WHILE the file view is shown the tree's layout SHALL follow the measured width of the Files tab content in the main area:
    - 560 px or more: beside the view, taking width from it
    - from 400 px up to 560 px: floating over its right part
    - under 400 px: covering the whole row
    The default width SHALL be 260 px, clamped to at least 180 px and to the content width minus
    room for a 320 px view (dsh `store.ts:19-58`, `navigator-layout.ts:4`).
30. WHEN the user drags the separator, or presses ArrowLeft or ArrowRight on it (20 px per step), Home (minimum) or End (maximum), THEN the tree width SHALL change within the clamp. The separator SHALL expose `role="separator"`, `aria-orientation="vertical"` and `aria-valuemin`, `aria-valuemax` and `aria-valuenow`. A toggle SHALL hide and show the tree and report `aria-expanded`.
31. Every new UI string SHALL exist with a non-empty value under `harness.workspaces.files.*`, and the strip labels under `harness.workspace.topbar.*` (Files tab label, open-Files control, close-tab label), in both `src/frontend/src/assets/i18n/en.json` and `pt.json`.

### S7: Files tab in the topbar strip (P1)

Files is a tab of the topbar session strip, and its content replaces the chat in the main area
while it is active. ACs 32-39 are numbered after the existing ones so earlier references stay
valid.

**Acceptance Criteria**

32. The topbar SHALL draw its tabs in its own strip, one `role="tablist"` holding, per tab, a `role="presentation"` wrapper with a `role="tab"` button and, for a Files tab, a sibling close button outside the tab button (pattern of `harness-right-panel.component.html:10-31`). Session tabs SHALL keep the current look, truncation, title tooltip and scroll-into-view. A Files tab SHALL show a folder icon and the label "Files". Exactly one tab SHALL carry `aria-selected="true"`: the tab whose key equals `activeTabKey`.
33. WHEN the user presses the Files control of the topbar (a folder icon button after `+`) THEN `WorkspaceService` SHALL add `{ kind: "files", workspaceId: activeWorkspaceId }` at the end of `openTabs` when no Files tab of that workspace is open, and SHALL activate it. A second press SHALL activate the open one and add none. WHILE no workspace is active the control SHALL be disabled.
34. WHILE a Files tab is active THEN the main slot (`HarnessWorkspaceChatComponent`) SHALL show `ngx-decaf-harness-workspace-files-tab` bound to that tab's `workspaceId`, and SHALL keep its chat region mounted with the `hidden` attribute. `activeSessionId`, the transcript, the composer draft and the route `?sessionId=` SHALL NOT change.
35. WHEN the user activates a session tab while a Files tab is active THEN the chat region SHALL show again. IF the session is already `activeSessionId` THEN no transcript request SHALL be sent and the draft SHALL be the one typed before. The files component SHALL stay mounted (hidden) while its tab is open, so the expanded set, the search and the file view survive the switch. Its change stream SHALL be open only while its tab is active: it closes when the tab becomes inactive, and showing the tab again SHALL re-list every expanded directory.
36. A Files tab SHALL keep the `workspaceId` it was opened with. WHEN the user selects another workspace THEN the open Files tab SHALL still list its own workspace, and pressing the Files control SHALL add a second Files tab for the new workspace.
37. WHEN the user presses the close button of a Files tab THEN the tab SHALL be removed and its files component destroyed (closing its change stream). IF it was active THEN `activeTabKey` SHALL become the session tab of `activeSessionId`, or `null` (the no-session chat) when there is none, and focus SHALL move to the newly active tab, or to the Files control when the strip is empty.
38. The strip SHALL keep the current keyboard model for every tab kind: ArrowLeft and ArrowRight move focus between tab buttons, Enter or Space activates the focused tab, and only the active tab is a tab stop. Activation SHALL NOT follow focus (a session tab loads a transcript on activation).
39. WHEN a session is activated by any path other than its strip tab (a sidebar session click, `+`/`newSession`, the session adoption in `sendMessage`, a route or history navigation to `?sessionId=`) THEN `activeTabKey` SHALL become `session:<sessionId>` and the chat region SHALL be visible. Only the Files control (AC 33) and Mod+P (AC 26) SHALL set a `files:` key.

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
| The `inspectorTab` contribution `workspaces.files` and any host that renders `inspectorTab` | No host renders it, and the owner moved Files to the topbar strip. The dead contributions (`plugins/workspaces/src/index.ts:57`, `plugins/studio-agents/src/index.ts:98`, `plugins/studio-workflows/src/index.ts:76`) and the unrouted `HarnessWorkspaceSessionPage` need a ticket in `workdocs/ai/artifacts/` (to be filed, not part of this spec). |
| The session-tab options menu (kebab, rename, pin, fork, archive, close of a session tab) | Planned in `workdocs/ai/analisys/session-tab-menu-plan.md`. This spec builds the shared strip and the tab-kind union it needs and leaves the session menu to that plan. |
| Persisting open tabs across reloads | `openTabs` is not persisted today (`workspace.service.ts:251`); the Files tab follows it (open question 10). |
| The right panel (`HarnessRightPanelComponent`) | The Files tab lives in the main area, not in the right region. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Visual parity source | Criteria carry the dsh CSS values cited by file and line. No capture binds until the owner supplies dsh screenshots. | No dsh capture came with the request, and the reference is source code. | n |
| Per-file open-in-app | New routes `POST /open-with/launch-path` and `POST /open-with/reveal` in the open-with plugin (door 4) | Keeps open-with AC 7 and door 2 true. Reuses discovery, loopback and launcher. | n |
| Search engine | Node walk in `WorkspaceSearch` plus `git ls-files -co --exclude-standard -z` for `.gitignore`, no new dependency | `rg` is not a harness dependency, and `ignore`/`chokidar` are only transitive. | n |
| Watch transport | One SSE stream per workspace over one recursive `fs.watch` | The browser connection limit rules out one stream per directory. Node 24 has recursive watch on Linux, macOS and Windows. | n |
| Auto refresh toggle | Always on, no toggle drawn | dsh keeps its toggle hidden (`README.md:71`). | n |
| Ctrl+P binding | Mod+P on the workspace page, overriding print, on web too | dsh uses Mod+P on desktop and Mod+Alt+P on web. The harness is a web client, but the owner names Ctrl+P. | n |
| Open in float | Left out of the file menu (open question 8) | It meant floating the right region, and the files view no longer lives there. | n |
| Files tab main-area host | `HarnessWorkspaceChatComponent` shows the files component and hides, not destroys, its chat region | `main` is a static `@uislot(HarnessWorkspaceChatComponent)` (`WorkspacePageModel.ts:45-46`); swapping components would drop the draft and the live stream. | n |
| Active tab | A separate `activeTabKey`; activating a session tab sets it and `activeSessionId` | `activeSessionId` drives the chat, the transcript and `?sessionId=`; a Files tab must not reset them. | n |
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
6. `open` - Doors 1, 2, 3, 5 and 6 reach past this feature (new public routes, a client storage
   key and a public client type). Recommended: record them as ADs in `workdocs/ai/specs/STATE.md`
   on approval.
7. `blocks` - Files tab count and scope: one per workspace, one per session, or one for the
   whole page that follows the active workspace. Recommended: one per workspace, keyed
   `files:<workspaceId>` (AC 33, AC 36); files belong to the workspace root, and `openTabs`
   already holds tabs of several workspaces (session-tab-menu plan, Finding 5). Linked: "Add to
   chat" from a Files tab of a non-active workspace. Recommended: disabled (AC 20), instead of
   switching the workspace and the session.
8. `blocks` - How the Files tab opens and where it sits. Recommended: a folder icon button after
   `+` in the topbar plus Mod+P (AC 26, AC 33), the tab appended at the end of the strip like a new
   session tab. Alternatives: a sidebar action, a fixed first position. Linked: dsh "Open in
   float" has no place now. Recommended: leave it out of the file menu.
9. `open` - New components. The tree, menus, search settings and file view stay inside the
   existing `HarnessWorkspaceFilesTab` (edited where it is). A separate new component of the
   workspaces capability would go to `plugins/workspaces/src/ui/components/<name>/` named
   `DcfHarness<Name>Component`, but `plugins/workspaces` has no `src/ui` entry and core `src/ui`
   may not import a plugin (skill `harness-ui-components`), so `HarnessWorkspaceFilesTab` could
   not host it without moving first. Recommended: no new component in this spec.
10. `open` - Closing: is the Files tab closable, and is it kept across reloads? Recommended:
    closable with a sibling close button (AC 37), not persisted, as `openTabs` is today.
11. `open` - Route while the Files tab is active. Recommended: unchanged, no `?view=files`; the
    route keeps naming the active session.
12. `open` - Landing order with the session-tab menu plan: both replace `ngx-decaf-tab` in the
    topbar with the same custom strip. Recommended: whichever lands first builds the strip with the
    tab-kind union of door 6; the other adds its per-kind control (kebab for sessions, close for
    Files) to it.

## Differences from the source

- dsh shows the files tree in a sidebar panel. The owner placed it as a topbar tab with its content
  in the main area (2026-12-21). This drops the dsh "Open in float" menu item and renames "Open in
  sidebar" to "Open".

No capture binds yet (open question 1). The dsh source code is the reference for behaviour and
CSS, and every other departure is an `Out of scope` row or an `Assumptions` row.

## Sources

- Owner decision 2026-12-21: Files becomes a tab of the session strip in the Workspace topbar,
  built into the existing topbar, `WorkspaceService` and files-tab components; its content shows
  in the main area. Binding for placement.
- Owner rule 2026-12-21 (`workdocs/ai/project/instructions.md`, Decisions; skill
  `harness-ui-components`): an existing component is edited where it is, a new plugin-capability
  component goes to `plugins/<id>/src/ui/components/<name>/`, new classes are named
  `DcfHarness<Name><Type>`, existing names are not renamed.
- `workdocs/ai/analisys/session-tab-menu-plan.md`: the per-tab menu of the same strip; it needs
  the topbar's own strip.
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
  `src/ui/harness/workspaces/harness-workspace-topbar/*`, `src/ui/harness/workspaces/workspace.service.ts`,
  `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.{ts,html}`,
  `src/ui/harness/right-panel/harness-right-panel/harness-right-panel.component.html`,
  `src/frontend/src/app/pages/workspace/WorkspacePageModel.ts`,
  `src/frontend/src/app/plugins/inspector-panel.registration.ts`, `src/ui/harness/public-api.ts`,
  `plugins/workspaces/src/index.ts`, `src/server/controllers/workspace-files.controller.ts`,
  `src/core/workspace/WorkspaceFiles.ts`, `src/core/tools/FileSystemService.ts`,
  `plugins/files/src/backend/http/FilesController.ts`, `plugins/files/src/backend/mention.ts`,
  `src/frontend/src/app/plugins/right-panel.registration.ts`,
  `src/frontend/src/app/components/shell/right/right.component.ts`.

## Skills

| Skill | Why it applies |
| --- | --- |
| `harness-ui-components` (repo) | Placement (owner rule 2026-12-21): the existing `HarnessWorkspaceFilesTab`, `HarnessWorkspaceTopbarComponent`, `HarnessWorkspaceChatComponent` and `WorkspaceService` are edited where they are in `src/ui/harness/workspaces/`; a new component of the workspaces capability would go to `plugins/workspaces/src/ui/components/<name>/` as `DcfHarness<Name>Component` (open question 9); existing class names are not renamed. |
| `decaf-angular-consumer` (repo) | The tab is a consumer screen that uses library components first and follows the gap workflow for the missing context menu. |
| `decaf-angular-component` (repo) | New and rebuilt components in `src/ui` need the `theme.ts` class map, `@Dynamic`, naming and the `dcf-` prefix. |
| `decaf-angular-styling` (repo) | Tailwind 4 tokens with `dark:` pairs, for the dsh geometry and fills. |
| `decaf-angular-testing` (repo) | The Angular `*.spec.ts` beside the tab and the helpers. |
| `harness-plugin` (repo) | The new open-with plugin routes. No UI contribution: the `inspectorTab` contribution is out of scope. |
| `angular` (global) | Signals, OnPush, keyboard handling, the tablist strip and SSE consumption in standalone components. |
| `frontend-design` (global) | The mandatory frontend gate, held to the existing kit and dsh. |
| `accessibility-audit` (global) | Tree roles, `aria-expanded`/`aria-current`, the separator, menus and live regions (WCAG 2.2 AA). |
| `typescript` (global) | Pure helpers and the backend search and watch modules. |
| `security-check` (global) | Path confinement, symlink refusal, input limits and spawn without a shell on the new routes. |

Not applicable: `decaf-angular-pages` (no new route or page), `decaf-angular-renderer` (no model
rendering), `decaf-angular-route-access` (no access rule), `decaf-angular-storybook` (no
stories).
