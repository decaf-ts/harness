# Workspace files tab parity checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p plugins/open-with/tsconfig.json --noEmit; cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0; npx eslint src/core/workspace src/server/controllers/workspace-files.controller.ts src/ui/harness/workspaces/harness-workspace-files-tab src/ui/harness/workspaces/harness-workspace-topbar src/ui/harness/workspaces/harness-workspace-chat src/ui/harness/workspaces/workspace.service.ts src/ui/harness/workspaces/workspace-tabs.ts src/ui/harness/api plugins/open-with/src
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/workspace/workspace-search.test.ts tests/unit/core/workspace/workspace-file-watcher.test.ts tests/unit/plugins/open-with/open-with-path.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/workspace-files-search.test.ts tests/integration/server/workspace-files-changes.test.ts tests/integration/server/workspace-files-download.test.ts tests/integration/server/open-with-path.test.ts --runInBand --verbose
Run fe: npm run test:frontend -- 'src/ui/harness/workspaces/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts' 'src/ui/harness/workspaces/harness-workspace-files-tab/files-tree.spec.ts' 'src/ui/harness/workspaces/harness-workspace-files-tab/search-rules.spec.ts' 'src/ui/harness/workspaces/workspace-tabs.spec.ts' 'src/ui/harness/workspaces/harness-workspace-topbar/harness-workspace-topbar.component.spec.ts' 'src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts' 'src/ui/harness/workspaces/harness-workspace-topbar-host/harness-workspace-topbar-host.component.spec.ts'
Note: the topbar and chat specs are new. Confirm each spec name appears in the runner output; `src/frontend/tsconfig.spec.json` does not pick up every `src/ui/harness` spec.
Plan: workdocs/ai/specs/features/workspace-files-tab-parity/plan.md

43 checks in 7 slices · 6 one-way doors · 12 open, of which 3 block (plus 1 blocks go-live)

## Checks

### S1 - Tree in place

**C1** - Opening the tab lists the root with no up control. Activating a collapsed folder expands it in place with `aria-expanded="true"` and keeps the other expanded folders. Activating it again collapses it and its descendants (AC 1)
Proof: run fe | ✓ C1 folders expand and collapse in place without a back-stack

**C2** - Each level is ordered folders first, then by numeric, case-insensitive name: `file10`, `file2`, `B`, folder `a` -> `a`, `B`, `file2`, `file10`; `Zeta/`, `alpha/` -> `alpha/`, `Zeta/` (AC 2)
Proof: run fe | ✓ C2 levels sort folders first in natural order

**C3** - A collapsed folder shows the closed-folder icon and an expanded one the open-folder icon. Files get the 16 px type icon by extension: `.ts` code, `.md` text, `png` image, `.json` json, `Makefile` generic (AC 3)
Proof: run fe | ✓ C3 rows draw folder and file-type icons

**C4** - With show-hidden off, entries starting with `.` and their subtrees are absent. Pressing the eye draws them subdued and sets `aria-pressed="true"` (AC 4)
Proof: run fe | ✓ C4 hidden entries are off by default and the eye shows them

**C5** - Each directory shows one state line: loading while pending, empty, hidden-only, truncated after the entries for `truncated: true`, and a failure line for `FS_NOT_FOUND`, `FS_PATH_ESCAPE`, `FS_NOT_DIRECTORY` and other errors. A failed re-list keeps the drawn entries (AC 5)
Proof: run fe | ✓ C5 each directory shows its loading empty hidden-only truncated or failed line

**C6** - Nested levels indent 22 px. Each row button spans the row with padding `5px 10px`, a 6 px gap and an ellipsis label. The current row carries the active fill class, and every colour class carries its `dark:` pair (AC 6)
Proof: run fe | ✓ C6 rows use the dsh indent padding gap and ellipsis classes

**C7** - A `symlink` or `other` entry has no expand and no open action, and activating it issues no list request (AC 7)
Proof: run fe | ✓ C7 symlink and other entries neither expand nor open

### S2 - Workspace search

**C8** - Typing a query calls the search route with trimmed `q`, the enabled rules as `exclude`, `hidden` and `gitignore`. It draws a pruned, fully expanded result tree with `<mark>` highlights and a live `Results: <n>` line, and aborts the prior request on a new query. Clearing restores the tree's earlier expansion (AC 8)
Proof: run fe | ✓ C8 search draws highlighted pruned results with a count and clearing restores the tree

