# Workspace files tab parity checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p plugins/files/tsconfig.json --noEmit; npx tsc -p plugins/open-with/tsconfig.json --noEmit; npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .; npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .; npx eslint --no-error-on-unmatched-pattern plugins/files/src plugins/open-with/src src/ui/harness/right-panel src/ui/harness/workspaces src/ui/harness/public-api.ts
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/files tests/unit/plugins/open-with --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/files-workspace-search.test.ts tests/integration/server/files-workspace-changes.test.ts tests/integration/server/files-workspace-download.test.ts tests/integration/server/files-workspace-open.test.ts tests/integration/server/files-open.test.ts tests/integration/server/files-plugin-v2.test.ts tests/integration/server/files-plugin-inactive.test.ts tests/integration/server/open-with-plugin.test.ts tests/integration/server/workspace-files-raw.test.ts --runInBand --verbose
Run fe: NO_COLOR=1 npm run test:frontend -- '../../../plugins/files/src/ui/**/*.spec.ts'
Run host: NO_COLOR=1 npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts' '../ui/harness/workspaces/harness-workspace-chat/*.spec.ts' '../ui/harness/workspaces/workspace.service.spec.ts' '../ui/harness/workspaces/harness-workspace-topbar-host/*.spec.ts' 'src/app/plugins/files-panel.registration.spec.ts' 'src/app/components/shell/root-shell.component.spec.ts'
Run structure: python3 workdocs/ai/specs/features/workspace-files-tab-parity/evidence/check_structure.py
Run standards: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/b1-standards.test.ts tests/unit/structure --runInBand --verbose
Plan: workdocs/ai/specs/features/workspace-files-tab-parity/plan.md

Before `Run integration`, build what the suites load: `npm --prefix plugins/files run build` and `npm --prefix plugins/open-with run build`.

45 checks in 13 slices · 6 one-way doors · 2 open, of which 0 block (1 blocks go-live)

Test titles start with the check id. C35 to C41 were rewritten with amend 2, C42 stays the live walk, and C43 to C45 are new; the ids of the dropped session-strip checks were reused.

## Checks

### K0 - Shared contracts (first, both groups depend on it)

**C13** - `normalizeRulePath` refuses each of `empty`, `nul`, `absolute`, `parent` and `glob` with that reason and normalizes `./dist/` to `dist`. The default list equals the 19 dsh paths in order. `isDefaultRules` is false as soon as a rule is removed, disabled or moved, which is what shows the restore control (AC 12, AC 13)
Proof: run unit | ✓ C13 exclusion rules normalize refuse and restore like dsh

### A1 - Search route (backend group)

**C9** - The search matches names without `/` and paths with `/`, ignoring case. Exclusions by name and by path skip those entries, and excluded or hidden directories are never entered; the walk opens no excluded directory. Examples: `q=app`, `q=src/app`, `exclude=node_modules`, `exclude=src/gen` (AC 9)
Proof: run unit | ✓ C9 search matches names and paths and never enters excluded or hidden directories

**C10** - With `gitignore=true` in a git repository, a `.gitignore`d `dist/main.js` is absent. It is present with `gitignore=false`, and present in the same tree with no `.git` (AC 10)
Proof: run unit | ✓ C10 gitignore applies only inside a git repository

**C11** - 513 matching files give 512 matches with `truncated: true`. Passing the entry cap or an unreadable directory sets `incomplete: true`. A walk past the deadline ends with `503` `WorkspaceSearchTimeout`. A symlink to `/etc` yields no match under it (AC 11)
Proof: run unit | ✓ C11 search enforces result entry and time budgets and never follows symlinks

**C12** - `GET /workspaces/:id/files/search` answers `400` for an empty `q`, a 257-char `q`, a NUL in `q`, 65 `exclude` values and `exclude=../x`, `*.log` or `/etc`. It accepts `./dist/` as `dist`, answers `401` without the configured token, `404` for an unknown workspace and `200` with `{ query, matches, count, truncated, incomplete }` otherwise (AC 12)
Proof: run integration | ✓ C12 search route validates input and answers 200 400 401 404

### A2 - Change stream (backend group)

**C18** - Creating a file in a watched directory yields one frame naming that directory within 1000 ms; a file created in a subdirectory that is not named yields none. Ten changes inside 200 ms give one frame. Two subscribers of one directory share one `fs.watch` handle, and the last unsubscribe closes it (AC 17, AC 18)
Proof: run unit | ✓ C18 watcher reports named directories only coalesces and closes on last unsubscribe

**C20** - `GET /workspaces/:id/files/changes?dir=.&dir=src` sends `ready`, then a `change` frame after a real file write. It answers `400` for no `dir`, `/etc`, `../x`, a NUL and 65 values, `403` for a link to `/etc`, `404` for an unknown workspace, `429` for the ninth concurrent stream, and `401` without the token when one is configured (AC 17, AC 18)
Proof: run integration | ✓ C20 changes stream sends ready and change frames and answers 400 401 403 404 429

### A3 - Download route (backend group)

**C25** - `GET /workspaces/:id/files/download` answers `200` with the five door-3 headers for a text file. It answers `403` for an escape, `404` for a missing file, `400` for a directory, `413` above `files.download.maxBytes` and `401` without the configured token, sending no bytes on error (AC 23)
Proof: run integration | ✓ C25 download serves attachments with safe headers and refuses bad paths

### A4 - Per-file open routes (backend group)

**C23** - `POST /files/open` with a `workspaceId` and `POST /open-with/launch-path` answer `201` for `src/a.ts` with a relative path in the reply. They answer `400` for `../etc/passwd`, `/x`, `~/x`, `C:\x`, a NUL, a 4097-char path and an extra key, `403` for a symlink to `/etc`, `404` for `missing.ts` and for an unknown workspace, `403` for a non-loopback peer before any lookup, and `401` without the configured token. A launcher error answers `502`. No reply contains an absolute path (AC 21)
Proof: run integration | ✓ C23 per-file open routes confine the path and refuse non-loopback peers

**C24** - `openCommandFor` gives `open -R <abs>` on macOS, `explorer /select,<abs>` on Windows and `xdg-open <parent>` on Linux for `reveal`. `buildLaunchSpec` puts the absolute path of the file in place of `%f`/`%F`/`%u`/`%U`, and launch-path starts the application with the workspace root as working directory (AC 22)
Proof: run unit | ✓ C24 reveal and launch-path argv per platform without a shell

**C34** - `files/list`, `files/read`, `files/raw` and `files/meta` keep their contracts: raw still answers `415` for non-images. `GET /files/search` still answers the `{ files, truncated }` index and `POST /files/open` without `workspaceId` still answers the canonical path. `POST /open-with/launch` with a `path` key still answers `400` (Changes underneath)
Proof: run integration | ✓ C34 existing file routes and open-with launch keep their contracts

### U1 - Move into the plugin (client group)

**C39** - The default client sends `Authorization: Bearer <token>` on the change stream, the search and the download, and builds the routes of doors 1 to 4. `provideWorkspaceFilesTransport(Fake)` makes the component use `Fake` (AC 37)
Proof: run fe | ✓ C39 the default client authenticates every request and can be replaced

**C44** - The tree of `plugins/files/src/ui` is exactly the target tree, the old folder is gone, `@harness/ui` no longer exports the component, `ui/` imports only its own `ui/` and `shared/`, the core aliases, Angular and for-angular, and names no host symbol (AC 33, Changes underneath)
Proof: run structure | STRUCTURE OK

**C45** - The batch B1 standards and the structure suites pass with the component in its new folder: none of them reads the old path (Changes underneath)
Proof: run standards | ✓ keeps a theme.ts in every B1 component folder

### U2 - Tree in place (client group)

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

### U3 - Header, reload and live refresh (client group)

**C16** - The header shows the workspace path (full path in `title`), then reload, the search toggle and the open-with split button bound to `workspaceId` and `workspacePath`. The search toggle opens the bar and focuses the field (AC 15)
Proof: run fe | ✓ C16 header shows path reload search toggle and opener in order

**C17** - Reload re-lists the root and every expanded directory while keeping drawn rows, and re-runs the search while the field has text (AC 16)
Proof: run fe | ✓ C17 reload refreshes expanded levels in place and reruns the search

**C19** - While visible, the stream names the root and the expanded directories, at most 64. On a `change` frame the tab re-lists only the directories it names. Expanding a folder opens the new stream before the earlier one closes. A stream error leaves the tree usable and reconnects after 1 s, 2 s and 4 s, capped at 30 s, then re-lists every expanded directory (AC 17, AC 18)
Proof: run fe | ✓ C19 change frames refresh only expanded directories and the stream reconnects with backoff

### U4 - Search in the tab (client group)

**C8** - Typing a query calls the search route with trimmed `q`, the enabled rules as `exclude`, `hidden` and `gitignore`. It draws a pruned, fully expanded result tree with `<mark>` highlights and a live `Results: <n>` line, and aborts the prior request on a new query. Clearing restores the tree's earlier expansion (AC 8)
Proof: run fe | ✓ C8 search draws highlighted pruned results with a count and clearing restores the tree

**C14** - The settings panel adds a rule at the top, toggles and removes rules and saves them on close. The eye and the `.gitignore` checkbox save at once to `localStorage` key `dcf-harness-workspace-files-search.v1`, under the workspace root and storing only the changed fields. A malformed stored value reads as the defaults (AC 13)
Proof: run fe | ✓ C14 search preferences persist per root with only changed fields

**C15** - An empty result shows "No matches" with the filter hint control. The truncated and incomplete lines follow their flags, and a failed search shows the reason with Retry (AC 14)
Proof: run fe | ✓ C15 search shows empty hint truncated incomplete and failure states

### U5 - Context menus (client group)

**C21** - A file row's menu lists Open, Show in folder, Open in <app>, Copy path, Add to chat, Download and Save as..., with separators before Add to chat and Download, and no Open in float item. A folder row's menu lists Show in folder and Copy path. Escape closes it and refocuses the row (AC 19)
Proof: run fe | ✓ C21 file and folder rows open the dsh menus in order

**C22** - Choosing each item does its action: the file view inside the component, the reveal post to `/files/open`, the launch-path post with `defaultEditor` or the file manager, the absolute path on the clipboard with a confirmation, the attachment saved from an authenticated request, and `showSaveFilePicker` with its download fallback. Add to chat calls `addReference("src/a.ts")` once; the item is absent when no host provides the token and disabled for `my file.ts`. A failure shows a `role="alert"` naming the action (AC 20)
Proof: run fe | ✓ C22 each menu item performs its action and failures raise an alert

**C26** - When `/open-with/*` answers `404` the file menu has no Open in <app> and the header has no opener; Show in folder stays (AC 24)
Proof: run fe | ✓ C26 menu and header drop the application items when open-with is disabled

### U6 - File view beside the tree (client group)

**C30** - Activating a file shows the file view with the tree beside it inside the component, emits `fileSelected`, and renders no inline preview below the list. Close returns to the tree alone (AC 28)
Proof: run fe | ✓ C30 a file opens in the file view beside the tree

**C31** - `navigatorGeometry` and the layout mode give `push` at 560 px, `overlay` at 559 px and 400 px, and `fill` at 399 px. The default width is 260 and the minimum 180; the maximum is 464 at 800 px (800 less 336) and 380 at 500 px (500 less 120). At 320 px, opening a file hides the tree and shows the file, and the toggle brings the tree back (AC 29)
Proof: run fe | ✓ C31 navigator geometry and layout follow the dsh breakpoints

**C32** - The separator exposes `role="separator"`, `aria-orientation="vertical"` and the value attributes. ArrowLeft and ArrowRight step 20 px, Home and End jump to min and max, and dragging resizes within the clamp. The toggle hides and shows the tree with `aria-expanded` (AC 30)
Proof: run fe | ✓ C32 the tree resizes by keyboard and pointer and can be hidden

**C33** - Every translation key used in the templates and code of `plugins/files/src/ui` and by the preview component has a non-empty value in `en.json` and `pt.json` (AC 31)
Proof: run fe | ✓ C33 every files tab string is translated in en and pt

### U7 - Keyboard and current file (client group)

**C27** - ArrowDown from the field focuses the first row. ArrowUp and ArrowDown move between rows, ArrowUp on the first row returns to the field, Enter acts as a click, and modified or composing keys are ignored (AC 25)
Proof: run fe | ✓ C27 arrow keys move between the field and rows

**C28** - A new `focusRequest` value opens the search bar and focuses the search field after the render, also when the component mounts with the request already set (AC 26)
Proof: run fe | ✓ C28 a focus request opens the search and focuses the field

**C29** - The file on view carries `aria-current="true"` and the active fill. Opening a file under collapsed ancestors expands them level by level and scrolls the row into view, and collapsing an ancestor mid-reveal ends it (AC 27)
Proof: run fe | ✓ C29 the current file is marked and revealed

### U8 - Right panel entry and host contract (client group)

**C35** - The registry holds one `files.panel` entry with order 20, icon `folder-open` and the `harness.workspace.rightPanel.files.*` keys, mounting `HarnessWorkspaceFilesTab`, and no `stub.files` entry (AC 32)
Proof: run host | ✓ C35 the right panel lists the files plugin instead of its stub

**C36** - The right panel forwards `workspaceId`, `workspacePath` and `defaultEditor` of the active workspace to an entry that names them in `hostInputs`, and leaves out names that are not listed (AC 33)
Proof: run host | ✓ C36 the right panel forwards the workspace inputs

**C37** - With width 0 the component holds no stream and keeps its expanded folder, search text and file view. When the width is above 0 again it opens one stream and re-lists the root and the expanded folder without clearing the rows (AC 34)
Proof: run fe | ✓ C37 a hidden tab keeps its state and holds no stream

**C38** - Changing `workspaceId` from `w1` to `w2` aborts the running requests, closes the `w1` stream, clears the expanded set, the search and the file view and lists `w2`; a late `w1` answer draws nothing. `null` shows the pick-a-workspace line and sends no request. Destroying the component closes the stream and revokes its object URLs (AC 35, AC 36)
Proof: run fe | ✓ C38 a workspace switch restarts the tree and destroy releases everything

**C40** - With `files/changes` answering `404` while `files/list` answers `200`, the search control, Show in folder, Add to chat, Download and Save as... are absent, no reconnect is scheduled, and expanding a folder and opening a file still work (AC 38)
Proof: run fe | ✓ C40 without the files plugin routes the tree and the view keep working

**C41** - Ctrl+P (Meta+P on macOS) with the right panel mounted calls `preventDefault`, opens one `files.panel` tab (the open one when present) and passes a new `focusRequest`; the root shell shows the right region, or its drawer at narrow widths. A key with Shift or Alt is ignored (AC 26)
Proof: run host | ✓ C41 Mod+P opens the files entry shows the region and blocks print

**C43** - `addReference("src/a.ts")` of the token the application provides inserts `@src/a.ts ` at the composer caret through `insertAtCursor` and keeps the rest of the draft (AC 20)
Proof: run host | ✓ C43 add to chat inserts the mention at the composer caret

**C42** - In the running application on `/workspace/<id>` with the files plugin enabled: open Files from the right panel launcher, expand a folder, create a file in it from a shell and see it appear, search, open a file, add it to the chat and press Ctrl+P. Each step shows its result; the session strip and the chat look as before (AC 17, AC 26, AC 32, AC 39)
Proof: walk - screenshots of the tree, the search, the file menu and the file view, light and dark, with the right region at 320 px and at 640 px and with the page at 390 px, saved in `evidence/` as `after-<state>-<width>-<scheme>.png`. There is no dsh screenshot to compare with: appearance is checked against the cited CSS values

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `/workspaces/:workspaceId/files/search` statuses (5) | 200 C12 · 400 C12 · 401 C12 · 404 C12 · 503 C11 | - |
| `/workspaces/:workspaceId/files/changes` statuses (6) | 200 C20 · 400 C20 · 401 C20 · 403 C20 · 404 C20 · 429 C20 | - |
| `/workspaces/:workspaceId/files/download` statuses (6) | 200 C25 · 400 C25 · 401 C25 · 403 C25 · 404 C25 · 413 C25 | - |
| `POST /files/open` with a workspace, statuses (6) | 201 C23 · 400 C23 · 401 C23 · 403 C23 · 404 C23 · 502 C23 | - |
| `POST /open-with/launch-path` statuses (6) | 201 C23 · 400 C23 · 401 C23 · 403 C23 · 404 C23 · 502 C23 | - |
| Landing doors (6) | door 1 C9 C10 C11 C12 · door 2 C18 C20 · door 3 C25 · door 4 C23 C24 · door 5 C14 · door 6 C36 C39 C43 | - |
| directory state lines (5) | loading C5 · empty C5 · hidden-only C5 · truncated C5 · failed C5 | - |
| failure codes (4) | `FS_NOT_FOUND` C5 · `FS_PATH_ESCAPE` C5 · `FS_NOT_DIRECTORY` C5 · other C5 | - |
| file menu items (7) | `Open` C22 · `Show in folder` C22 · `Open in <app>` C22 · `Copy path` C22 · `Add to chat` C22 C43 · `Download` C22 · `Save as...` C22 | - |
| folder menu items (2) | `Show in folder` C22 · `Copy path` C22 | - |
| rule invalid reasons (5) | `empty` C13 · `nul` C13 · `absolute` C13 · `parent` C13 · `glob` C13 | - |
| default exclusion list (19 paths) | C13, table-driven equality over all 19 in order | - |
| search rule examples, AC 9 (4) | `q=app` C9 · `q=src/app` C9 · `exclude=node_modules` C9 · `exclude=src/gen` C9 | - |
| per-file path refusals, AC 21 (5 examples) | `src/a.ts` 201 C23 · `../etc/passwd` 400 C23 · `link` 403 C23 · `missing.ts` 404 C23 · extra key 400 C23 | - |
| reveal platforms (3) | macOS C24 · Windows C24 · Linux C24 | - |
| layout modes (3) | push C31 · overlay C31 · fill C31 | - |
| icon kinds, AC 3 (5 examples) | `.ts` C3 · `.md` C3 · `png` C3 · `.json` C3 · `Makefile` C3 | - |
| host inputs (4) | `workspaceId` C36 C38 · `workspacePath` C16 C36 · `defaultEditor` C22 C36 · `focusRequest` C28 C41 | - |
| visibility transitions (4) | hide C37 · show C37 · workspace switch C38 · destroy C38 | - |
| disabled plugins (2) | open-with C26 · files C40 | - |
| keyboard keys (5) | ArrowDown C27 · ArrowUp C27 · Enter C27 · Mod+P C41 · Escape C8 C21 | - |

## Swept

- validation: C12, C13, C20, C23, C25
- failure modes: C5, C15, C19, C22
- idempotency: n/a - every new route is a read or a fire-and-forget launch; a repeated launch opens the application again, as open-with does
- authorization: C12, C20, C23, C25, C39; existing - the REST bearer guard and the Host guard of `src/server` cover the plugin routes
- concurrency: C8 (abort of a superseded search), C18 (reference-counted watches), C20 (stream cap), C38 (late answers of another workspace)
- data lifecycle: C14 (preferences round-trip, malformed value reads as defaults), C38 (object URLs revoked)
- dependency failure: C10 (no git repository), C19 (stream loss), C26 (open-with absent), C40 (files plugin absent)
- state transitions: C1, C5, C17, C19, C37, C38, C41
- observability: n/a - the services log through `logCtx` as the other services of the plugin do; no metric requirement

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** `amendment-1.md` is not approved; nothing in it is built from this file
- **Abandoned:** none
- **Walked:** C42 on scratch HEAD `80016db6` (fresh `mktemp -d` copy, linked `node_modules`, own ports `46311`/`46312`, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`, mock LLM, files + open-with plugins): every step held. Root tree lists folders first without dot-files; a file created in expanded `src` appeared in 278 ms while a file created in collapsed `docs` changed nothing; search `app` showed 2 results, disabling `node_modules` in the search settings raised it to 5, and Escape restored the tree; at 320 px opening a file hid the tree and the toggle brought it back, at 640 px the tree sat beside the file; file menu actions Show in folder (201), Open in Visual Studio Code (201), Copy path, Add to chat (`hello @src/app.ts world` kept the draft), Download (`app.ts`); terminal tab switch and back preserved the search text, file view and results; closing the region and pressing Ctrl+P prevented print, reopened the region, kept one Files tab and focused the search field; after restarting the server without the files plugin the tree and file view worked while search, Show in folder, Add to chat, Download and Save as... were absent and only `files/changes` answered 404. Screenshots in `evidence/after-*.png` cover tree, search, settings, file and folder menus, file view, empty, search-empty, error and disabled plugin at 320 px, 640 px and 390 px drawer, light and dark. The walk found and fixed two live defects: the files tab host did not fill the right-panel tabpanel, and the context menu's fixed child was positioned outside the viewport (commit `80016db6`).
- **Closed (2026-12-22, build):** C1-C45 implemented; C35-C41 and C43 host checks added, C37/C38/C40 component checks added, C44 `STRUCTURE OK`, C45 standards green; live walk C42 passed as above. `check_proofs.py`: 51 pass, 0 fail at HEAD `80016db6` (tree dirty only because neighbour lanes have uncommitted files; run with `PATH="$PWD/node_modules/.bin:$PATH"` so `/bin/sh` picks the local TypeScript 6.0.3 instead of global 5.8.3).
