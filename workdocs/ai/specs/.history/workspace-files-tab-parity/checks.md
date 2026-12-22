# Workspace files tab parity checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p plugins/files/tsconfig.json --noEmit; npx tsc -p plugins/open-with/tsconfig.json --noEmit; npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .; npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .; npx eslint --no-error-on-unmatched-pattern plugins/files/src plugins/open-with/src src/ui/harness/right-panel src/ui/harness/workspaces src/ui/harness/public-api.ts src/server/bootstrap.ts src/core/config.ts
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/files tests/unit/plugins/open-with tests/unit/server/boot-config.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/files-workspace-search.test.ts tests/integration/server/files-workspace-changes.test.ts tests/integration/server/files-workspace-download.test.ts tests/integration/server/files-workspace-open.test.ts tests/integration/server/files-workspace-tree.test.ts tests/integration/server/files-workspace-content.test.ts tests/integration/server/files-workspace-mutations.test.ts tests/integration/server/files-workspace-upload.test.ts tests/integration/server/files-extras.test.ts tests/integration/server/files-quotes.test.ts tests/integration/server/files-open.test.ts tests/integration/server/files-plugin-v2.test.ts tests/integration/server/files-plugin-inactive.test.ts tests/integration/server/open-with-plugin.test.ts tests/integration/server/workspace-files-raw.test.ts --runInBand --verbose
Run fe: NO_COLOR=1 npm run test:frontend -- '../../../plugins/files/src/ui/**/*.spec.ts'
Run host: NO_COLOR=1 npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts' '../ui/harness/workspaces/harness-workspace-chat/*.spec.ts' '../ui/harness/workspaces/workspace.service.spec.ts' '../ui/harness/workspaces/harness-workspace-topbar-host/*.spec.ts' 'src/app/plugins/files-panel.registration.spec.ts' 'src/app/components/shell/root-shell.component.spec.ts' 'src/app/components/main/main.component.spec.ts'
Run structure: python3 workdocs/ai/specs/features/workspace-files-tab-parity/evidence/check_structure_amendment_1.py
Run standards: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/b1-standards.test.ts tests/unit/structure --runInBand --verbose
Plan: workdocs/ai/specs/features/workspace-files-tab-parity/plan.md
Amendment: workdocs/ai/specs/features/workspace-files-tab-parity/amendment-1.md (approved 2026-12-22, wins over the plan)

Before `Run integration`, build what the suites load: `npm --prefix plugins/files run build` and `npm --prefix plugins/open-with run build`.

81 checks in 24 groups · 17 one-way doors, 6 of the plan (1 superseded) and 11 of the amendment · 0 open

Test titles start with the check id. Amendment 1 rewrote C1 to C17 except C15 (reused), C21, C22, C25, C26, C28 to C32, C40, C42 and C44: their tests are rewritten, not
adapted, because the claim changed. C46 to C77 are new. Owner's decisions of 2026-12-22: the search stays as delivered, so C8, C9, C11 and C12 keep their delivered claims and titles, and the delivered C13, C10, C14 and C15 claims come back as C80 to C83; C78 and C79 are the composer chips. C18 to C20, C23, C24, C27, C33 to C39, C41, C43 and C45 are as delivered. The proofs of the first delivery stay in `proofs.md` until the next run.

## Checks

### K1 - Shared contracts (first, both lanes depend on it)

**C10** - `*.log`, `src/gen`, `**/tmp/x`, `a?c`, `**` alone, a pattern over 256 characters and a 65th pattern give the results of AC 206; a name of 255 characters against a pattern with 8 wildcards ends under 100 ms (AC 206)
Proof: run unit | ✓ C10 excluded patterns match names paths and suffixes

**C13** - A settings row without the four fields reads as the defaults of door 6; `PUT /files/settings` accepts each one and refuses a 65th pattern, a pattern of 257 characters, a list with a number and an unknown field (AC 247)
Proof: run unit | ✓ C13 files settings carry patterns folders gutter and pins

### B1 - Tree, search, default plugin (backend lane)

**C9** - The search matches names without `/` and paths with `/`, ignoring case. Exclusions by name and by path skip those entries, and excluded or hidden directories are never entered; a path hidden by `excludedPatterns` is neither returned nor walked into (AC 209)
Proof: run unit | ✓ C9 search matches names and paths and never enters excluded or hidden directories

**C11** - 513 matching files give 512 matches with `truncated: true`. Passing the entry cap or an unreadable directory sets `incomplete: true`. A walk past the deadline ends with `503`. A symlink to `/etc` yields no match under it (AC 208)
Proof: run unit | ✓ C11 search enforces result entry and time budgets and never follows symlinks

**C12** - `GET /workspaces/:id/files/search` answers `400` for an empty `q`, a 257-char `q`, a NUL in `q`, 65 `exclude` values and a bad `exclude`, `401`, `404`, and `200` with `{ query, matches, count, truncated, incomplete }` (AC 208)
Proof: run integration | ✓ C12 search route validates input and answers 200 400 401 404

**C46** - `GET /workspaces/:workspaceId/files/tree` answers `200` with `link`, `broken`, `hidden` and `compact` set for a folder that has each case, without the excluded names; at 1001 entries `truncated: true`; `400`, `401`, `403` for a link that leaves the workspace, `404` (AC 202, AC 205, AC 206)
Proof: run integration | ✓ C46 tree route lists links hidden and compact entries

**C47** - `resolveEnabledPlugins([], [])` is the three names of door 10 in order; the disabled list removes files; an explicit list replaces all (AC 255)
Proof: run unit | ✓ C47 the files plugin is enabled by default

### K2 - Composer chips contract

**C78** - A selection of 500 characters gives the fenced block headed `<path>:<first>-<last>`, one of 501 the heading; the preview gives lines only for one occurrence (AC 253)
Proof: run unit | ✓ C78 a selection becomes a fenced block or its heading

### B7 - Composer chip store (backend lane)

**C79** - `GET` and `PUT /files/sessions/:sessionId/quotes` answer each status of the Surface table; 201 chips, a text of 8193 characters, an unknown key and an absolute or `..` path get `400`, a list over 524288 bytes `413`; an empty list removes the row; an unknown session gets `404` (AC 258)
Proof: run integration | ✓ C79 quote routes keep bounded chips per session

### Search, kept as delivered (owner's decision of 2026-12-22)

**C80** - With `gitignore=true` in a git repository a `.gitignore`d `dist/main.js` is absent; present with `gitignore=false` and in the same tree with no `.git` (AC 208)
Proof: run unit | ✓ C10 gitignore applies only inside a git repository

**C81** - `normalizeRulePath` refuses `empty`, `nul`, `absolute`, `parent` and `glob` and normalizes `./dist/`; the default list has its 19 paths; `isDefaultRules` is false once a rule changes (AC 208)
Proof: run unit | ✓ C13 exclusion rules normalize refuse and restore

**C82** - The settings panel of the search adds, toggles and removes rules and saves them per root; the eye and the `.gitignore` checkbox save at once (AC 208)
Proof: run fe | ✓ C14 search preferences persist per root with only changed fields

**C83** - An empty result, the truncated and incomplete lines and a failed search with Retry show as delivered (AC 208)
Proof: run fe | ✓ C15 search shows empty hint truncated incomplete and failure states

### A2 - Change stream (delivered)

**C18** - Creating a file in a watched directory yields one frame naming that directory within 1000 ms; a file created in a subdirectory that is not named yields none. Ten changes inside 200 ms give one frame. Two subscribers of one directory share one `fs.watch` handle, and the last unsubscribe closes it (AC 17, AC 18)
Proof: run unit | ✓ C18 watcher reports named directories only coalesces and closes on last unsubscribe

**C20** - `GET /workspaces/:id/files/changes?dir=.&dir=src` sends `ready`, then a `change` frame after a real file write. It answers `400` for no `dir`, `/etc`, `../x`, a NUL and 65 values, `403` for a link to `/etc`, `404` for an unknown workspace, `429` for the ninth concurrent stream, and `401` without the token when one is configured (AC 17, AC 18)
Proof: run integration | ✓ C20 changes stream sends ready and change frames and answers 400 401 403 404 429

### B2 - Content (backend lane)

**C48** - Each of the 10 encodings, `lf`, `crlf`, mixed endings and a file with no final line break read as the same text; NUL reads as `binary`, 5242881 bytes as `too-large`, a file without write permission as `writable: false`; `version` is the SHA-256 of the bytes (AC 218, AC 220, AC 224)
Proof: run unit | ✓ C48 content reads each encoding ending and kind

**C49** - Saving the text that was read gives the same bytes for each encoding and ending; mode `0640` stays; a write that fails half way leaves the old bytes and no temporary file; a character GBK cannot hold gives `422` and no change; a link keeps being a link (AC 220, AC 225)
Proof: run unit | ✓ C49 save keeps encoding ending mode and link

**C50** - A save with an old version gives `409` and leaves the bytes; two saves at the same time with one version give one `200` and one `409`; a request without a version gives `400` (AC 221)
Proof: run unit | ✓ C50 a changed file is never overwritten

**C51** - With the parent folder replaced by a link to an outside folder right after it was opened, read, save, create, rename, delete and upload change and return nothing outside; the same with `/proc` taken away through the seam ends in `403` (AC 225)
Proof: run unit | ✓ C51 operations stay in the folder that was proved

**C52** - `GET` and `PUT /workspaces/:workspaceId/files/content` answer each status of the Surface table; a GBK file of 5000000 bytes that is over 5242880 bytes in UTF-8 is saved, and a body of 8388609 bytes gets `413`. A foreign Origin gets `403`, and `application/octet-stream` on any other route still gets `415` (AC 226, AC 227)
Proof: run integration | ✓ C52 content routes answer their statuses and the host guard stays

**C53** - `GET /workspaces/:workspaceId/files/content/page` over a 6 MiB file gives pages that join into the file, cut at line breaks, also in UTF-16, with `eof: true` on the last; `400`, `401`, `403`, `404` (AC 240)
Proof: run integration | ✓ C53 content pages join into the file

### B3 - Create, rename, delete, download (backend lane)

**C25** - Download answers `200` with its five headers, also for a link to a file inside the workspace; `403` for a link or a swapped folder that leaves it, `404`, `400`, `413`, `401`, with no bytes on error (AC 205, AC 225)
Proof: run integration | ✓ C25 download serves files and inside links and refuses the rest

**C54** - Create, rename and delete do AC 230 and AC 232: an existing name `409` and unchanged, the root `400`, a link to a folder removed without its target, a folder removed with everything inside (AC 230, AC 232)
Proof: run unit | ✓ C54 mutations act on the entry and never on a link target

**C55** - `POST /workspaces/:workspaceId/files/create`, `/workspaces/:workspaceId/files/rename` and `/workspaces/:workspaceId/files/delete` answer each status of the Surface table; an extra key gets `400` (AC 226, AC 230)
Proof: run integration | ✓ C55 mutation routes answer their statuses

### B4 - Upload (backend lane)

**C56** - An upload of `a/b/c.bin` creates the folders; a stream that stops half way and one byte over the limit leave no file and no temporary file; an existing file gives `409` and with `replace=true` is replaced (AC 235, AC 236)
Proof: run unit | ✓ C56 upload writes whole files only

**C57** - `POST /workspaces/:workspaceId/files/upload` answers `201`, `400` for `../x`, `/x` and an empty segment, `401`, `403`, `404`, `409`, `413` before the body is read when `Content-Length` is over (AC 236)
Proof: run integration | ✓ C57 upload route answers its statuses

### B5 - Extras (backend lane)

**C58** - Against a local server: a right archive is installed with the listed files only and the marker last; a changed byte, a redirect, a size over the limit, a time-out and a cancel leave nothing and keep the earlier install; `../x` and a link inside the archive are not written; nothing is written outside the extras folder (AC 243, AC 244)
Proof: run unit | ✓ C58 an extra is verified before it is opened

**C59** - `GET /files/extras`, `GET /files/extras/events`, `POST` and `DELETE /files/extras/:id/install`, `DELETE /files/extras/:id` and `GET /files/extras/:id/files/:name` answer each status of the Surface table; a peer that is not local gets `403` before the id is looked up; a changed file gets `409` (AC 244, AC 245)
Proof: run integration | ✓ C59 extras routes keep installs local and files verified

### B6 - Git (moved)

Owner's decision of 2026-12-22: git is its own plugin, `plugins/git`. C60 and C77 move to the git spec and are not proved here. C15 and C75 (marks in the client) read the git contracts of K1, which the git plugin moves to `@decaf-ts/harness-git/shared`.

### A4 - Per-file open routes (delivered)

**C23** - `POST /files/open` with a `workspaceId` and `POST /open-with/launch-path` answer `201` for `src/a.ts` with a relative path in the reply. They answer `400` for `../etc/passwd`, `/x`, `~/x`, `C:\x`, a NUL, a 4097-char path and an extra key, `403` for a symlink to `/etc`, `404` for `missing.ts` and for an unknown workspace, `403` for a non-loopback peer before any lookup, and `401` without the configured token. A launcher error answers `502`. No reply contains an absolute path (AC 21)
Proof: run integration | ✓ C23 per-file open routes confine the path and refuse non-loopback peers

**C24** - `openCommandFor` gives `open -R <abs>` on macOS, `explorer /select,<abs>` on Windows and `xdg-open <parent>` on Linux for `reveal`. `buildLaunchSpec` puts the absolute path of the file in place of `%f`/`%F`/`%u`/`%U`, and launch-path starts the application with the workspace root as working directory (AC 22)
Proof: run unit | ✓ C24 reveal and launch-path argv per platform without a shell

**C34** - `files/list`, `files/read`, `files/raw` and `files/meta` keep their contracts: raw still answers `415` for non-images. `GET /files/search` still answers the `{ files, truncated }` index and `POST /files/open` without `workspaceId` still answers the canonical path. `POST /open-with/launch` with a `path` key still answers `400` (Changes underneath)
Proof: run integration | ✓ C34 existing file routes and open-with launch keep their contracts

### U1 - Transport and standards (delivered)

**C39** - The default client sends `Authorization: Bearer <token>` on the change stream, the search and the download, and builds the routes of doors 1 to 4. `provideWorkspaceFilesTransport(Fake)` makes the component use `Fake` (AC 37)
Proof: run fe | ✓ C39 the default client authenticates every request and can be replaced

**C45** - The batch B1 standards and the structure suites pass with the component in its new folder: none of them reads the old path (Changes underneath)
Proof: run standards | ✓ keeps a theme.ts in every B1 component folder

### R1 - Tree, header, search (client lane)

**C1** - The root row shows the folder name and its entries sit one level below. Activating a closed folder lists it before it opens; an answer that takes over 2000 ms opens it with a loading line; an empty folder stays closed. Closing `a/` and opening it again shows `a/b/` still open (AC 201, AC 203)
Proof: run fe | ✓ C1 folders open after their listing and remember what was open below

**C2** - `file10`, `file2`, `B`, folder `a` -> `a`, `B`, `file10`, `file2`. The menu sorts by type (no extension first, then extension, then name) and turns Folders first off and on; a link to a folder sorts as a folder (AC 204)
Proof: run fe | ✓ C2 levels sort by name or type with folders first

**C3** - Folders have a chevron and a folder icon and files the icon of their type: `.ts`, `.md`, `.png`, `.pdf`, `.xlsx`, `.zip` and an unknown name give seven different sprite names with the folder (AC 201)
Proof: run fe | ✓ C3 rows draw folder and file-type icons

**C4** - `.env` and `.github/` are listed with the dimmed class, and no control of the tab hides them (AC 202)
Proof: run fe | ✓ C4 hidden entries are always listed and dimmed

**C5** - A failed listing opens the folder with its failure line: not found, outside the workspace, not a directory, other. `truncated: true` adds its line after the entries. A failed refresh keeps the rows (AC 203, AC 205)
Proof: run fe | ✓ C5 each directory shows its loading empty hidden-only truncated or failed line

**C6** - Rows are 28 px high with `22 * level + 6` px of indent and a label that cuts with an ellipsis; every colour class has its `dark:` pair (AC 201)
Proof: run fe | ✓ C6 rows use the row height and indent

**C7** - A link to a folder opens, a link to a file opens the file, both with the link mark; a broken link has its own mark and shows the failure when opened (AC 205)
Proof: run fe | ✓ C7 links are marked and a 404 of the tree route falls back to the list

**C8** - Typing a query calls the search route with trimmed `q`, the enabled rules as `exclude`, `hidden` and `gitignore`; it draws a pruned result tree with highlights and a count and aborts the prior request (AC 208)
Proof: run fe | ✓ C8 search draws highlighted pruned results with a count and clearing restores the tree

**C16** - The header holds the search control of today, sort, refresh, Upload files and Upload folder, with names for screen readers, and no path line or opener (AC 207)
Proof: run fe | ✓ C16 header holds search, rules, sort and refresh in order

**C17** - Refresh and a window `focus` list the root and every open folder again and keep the rows meanwhile (AC 207)
Proof: run fe | ✓ C17 reload refreshes expanded levels in place and reruns the search

**C19** - While visible, the stream names the root and the expanded directories, at most 64. On a `change` frame the tab re-lists only the directories it names. Expanding a folder opens the new stream before the earlier one closes. A stream error leaves the tree usable and reconnects after 1 s, 2 s and 4 s, capped at 30 s, then re-lists every expanded directory (AC 17, AC 18)
Proof: run fe | ✓ C19 change frames refresh only expanded directories and the stream reconnects with backoff

### R2 - Menus (client lane)

**C21** - The menu of a file, of a folder and of the root has exactly the items of AC 210 in that order; Escape closes it and gives the focus back to the row (AC 210)
Proof: run fe | ✓ C21 menus of file folder and root follow the fixed order

**C22** - Each item does its action: default app and file manager through `/files/open`, a chosen application through `/open-with/launch-path`, download, both copies with the "Copied" label for 1200 ms. A failure shows an alert that can be closed (AC 210, AC 212, AC 214)
Proof: run fe | ✓ C22 each menu item performs its action and failures raise an alert

**C26** - With `/open-with/*` answering `404` the menus have no Open with and no pinned application; default app and file manager stay (AC 214)
Proof: run fe | ✓ C26 menus drop the applications when open-with is disabled

**C61** - Open with lists the applications with a pin; a pin puts the application on the first level at once and saves `pinnedApps`. The chat button of a row adds a `file` or `folder` chip with `@src/a.ts`, `@src/` and `@./`, is disabled for `my file.ts` and absent without a chat (AC 211, AC 213)
Proof: run fe | ✓ C61 pins stay on the first level and rows add to the chat

### R3 - File view and tree side by side (client lane)

**C30** - Activating a file replaces the tree with the view and emits `fileSelected`; the tree control opens it on the right; with it open another file changes the view and leaves it open; close goes back to the full tree, and the next file keeps the last choice of the user (AC 215)
Proof: run fe | ✓ C30 a file replaces the tree and the tree docks on the right

**C31** - Width 240 by default, 160 and 480 as limits; at 399 px the tree covers the view and choosing a file closes it, at 400 px it sits beside (AC 215)
Proof: run fe | ✓ C31 the tree covers a narrow panel and closes on a choice

**C32** - Dragging left and ArrowLeft widen, ArrowRight narrows, Home and End jump to 160 and 480; the separator has its role and values (AC 216)
Proof: run fe | ✓ C32 the tree resizes by keyboard and pointer and can be hidden

**C62** - Enter in the path field opens the typed path, a missing one shows the failure and keeps the field, Escape and leaving restore it (AC 217)
Proof: run fe | ✓ C62 the path field opens a typed path

### U7 - Keyboard and current file (delivered, moved with the tree)

**C27** - ArrowDown from the field focuses the first row. ArrowUp and ArrowDown move between rows, ArrowUp on the first row returns to the field, Enter acts as a click, and modified or composing keys are ignored (AC 25)
Proof: run fe | ✓ C27 arrow keys move between the field and rows

**C28** - A new `focusRequest` value focuses the search field after the render, also when the component mounts with the request already set (AC 26)
Proof: run fe | ✓ C28 a focus request opens the search and focuses the field

**C29** - The row of the open file carries `aria-current="true"` and the active fill when the tree is open beside it (AC 27)
Proof: run fe | ✓ C29 the current file is marked and revealed

### R4 - One tab per file (client lane)

**C84** - With a host of tabs, choosing a file asks it for a tab and leaves the tree; `openRequest` shows the file it names
Proof: run fe | ✓ C84 with a host of tabs a file opens in its own tab, and a tab shows what it is asked

**C85** - The right panel keeps one tab per instance key with its title, activates the existing one, restores them after a reload, lists them in their workspace only and lets `canClose()` keep one
Proof: run host | ✓ [C85] opens one tab per instance, restores them and lists them in their workspace only

### R5 - Split panes (client lane)

**C86** - The pane tree splits at an edge, joins at the centre and drops an empty pane
Proof: run host | ✓ [C86] splits at an edge, joins at the centre and drops an empty pane

**C87** - A tab opens to the side or in the lower pane, the next lower ones join it; a badge shows on the tab; renaming and closing by key apply
Proof: run host | ✓ [C87] opens to the side and below in their own panes, with a badge and a saved state

### E1 - Editor (client lane)

**C63** - Typing shows the unsaved mark; Ctrl+S and Meta+S save once with the version of the read and show Saving then Saved; a failure shows Save failed and keeps the text. Undo and find work. The mixed endings line shows. A binary, a too large and a read-only file have no Save and say why (AC 218, AC 219, AC 220, AC 224)
Proof: run fe | ✓ C63 the editor saves with its version and shows its state

**C64** - A `409` opens the dialog with two answers: Cancel keeps the text, Confirm reads the version and saves with it; a second `409` opens the dialog again (AC 221)
Proof: run fe | ✓ C64 a conflict asks before anything is overwritten

**C65** - With unsaved text, opening another file, close, refresh, delete and a typed path ask first; a workspace change and `beforeunload` keep the draft. Opening the file offers the draft, with the changed line when its version is old. Limits of 8, 200000 and 600000 drop the oldest (AC 222, AC 223)
Proof: run fe | ✓ C65 unsaved text is asked for or kept as a draft

### E2 - Create, rename, delete (client lane)

**C66** - New file, New folder, Rename and Delete do AC 228 to AC 231 in the tree: field, reason, input method, dialog. Renaming a folder above the open file changes its path and keeps the unsaved text; deleting it closes the view (AC 228, AC 229, AC 231, AC 233)
Proof: run fe | ✓ C66 entries are created renamed and deleted in the tree

### E3 - Upload (client lane)

**C67** - The three controls and a drop on the root, on a folder row and on a file row send each file to the right path, folders with their structure. The panel shows count and name, Escape cancels, a failure does not stop the rest, an existing file asks once (AC 234, AC 235, AC 236)
Proof: run fe | ✓ C67 uploads ask before replacing

### V1 - Viewers (client lane)

**C68** - An SVG with a script shows in an `img`; a PDF in a frame over an object URL; a binary file as notice and download; the bytes come from `/files/download`, and its `413` shows the size line and Open with default app; URLs are revoked on close (AC 237)
Proof: run fe | ✓ C68 images pdf and binary files have their view

**C69** - The preview hides the first YAML block, resolves `./img/a.png` and `../b.md`, draws a Mermaid block, removes `script` and `onerror`, and has a contents list with 3 headings and none with 2; it shows unsaved text and keeps its scroll (AC 238, AC 241)
Proof: run fe | ✓ C69 markdown preview resolves local files and stays safe
Status: proven. Specs `preview-content.spec.ts`, `markdown-media.spec.ts` and `harness-file-editor.component.spec.ts` (`C69 the preview keeps its scroll between Preview and Edit`). Live walk: contents list, local image, safe HTML without its script, Mermaid block drawn by `genui-mermaid` through the installed `mermaid` extra (SVG seen in the preview); scroll across Preview and Edit is proven by the component spec.

**C70** - The frame has exactly the four tokens of AC 239 and no `allow-same-origin`; a relative style, script and image are put in; the 51st is named in the line (AC 239)
Proof: run fe | ✓ C70 html preview runs in a sandbox with its local files
Status: superseded. The page is served by `GET /files-preview/:ticket/<path>` (ticket bound to the workspace, 15 minutes; relative addresses above the folder resolve), not inlined by the client. Proof: `tests/unit/plugins/files/preview-service.test.ts`; live server: 200 with the sandbox header, its style served, a path outside the workspace refused. The frame itself was not seen on screen.

**C71** - Pages load on scroll and with Load all, stop at 50000 rows with the download; `.jsonl` rows open as a tree and an invalid one is marked (AC 240)
Proof: run fe | ✓ C71 large text and json lines load by page
Status: partly proven. Live: pages on scroll and Load all, stop at 50000 rows with Download; records open as a tree (`preview-content.spec.ts` marks the invalid ones). The proof title above has no test.

### X1 - Extras in the settings, languages (client lane)

**C14** - The Files settings show the form with the four fields; saving sends only the changed ones, and an invalid pattern shows its reason beside the field (AC 247)
Proof: run host | ✓ C14 the Files settings show the fields and save only what changed

**C72** - The section lists the five extras with size, host, licence and state and asks for nothing by itself; Install follows the job and Cancel stops it; Remove and the changed-file state work; with the plugin off the section says so (AC 242, AC 245, AC 256)
Proof: run fe | ✓ C72 extras are listed installed cancelled and removed
Status: proven. `harness-files-extras.component.spec.ts`; live walk: the settings list showed the six extras (Mermaid added by the owner request) with size, host, licence and state, nothing installed before a click, progress and Cancel during an install, damaged state with Install again, Remove back to absent; the plugin-off notice is proven by the spec's 404 case.

**C73** - With fake files of `languages`, bare imports resolve to the modules of the application and relative ones to files of the extra, each once; the map covers its 48 kinds; without the extra only JavaScript and TypeScript have a language; a broken module gives plain text (AC 246)
Proof: run fe | ✓ C73 languages load from the extra into the same editor
Status: proven. `editor-languages.spec.ts` covers the 48 kinds, the module resolution and the plain-text fallback; live walk: a Python file was highlighted in the editor after installing `languages` in the settings, with no reload.

### X2 - Document frames (client lane)

**C74** - The frame has `sandbox="allow-scripts"` alone; the page sends code and bytes once the frame is ready, and accepts messages of that frame only; a failure and 30000 ms without an answer show the reason and the download. Without the extra the view names it and links to the settings (AC 248, AC 249, AC 250)
Proof: run fe | ✓ C74 documents run in a frame without access to the page
Status: proven. `harness-file-frame.component.spec.ts` and `document-frame.spec.ts`; live walk: `.docx`, `.pptx`, `.xlsx` and rich `.pdf` rendered inside a `sandbox="allow-scripts"` frame (PDF text layer with selectable text, zoom 125%, fit, browser-viewer switch; CSV/TSV kept the sheet preview with Edit); with `word` removed, the view named the extra, linked `/settings/files` and offered Download.

### G1 - Git, chat, lines (client lane)

**C15** - With `compactFolders` on, `a/b/c` with one folder inside each is one row that opens `c`; off, three rows (AC 252)
Proof: run fe | ✓ C15 search shows empty hint truncated incomplete and failure states

**C75** - Rows show letter, colour class and text for each of the 7 states; the request repeats each 2500 ms while the tab is visible and stops when hidden (AC 251)
Proof: run fe | ✓ C75 rows show their git state while the tab is visible

**C76** - Changed lines have their mark and no mark with `gitGutter` off; "Add to conversation" adds a chip `Quote a.md L12-15` whose text is the fenced block at 500 characters and the heading at 501; a click on it opens the file and flashes the lines for 2400 ms; chips are read again after a reload and saved through the transport, never in `localStorage`; `openRequest` with a line shows it and marks the range for 2000 ms, after the question of C65 when there is unsaved text (AC 252, AC 253, AC 254, AC 258)
Proof: run fe | ✓ C76 a selection becomes a quote chip and lines are revealed

### U8 - Right panel entry and host contract (delivered)

**C35** - The registry holds one `files.panel` entry with order 20, icon `folder-open` and the `harness.workspace.rightPanel.files.*` keys, mounting `HarnessWorkspaceFilesTab`, and no `stub.files` entry (AC 32)
Proof: run host | ✓ C35 the right panel lists the files plugin instead of its stub

**C36** - The right panel forwards `workspaceId`, `workspacePath` and `defaultEditor` of the active workspace to an entry that names them in `hostInputs`, and leaves out names that are not listed (AC 33)
Proof: run host | ✓ [C36] the right panel forwards the workspace inputs

**C37** - With width 0 the component holds no stream and keeps its expanded folder, search text and file view. When the width is above 0 again it opens one stream and re-lists the root and the expanded folder without clearing the rows (AC 34)
Proof: run fe | ✓ C37 a hidden tab keeps its state and holds no stream

**C38** - Changing `workspaceId` from `w1` to `w2` aborts the running requests, closes the `w1` stream, clears the expanded set, the search and the file view and lists `w2`; a late `w1` answer draws nothing. `null` shows the pick-a-workspace line and sends no request. Destroying the component closes the stream and revokes its object URLs (AC 35, AC 36)
Proof: run fe | ✓ C38 a workspace switch restarts the tree and destroy releases everything

**C40** - With the plugin routes answering `404` and the core ones `200`, the tree and a read-only file work through the core routes; search, writing menus, uploads, the chat button and git state are absent, and nothing reconnects (AC 256)
Proof: run fe | ✓ C40 without the files plugin routes the tree and the view keep working

**C41** - Ctrl+P (Meta+P on macOS) with the right panel mounted calls `preventDefault`, opens one `files.panel` tab (the open one when present) and passes a new `focusRequest`; the root shell shows the right region, or its drawer at narrow widths. A key with Shift or Alt is ignored (AC 26)
Proof: run host | ✓ [C41] Mod+P uses a capture listener when a focused child stops propagation

**C43** - `addReference("src/a.ts")` of the token the application provides inserts `@src/a.ts ` at the composer caret through `insertAtCursor` and keeps the rest of the draft (AC 20)
Proof: run host | ✓ C43 add to chat inserts the mention at the composer caret

### W1 - Whole

**C33** - Every translation key used in the templates and code of `plugins/files/src/ui` and by the preview component has a non-empty value in `en.json` and `pt.json` (AC 31)
Proof: run fe | ✓ C33 every files tab string is translated in en and pt

**C44** - `plugins/files/src` has exactly the tree of `evidence/check_structure_amendment_1.py`; `ui/` imports only `ui/`, `shared/`, the core aliases, Angular, for-angular and the listed editor packages, names no host symbol, and no frame shares the origin
Proof: run structure | STRUCTURE OK
Status: the script was adjusted to the decisions taken after it was written: the tree, view and upload stay inside the tab component (no `harness-files-tree`, `harness-file-view`, `harness-file-pages` or `harness-files-upload` folders); `search-rules.ts` and `search-preferences.ts` stay (owner's decision on the search); git moved to `plugins/git` (no `backend/workspace-git.ts`); the new `harness-file-frame` and `harness-files-extras` components and the helper list (`editor-languages`, `document-frame`, `markdown-media`, `search-preferences`) are required; `@codemirror/theme-one-dark` is an allowed editor import.

**C42** - In the running application, booted without a plugin list: every step of the live walk of `IMPLEMENTER-PROMPT.md` holds, the session strip and the chat look as before (AC 201 to AC 257)
Proof: walk - screenshots of the tree, search, menus, editor, conflict, upload, each viewer, the extras and an installed extra, light and dark, right region at 320 px and 640 px and page at 390 px, saved in `evidence/` as `a1-<state>-<width>-<scheme>.png`
Status: walked on 2026-12-22 in a scratch copy of this change (own home, mock LLM, booted without a plugin list: files, genui, open-with and git active): tree, CRLF edit and Ctrl+S save (CRLF kept on disk), save conflict dialog (Cancel kept the text, Confirm overwrote with the fresh version; the dialog offers Cancel/Confirm only, no separate Reload control), upload and second-upload Replace question, rename, delete, tree keyboard and menu Escape, Open with list and pin persisted, tab drag split the panel, rich PDF viewer, CSV sheet preview with Edit, Python grammar, Mermaid drawn from the extra, all six extras installed (progress, Cancel, damaged -> Install again, Remove), `openInPlace` on opened the file inside the Files tab, settings fields and invalid-pattern reason.

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `/workspaces/:workspaceId/files/tree` statuses (5) | 200 C46 · 400 C46 · 401 C46 · 403 C46 · 404 C46 | - |
| `/workspaces/:workspaceId/files/search` statuses (5) | 200 C12 · 400 C12 · 401 C12 · 404 C12 · 503 C11 | - |
| `/workspaces/:workspaceId/files/changes` statuses (6) | 200 C20 · 400 C20 · 401 C20 · 403 C20 · 404 C20 · 429 C20 | - |
| `/workspaces/:workspaceId/files/download` statuses (6) | 200 C25 · 400 C25 · 401 C25 · 403 C25 · 404 C25 · 413 C25 | - |
| `GET /workspaces/:workspaceId/files/content` statuses (5) | 200 C52 · 400 C52 · 401 C52 · 403 C52 · 404 C52 | - |
| `PUT /workspaces/:workspaceId/files/content` statuses (9) | 200 C52 · 400 C52 · 401 C52 · 403 C52 · 404 C52 · 409 C52 · 413 C52 · 415 C52 · 422 C52 | - |
| `/workspaces/:workspaceId/files/content/page` statuses (5) | 200 C53 · 400 C53 · 401 C53 · 403 C53 · 404 C53 | - |
| `/workspaces/:workspaceId/files/create` statuses (6) | 201 C55 · 400 C55 · 401 C55 · 403 C55 · 404 C55 · 409 C55 | - |
| `/workspaces/:workspaceId/files/rename` statuses (6) | 201 C55 · 400 C55 · 401 C55 · 403 C55 · 404 C55 · 409 C55 | - |
| `/workspaces/:workspaceId/files/delete` statuses (5) | 201 C55 · 400 C55 · 401 C55 · 403 C55 · 404 C55 | - |
| `/workspaces/:workspaceId/files/upload` statuses (7) | 201 C57 · 400 C57 · 401 C57 · 403 C57 · 404 C57 · 409 C57 · 413 C57 | - |
| `/files/extras` routes (6) | list C59 · events C59 · install C59 · cancel C59 · remove C59 · file C59 | - |
| extras statuses (6) | 200 C59 · 202 C59 · 401 C59 · 403 C59 · 404 C59 · 409 C59 | - |
| `POST /files/open` with a workspace, statuses (6) | 201 C23 · 400 C23 · 401 C23 · 403 C23 · 404 C23 · 502 C23 | - |
| `POST /open-with/launch-path` statuses (6) | 201 C23 · 400 C23 · 401 C23 · 403 C23 · 404 C23 · 502 C23 | - |
| doors of the amendment (11) | 11 C78 C79 · 1 C9 C12 C46 · 2 C48 C52 C53 · 3 C54 C55 · 4 C56 C57 · 5 C52 · 6 C13 · 7 C58 C59 · 8 C39 C61 C76 · 9 C65 · 10 C47 | - |
| doors of the plan still in force (4) | 2 C18 C20 · 3 C25 · 4 C23 C24 · 6 C36 C39 C43 | - |
| encodings (10) | C48, table-driven over all 10 | - |
| line endings (3) | lf C48 · crlf C48 · mixed C48 C63 | - |
| operations through the proved folder (6) | read C51 · save C51 · create C51 · rename C51 · delete C51 · upload C51 | - |
| what asks before text is lost (6) | other file C65 · close C65 · refresh C65 · delete C65 · typed path C65 · conflict C64 | - |
| extras (5) | languages C72 C73 · pdf C72 C74 · word C72 C74 · powerpoint C72 C74 · sheets C72 C74 | - |
| failures of an install (5) | integrity C58 · redirect C58 · size C58 · time C58 · cancel C58 | - |
| languages of the extra (48 kinds) | C73, table-driven over all 48 | - |
| git states (7) | untracked C75 · added C75 · modified C75 · renamed C75 · copied C75 · deleted C75 · conflict C75 | - |
| menus (3) | file C21 · folder C21 · root C21 | - |
| upload targets (3) | root C67 · folder row C67 · file row C67 | - |
| host inputs (5) | `workspaceId` C36 C38 · `workspacePath` C22 C36 · `defaultEditor` C36 · `focusRequest` C28 C41 · `openRequest` C76 | - |
| visibility transitions (4) | hide C37 · show C37 · workspace switch C38 · destroy C38 | - |
| disabled plugins (2) | open-with C26 · files C40 C72 | - |

## Swept

- validation: C10, C12, C13, C52, C55, C57
- failure modes: C5, C22, C49, C56, C58, C63, C74
- idempotency: C50 (a repeated save with an old version is refused), C56 (a repeated upload asks), C59 (a second install of the same extra follows the first)
- authorization: C12, C20, C23, C25, C46, C52, C55, C57, C59
- concurrency: C8, C18, C20, C38, C50, C51, C59
- data lifecycle: C13 (rows without the fields), C65 (drafts dropped), C58 (nothing left of a failed install), C68 (object URLs revoked)
- dependency failure: C26 (open-with absent), C40 (plugin disabled), C58 (host unreachable), C73 (broken module)
- state transitions: C1, C30, C63, C64, C65, C72
- observability: existing - every service logs through `logCtx`; saves, mutations and installs log path or id and size, never content

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** `amendment-1.md` is approved (2026-12-22). K1 is committed before a lane starts
- **Abandoned:** nothing of the search (owner's decision of 2026-12-22)
- **Walked:** C42 for the first delivery, HEAD `80016db6`, screenshots `evidence/after-*`. The amendment needs its own walk
- **Next:** K1, then lanes backend (B1 to B6) and client (R1 to X2, G1), then W1