**C9** - The search matches names without `/` and paths with `/`, ignoring case. Exclusions by name and by path skip those entries, and excluded or hidden directories are never entered; the walk opens no excluded directory. Examples: `q=app`, `q=src/app`, `exclude=node_modules`, `exclude=src/gen` (AC 9)
Proof: run unit | ✓ C9 search matches names and paths and never enters excluded or hidden directories

**C10** - With `gitignore=true` in a git repository, a `.gitignore`d `dist/main.js` is absent. It is present with `gitignore=false`, and present in the same tree with no `.git` (AC 10)
Proof: run unit | ✓ C10 gitignore applies only inside a git repository

**C11** - 513 matching files give 512 matches with `truncated: true`. Passing the entry cap or an unreadable directory sets `incomplete: true`. A walk past the deadline answers `503` `WorkspaceSearchTimeout`. A symlink to `/etc` yields no match under it (AC 11)
Proof: run unit | ✓ C11 search enforces result entry and time budgets and never follows symlinks

**C12** - `GET /workspaces/:id/files/search` answers `400` for an empty `q`, a 257-char `q`, a NUL in `q`, 65 `exclude` values and `exclude=../x`, `*.log` or `/etc`. It accepts `./dist/` as `dist`, answers `401` without the configured token, `404` for an unknown workspace and `200` with `{ query, matches, count, truncated, incomplete }` otherwise (AC 12)
Proof: run integration | ✓ C12 search route validates input and answers 200 400 404

**C13** - `normalizeRulePath` refuses each of `empty`, `nul`, `absolute`, `parent` and `glob` with that reason and normalizes `./dist/` to `dist`. The default list equals the 19 dsh paths in order. The restore control shows only when the list differs (AC 12, AC 13)
Proof: run fe | ✓ C13 exclusion rules normalize refuse and restore like dsh

**C14** - The settings panel adds a rule at the top, toggles and removes rules and saves them on close. The eye and the `.gitignore` checkbox save at once to `localStorage` key `dcf-harness-workspace-files-search.v1`, under the workspace root and storing only the changed fields. A malformed stored value reads as the defaults (AC 13)
Proof: run fe | ✓ C14 search preferences persist per root with only changed fields

**C15** - An empty result shows "No matches" with the filter hint control. The truncated and incomplete lines follow their flags, and a failed search shows the reason with Retry (AC 14)
Proof: run fe | ✓ C15 search shows empty hint truncated incomplete and failure states

### S3 - Header, reload and live refresh

**C16** - The header shows the workspace path (full path in `title`), then reload, the search toggle and the open-with split button bound to this workspace. The search toggle opens the bar and focuses the field (AC 15)
Proof: run fe | ✓ C16 header shows path reload search toggle and opener in order

**C17** - Reload re-lists the root and every expanded directory while keeping drawn rows, and re-runs the search while the field has text (AC 16)
Proof: run fe | ✓ C17 reload refreshes expanded levels in place and reruns the search

**C18** - Creating a file in a watched workspace yields a `change` frame naming its directory within 1000 ms. More than 256 directories in one window yield `{ reset: true }`. The last unsubscribe closes the `fs.watch` handle (AC 17, AC 18)
Proof: run unit | ✓ C18 watcher coalesces changes resets past 256 dirs and closes on last unsubscribe

**C19** - On a `change` frame the tab re-lists only the expanded directories it names. `{ reset: true }` re-lists every expanded directory. A stream error leaves the tree usable and reconnects after 1 s, 2 s and 4 s, capped at 30 s (AC 17, AC 18)
Proof: run fe | ✓ C19 change frames refresh only expanded directories and the stream reconnects with backoff

**C20** - `GET /workspaces/:id/files/changes` sends `ready`, then a `change` frame after a real file write. It answers `404` for an unknown workspace and `429` for the ninth concurrent stream, and is refused with `401` without the token when one is configured (AC 17, AC 18)
Proof: run integration | ✓ C20 changes stream sends ready and change frames and answers 401 404 429

### S4 - Context menus

**C21** - A file row's menu lists Open, Show in folder, Open in <app>, Copy path, Add to chat, Download and Save as..., with separators before Add to chat and Download, and no Open in float item. A folder row's menu lists Show in folder and Copy path. Escape closes it and refocuses the row (AC 19)
Proof: run fe | ✓ C21 file and folder rows open the dsh menus in order

**C22** - Choosing each item does its action: the file view in the Files tab content, reveal post, launch-path post with `defaultEditor` or the file manager, absolute path on the clipboard with a confirmation, anchor download, and `showSaveFilePicker` with its download fallback. Add to chat makes the session tab of `activeSessionId` active (chat region visible) and `@<relative path> ` lands at the composer caret through `insertAtCursor`; with the Files tab's `workspaceId` different from `activeWorkspaceId` the item is disabled. A failure shows a `role="alert"` naming the action (AC 20)
Proof: run fe | ✓ C22 each menu item performs its action and failures raise an alert

**C23** - `POST /open-with/launch-path` and `/open-with/reveal` answer `201` for `src/a.ts`. They answer `400` for `../etc/passwd`, `/x`, `~/x`, `C:\x`, a NUL, a 4097-char path and an extra key, `403` for a symlink to `/etc`, `404` for `missing.ts`, `403` for a non-loopback peer before any lookup, and `401` without the configured token. A launcher error answers `502` naming the app. No reply contains an absolute path (AC 21)
Proof: run integration | ✓ C23 per-file open-with routes confine the path and refuse non-loopback peers

**C24** - `buildRevealSpec` gives `open -R <abs>` on macOS, `explorer.exe /select,<abs>` on Windows and the discovered file manager with the parent directory on Linux, all with `shell: false`. `buildLaunchSpec` puts the file's absolute path in place of `%f`/`%F`/`%u`/`%U` (AC 22)
Proof: run unit | ✓ C24 reveal and launch-path argv per platform without a shell

**C25** - `GET /workspaces/:id/files/download` answers `200` with the five door-3 headers for a text file. It answers `403` for an escape, `404` for a missing file, `400` for a directory `413` above `maxReadBytes` and `401` without the configured token, sending no bytes on error (AC 23)
Proof: run integration | ✓ C25 download serves attachments with safe headers and refuses bad paths

**C26** - When `/open-with/*` answers `404` the file menu has no Show in folder or Open in <app>, the folder menu has no Show in folder, and the header has no opener (AC 24)
Proof: run fe | ✓ C26 menus and header drop open-with items when the plugin is disabled

### S5 - Keyboard and current file

**C27** - ArrowDown from the field focuses the first row. ArrowUp and ArrowDown move between rows, ArrowUp on the first row returns to the field, Enter acts as a click, and modified or composing keys are ignored (AC 25)
Proof: run fe | ✓ C27 arrow keys move between the field and rows

**C28** - Ctrl+P (Meta+P on macOS) on the workspace page is handled by the topbar, which calls `preventDefault`, adds the Files tab of the active workspace to the topbar strip when absent (none added when present), makes it the `aria-selected` tab, opens the search bar and focuses the field after the files component renders (AC 26)
Proof: run fe | ✓ C28 Mod+P opens the Files topbar tab focuses the search and blocks print

**C29** - The file on view carries `aria-current="true"` and the active fill. Opening a file under collapsed ancestors expands them level by level and scrolls the row into view, and collapsing an ancestor mid-reveal ends it (AC 27)
Proof: run fe | ✓ C29 the current file is marked and revealed

### S6 - File view beside the tree

**C30** - Activating a file shows the file view with the tree beside it inside the Files tab content of the main area, emits `fileSelected`, and renders no inline preview below the list. Close returns to the tree alone (AC 28)
Proof: run fe | ✓ C30 a file opens in the file view beside the tree

**C31** - `navigatorGeometry` and the layout mode give `push` at 560 px, `overlay` at 559 px and 400 px, and `fill` at 399 px. The widths are the measured width of the Files tab content in the main area. The default width is 260, the minimum 180, and the maximum that width minus room for a 320 px view (AC 29)
Proof: run fe | ✓ C31 navigator geometry and layout follow the dsh breakpoints

**C32** - The separator exposes `role="separator"`, `aria-orientation="vertical"` and the value attributes. ArrowLeft and ArrowRight step 20 px, Home and End jump to min and max, and dragging resizes within the clamp. The toggle hides and shows the tree with `aria-expanded` (AC 30)
Proof: run fe | ✓ C32 the tree resizes by keyboard and pointer and can be hidden

**C33** - Every `harness.workspaces.files.*` key used by the tab, and the `harness.workspace.topbar.*` keys of the Files tab label, the open-Files control and the close-tab label, exist with a non-empty value in `en.json` and `pt.json` (AC 31)
Proof: run fe | ✓ C33 every files tab string is translated in en and pt

**C34** - The existing routes `files/list`, `files/read`, `files/raw` and `files/meta` keep their contracts: raw still answers `415` for non-images. `POST /open-with/launch` with a `path` key still answers `400` (Changes underneath)
Proof: run integration | ✓ C34 existing workspace file routes and open-with launch keep their contracts

### S7 - Files tab in the topbar strip

**C35** - The topbar renders its own strip: one `role="tablist"`, one `role="presentation"` wrapper per tab holding a `role="tab"` button, and for a Files tab a sibling close button outside the tab button. With two session tabs and one Files tab open, three `role="tab"` buttons render in `openTabs` order, the Files tab shows the folder icon and "Files", and only the tab whose key equals `activeTabKey` has `aria-selected="true"`. No `ngx-decaf-tab` renders in the topbar (AC 32)
Proof: run fe | ✓ C35 the topbar strip draws session and files tabs with one selected tab

**C36** - `openFilesTab("w1")` on tabs without a Files tab appends `{ kind: "files", workspaceId: "w1" }` and sets `activeTabKey` to `files:w1`; a second call adds nothing and only activates. In the topbar, pressing the Files control does the same for `activeWorkspaceId`, and the control is disabled while no workspace is active (AC 33)
Proof: run fe | ✓ C36 the Files control adds the workspace Files tab once and activates it

**C37** - With a session open and a draft typed, activating the Files tab renders `ngx-decaf-harness-workspace-files-tab` with the tab's `workspaceId` in the chat component, keeps `[data-testid="workspace-chat"]` in the DOM with the `hidden` attribute, and leaves `activeSessionId`, the draft and the router URL unchanged; no transcript request is sent (AC 34)
Proof: run fe | ✓ C37 the active Files tab shows files in the main area and keeps the chat mounted

**C38** - Activating the session tab of `activeSessionId` after the Files tab removes `hidden` from the chat region, sends no transcript request and shows the earlier draft. The files component instance stays the same across the switch, so an expanded folder is still expanded when the Files tab is activated again. The change stream closes when the Files tab becomes inactive and reopens when it is shown again, and showing it re-lists every expanded directory (AC 35)
Proof: run fe | ✓ C38 switching back to the session keeps transcript draft and file tree state and closes the hidden stream

**C39** - A Files tab opened for `w1` still binds `workspaceId="w1"` after `selectWorkspace("w2")`, and pressing the Files control then adds a second tab `files:w2` (AC 36)
Proof: run fe | ✓ C39 a Files tab keeps its own workspace after a workspace switch

**C40** - Closing the active Files tab removes it from `openTabs`, destroys the files component (its change stream closes), sets `activeTabKey` to `session:<activeSessionId>` (or `null` with no session) and moves focus to that tab (or to the Files control when the strip is empty). Closing an inactive Files tab leaves `activeTabKey` unchanged (AC 37)
Proof: run fe | ✓ C40 closing the Files tab picks the next active tab and moves focus

**C41** - ArrowRight and ArrowLeft move focus across session and Files tab buttons without activating them (no transcript request, `activeTabKey` unchanged), Enter and Space activate the focused tab, and only the active tab button has `tabindex="0"` (AC 38)
Proof: run fe | ✓ C41 the strip keyboard moves focus and activates only on Enter or Space

**C42** - In the running app on `/workspace/<id>` with one session: open the Files tab from the topbar, then switch back to the session. The strip shows the session tab and the Files tab side by side in the topbar, not in the right panel, with the selected underline on the active one. The main area shows the files tree while Files is active and the conversation with the same draft afterwards (AC 32, AC 34, AC 35)
Proof: walk - screenshots of the topbar strip and of the main area with Files active and with the session active, light and dark, at a wide width and at 390 px, saved under `workdocs/reports/workspace-files-tab-parity/`; compare the strip against the current session-tab look

**C43** - With the Files tab active, a sidebar session click, `+` (`newSession`) and a navigation to `?sessionId=<other>` each set `activeTabKey` to `session:<id>` and remove `hidden` from the chat region; no path other than the Files control and Mod+P sets a `files:` key (AC 39)
Proof: run fe | ✓ C43 every session activation path shows the chat and selects the session tab

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `/workspaces/:workspaceId/files/search` statuses (5) | 200 C12 · 400 C12 · 401 C12 · 404 C12 · 503 C11 | - |
| `/workspaces/:workspaceId/files/changes` statuses (4) | 200 C20 · 401 C20 · 404 C20 · 429 C20 | - |
| `/workspaces/:workspaceId/files/download` statuses (6) | 200 C25 · 400 C25 · 401 C25 · 403 C25 · 404 C25 · 413 C25 | - |
| `POST /open-with/launch-path` statuses (6) | 201 C23 · 400 C23 · 401 C23 · 403 C23 · 404 C23 · 502 C23 · non-loopback 403 C23 | - |
| `POST /open-with/reveal` statuses (6) | 201 C23 · 400 C23 · 401 C23 · 403 C23 · 404 C23 · 502 C23 | - |
| Landing doors (6) | door 1 C9 C10 C11 C12 · door 2 C18 C20 · door 3 C25 · door 4 C23 C24 · door 5 C14 · door 6 C35 C36 | - |
| directory state lines (5) | loading C5 · empty C5 · hidden-only C5 · truncated C5 · failed C5 | - |
| failure codes (4) | `FS_NOT_FOUND` C5 · `FS_PATH_ESCAPE` C5 · `FS_NOT_DIRECTORY` C5 · other C5 | - |
| file menu items (7) | `Open` C22 · `Show in folder` C22 · `Open in <app>` C22 · `Copy path` C22 · `Add to chat` C22 · `Download` C22 · `Save as...` C22 | - |
| tab kinds, door 6 (2) | `session` C35 C38 C41 · `files` C35 C36 C37 C39 C40 | - |
| Files tab transitions (5) | open C36 C28 · activate C37 · switch back C38 · session activated elsewhere C43 · close C40 | - |
| placement proofs (2) | topbar strip C35 C42 · main area C37 C42 | - |
| folder menu items (2) | `Show in folder` C22 · `Copy path` C22 | - |
| rule invalid reasons (5) | `empty` C13 · `nul` C13 · `absolute` C13 · `parent` C13 · `glob` C13 | - |
| default exclusion list (19 paths) | C13, table-driven equality over all 19 in order | - |
| search rule examples, AC 9 (4) | `q=app` C9 · `q=src/app` C9 · `exclude=node_modules` C9 · `exclude=src/gen` C9 | - |
| per-file path refusals, AC 21 (5 examples) | `src/a.ts` 201 C23 · `../etc/passwd` 400 C23 · `link` 403 C23 · `missing.ts` 404 C23 · extra key 400 C23 | - |
| reveal platforms (3) | macOS C24 · Windows C24 · Linux C24 | - |
| layout modes (3) | push C31 · overlay C31 · fill C31 | - |
| icon kinds, AC 3 (5 examples) | `.ts` C3 · `.md` C3 · `png` C3 · `.json` C3 · `Makefile` C3 | - |
| keyboard keys (7) | ArrowDown C27 · ArrowUp C27 · Enter C27 C41 · Mod+P C28 · Escape C8 C21 · ArrowLeft/ArrowRight in the strip C41 · Space C41 | - |

## Swept

- validation: C12, C13, C23, C25
- failure modes: C5, C15, C19, C22
- idempotency: n/a - every new route is a read or a fire-and-forget launch; a repeated launch opens the app again, as open-with does
- authorization: C20, C23; existing - the REST bearer guard and Host guard in `src/server` cover the new workspace routes
- concurrency: C8 (abort of a superseded search), C18 (reference-counted single watcher), C20 (stream cap), C38 (only the active Files tab holds a change stream)
- data lifecycle: C14 (preferences round-trip, malformed value reads as defaults); open tabs are in memory only, so no lifecycle beyond C40 (close)
- dependency failure: C10 (no git repository), C19 (stream loss), C26 (open-with plugin absent)
- state transitions: C1, C5, C17, C19, C37, C38, C40, C43
- observability: n/a - the new services log through `logCtx` at debug as `WorkspaceFiles` does; no metric requirement

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none - spec only, plan not approved
- **Abandoned:** none
- **Walked:** none - no build yet
