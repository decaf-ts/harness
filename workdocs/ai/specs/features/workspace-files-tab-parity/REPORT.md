# Workspace files tab parity report

**Base commit:** f4c88f02b0b62105ead948465cf4f8640c1db608

## Playbook

`feature`, spec route. The plan existed; this run rebased it, applied the owner's answers of 2026-12-21 and
split what the owner has not seen yet into `amendment-1.md`.

**Visual limit:** the owner supplied no dsh screenshots. Appearance is checked against the CSS values the
criteria cite, not against a picture of dsh. The final report must repeat this.

## What changed in the approved plan

| Was | Is | Why |
| --- | --- | --- |
| S7: Files as a tab of the topbar session strip, content in the main area (AC 32 to 39) | S7: Files entry of the right panel, replacing `stub.files` (AC 32 to 39 rewritten) | owner, "a de arquivos hoje so fica la, mas eh um plugin pode ficar onde for chamado" |
| Component edited in `src/ui/harness/workspaces/` | Moved to `plugins/files/src/ui/`; class and selector kept | owner, "ja temos plugin pra isso dos arquivos, eh fazer por cima do nosso" |
| Search, change stream and download in `src/core` and `src/server` | In the backend of `plugins/files`, same URLs | same |
| Door 2: one recursive `fs.watch` per workspace, `{ reset: true }` past 256 directories | Watches of the expanded directories only, at most 64 per stream, no reset frame | measured, `evidence/recursive-watch-probe.md` |
| Door 4: `POST /open-with/reveal` | `POST /files/open` with `workspaceId`; `launch-path` stays | `FileOpenService` already reveals files |
| Door 6: tab kinds in `WorkspaceTab` | Transport token, chat token and inputs of the component | host-agnostic rule |
| Download limit `maxReadBytes` (1 MiB) | `files.download.maxBytes`, 32 MiB | dsh `maxFileBytes` |
| AC 26, 28, 29 named the topbar and the main area | Right panel, component and its measured width; opening a file hides a tree that covers the row | placement; the right region is 320 px wide by default |
| - | AC 38: behaviour while the files plugin is disabled | it is not enabled by default |
| C28, C35 to C41, C43 for the strip | Rewritten for the right panel; C44 and C45 added | placement and the plugin rule |

Drifted references fixed: the right-panel registry is `src/ui/harness/right-panel/harness-right-panel/right-panel.registry.ts`;
the open-with spec is archived; the chat spec exists; test filters are relative to `src/frontend`; `tsc` needs `--rootDir .`.

## Gap table

Sources: **U** upstream `packages/client/*` and `packages/api/workspace-files`; **O** the owner's build
`dsh/src/web-sidebar/extended`. Ours is at the base commit. Slices `K`, `A`, `U1`-`U8` are approved (`plan.md`);
slices `E` and `H` wait for the owner (`amendment-1.md`).

| dsh behaviour | Source | Ours today | Missing | Slice |
| --- | --- | --- | --- | --- |
| Tree expands in place, folders first, natural order | U `FileTree.tsx` | one directory with a back-stack, `harness-workspace-files-tab.component.ts:299` | all | U2 |
| Folder and file-type icons | U, O `file-icons.tsx` | glyphs, `harness-workspace-files-tab.component.html:54` | all | U2 |
| Hidden entries off, eye control | U | always listed | all | U2 |
| Loading, empty, hidden-only, truncated, failed line per level | U | one state for the list | per level, truncated | U2 |
| Links shown and never followed by the tree | U lists a linked directory like its target | listed as `symlink`, `FileSystemService.ts:519` | AC 7 keeps them closed | U2 (difference kept) |
| Header path, reload, search toggle, open-in-app | U `FileNavigator.tsx` | `reload()` without a control, `harness-workspace-files-tab.component.ts:152`; opener in the topbar | header | U3 |
| Live refresh of open directories | U, O `services/fs-watch.ts` | none | all | A2, U3 |
| Workspace search: names and paths, exclusions, hidden, `.gitignore`, count, highlight | U `search.ts`, `search-rules.ts` | index for the `@` picker, `plugins/files/src/backend/files.ts:172`, `FileSearchService.ts:117` | query, filters, budgets, screen | K0, A1, U4 |
| File menu: open, reveal, open in application, copy path, add to chat, download, save as | U `ui-open-in-app`, `ui-file-actions`, `ui-reference` | reveal, `plugins/files/src/backend/open.ts:99`; launch of a folder, `plugins/open-with/src/backend/launch-spec.ts:40`; mention syntax, `mention.ts:20` | menu, per-workspace reveal, launch of a file, download | A3, A4, U5 |
| Folder menu: reveal, copy path | U | none | all | U5 |
| Arrow keys, Mod+P, Escape order | U | none | all | U7, U8 |
| Current file marked and revealed | U | none | all | U7 |
| File view beside the tree, three layouts, resizable, hideable | U `store.ts`, O `EditorHost.tsx` | inline preview below the list, `harness-workspace-files-tab.component.ts:193` | all | U6 |
| Works in the right panel, keeps state while hidden | U | `stub.files`, `panel-stubs.registration.ts:11` | all | U1, U8 |
| Text, Markdown, raster image preview | U, O | `harness-file-preview.component.ts:169` | reused as it is | U6 |
| Edit and save text, unsaved mark, draft backup, encoding and line endings | O `TextEditor.tsx`, `editor-draft-backup.ts`, `text-encoding.ts`; U is read-only | none | all | E1 |
| Rename and delete | O `fs-operations.ts` | none | all | E2 |
| Upload files and folders, drop on the tree | O `upload.ts`, `UploadOverlay.tsx` | none | all | E3 |
| Code view: line numbers, highlighting, language, copy, wrap, find | U `code`, `source`; O `cm-search.ts` | plain `<pre>`, `harness-file-preview.component.html:155` | all | E4 |
| Choice of viewer; SVG as image | U `document/registry.ts`, `image` | one viewer per type; SVG as text | all | E4 |
| Markdown front matter, relative images, workspace links, Mermaid, contents list | U `markdown`, O `md-toc.tsx`, `mermaid-lazy.tsx` | headings, lists, tables, code | all five | E4 |
| Paged view of large text and JSONL records | U text pages, O `LargeFileView.tsx`, `jsonl.ts` | first 2000 lines | paging | E4 |
| Image zoom and pan | U `zoom`, `image/pan.ts` | fixed size | all | E4 |
| HTML preview in a sandbox | U `html`, O `html-preview.ts` | HTML as text | all | E4 |
| Binary file notice with a download | U, O `binary-download.tsx` | read error | all | E4 (AC 108) |
| Automatic reload of the open file, scroll kept | U | none | all | E1, E4 |
| Git state colours in the tree | O `FileTree.tsx:178` | none | all | E5 |
| Sort menu, joined single-folder chains | O `file-tree-sort.ts`, `file-tree-compact.ts` | none | all | E5 |
| Copy relative path, `@file` control on the row, folder mention | O `FileTree.tsx` | none | all | E5 |
| Selection to chat, file at a line | O `selection-popup.ts`, U navigation | none | all | E6 |
| Drag an image to the composer | U `ui-file-drag` | the composer takes files dropped from outside | the drag source | E6 |
| Git marks and blame in the editor | O `editor-git-gutter.ts` | none | all | E7 |
| PDF viewer | U `pdf`, O `PdfView.tsx` | none | all | H1 |
| Spreadsheet viewer | U `excel` | none | all | H2 |
| Word and PowerPoint as PDF, missing fonts notice | U `office` | converter for the agent, `plugins/office` | viewer | H3 |
| Highlighting of about 40 languages | O `lang.ts` | JavaScript and TypeScript grammars installed | the rest | H4 |

Kept although dsh does not have it: the `@` picker index with ignore rules per workspace, `POST /files/open` with a dry
run, the Default editor setting, and AVIF images, which upstream does not list.

### Left out, with the reason (for the owner)

| Behaviour | Reason |
| --- | --- |
| Open in float, open to the side, open in a new tab | They need panes and floating tabs, which our right panel does not have |
| Save dialog and "Show in folder" after a download | Desktop shell only |
| Pinned applications, SSH targets, tree exclusion patterns, switch that turns the workspace fence off, unsafe HTML mode | Settings of the owner's shell; the last two weaken protection |
| External viewer plugins, compaction summary tab | A plugin market and a chat event, not file behaviours |
| "Batch actions" of the files tab | The README of the owner's build names it, but no code for it was found |

### Does dsh edit files?

Upstream does not: `ui-sidebar-documentpreview/README.md`, "Preview, not editing"; `source/editor.ts:75` sets
`EditorState.readOnly.of(true)` and `EditorView.editable.of(false)`. The owner's build does: `client/TextEditor.tsx` (editable
CodeMirror, `Mod-s`), `client/EditorHost.tsx`, and `fs.write`, `fs.rename`, `fs.remove` in `host.ts:597-633`. Editing therefore
follows the owner's build, in `amendment-1.md`.

## Decision

- **Data shape:** the component holds one record per listed directory (`entries`, `truncated`, `status`, `error`) keyed by relative
  path, plus the expanded set. Rows, state lines and the watched directories are computed from the two. The
  wire types and `IWorkspaceFilesTransport` live in `plugins/files/src/shared/workspace-files.ts` and both groups build on them.
- `DECISION FLAGGED FOR REVIEW: owner plugin plugins/files vs plugins/workspaces` - settled by the owner. `plugins/workspaces` declared a
  `workspaces.files` contribution for this component; nothing renders it, so it is removed.
- `DECISION FLAGGED FOR REVIEW: HarnessFilePreviewComponent and src/ui/files stay in core and are used through @harness/ui and @harness/files vs moving them into the plugin, as the instruction said` -
  `HarnessWorkspacesPage` and the chat `@` picker use them, and core may not import a plugin. Moving them would break that rule or leave a second copy.
- `DECISION FLAGGED FOR REVIEW: the moved component keeps its class name and selector vs DcfHarnessWorkspaceFilesTabComponent` - existing names are
  not renamed (`TICKET-21-12-2026-21`), as with `TerminalComponent`. New classes in `ui/` take the `DcfHarness` prefix.
- `DECISION FLAGGED FOR REVIEW: watch the expanded directories, at most 64, vs one recursive watch per workspace (approved door 2)` - the recursive watch
  blocked the process for 2.9 s and took 233535 inotify watches on this repository. dsh watches open directories only.
- `DECISION FLAGGED FOR REVIEW: the routes keep the approved /workspaces/:id/files/* URLs in a plugin controller vs moving them under /files/*` - the gate of
  a disabled plugin matches the declared routes only (`PluginHttpRegistry.matchesGate`), so the core routes on the same prefix are not affected.
- `DECISION FLAGGED FOR REVIEW: reveal through POST /files/open vs a second builder in open-with (approved door 4)` - `FileOpenService` already does it. With a
  `workspaceId` it gains the loopback rule, an exact body and a relative path in the reply; without one it does not change.
- `DECISION FLAGGED FOR REVIEW: Add to chat through an optional token vs an output` - `ngComponentOutlet` binds no outputs. The harness host needs a small receiver in the
  chat component, because the composer cannot be reached from outside today. The chat slot and the tab state are not touched.
- `DECISION FLAGGED FOR REVIEW: the component finds out whether it is visible from its own measured width vs an input from the host` - every host hides
  a tab with `hidden`, so no host has to say it.
- `DECISION FLAGGED FOR REVIEW: the tab follows the active workspace vs keeping the workspace it was opened with` - the host passes the active one, and dsh replaces the tree
  when the root changes.
- `DECISION FLAGGED FOR REVIEW: upstream wins over the owner's build where they differ (search, menus, tree width) vs the opposite` - the approved criteria came from upstream.
- `DECISION FLAGGED FOR REVIEW: the files plugin is left out of DEFAULT_ENABLED_PLUGINS vs enabling it` - question for the owner, below.

### Recommended option applied, not individually confirmed

Per-file open-with route (door 4); Node walk plus `git ls-files` instead of ripgrep; Ctrl+P replaces the print dialog of the browser
on the workspace page; the menu is built on `ngx-decaf-dropdown` and the library gap needs a ticket; doors 1 to 6 proposed as decisions
below; "Open in float" left out; no new Angular component; open tabs of the right panel are not kept across reloads, as today.

## Questions for the owner

1. Approve `amendment-1.md`: editing, rename, delete and upload first.
2. Accept or refuse each new dependency in its table.
3. Enable `@decaf-ts/harness-files` by default? Recommended: yes. Without it a default boot shows the tree and the file view, but no search,
   live refresh, download or reveal. It also turns on the `@path` rewrite of messages.

## Throughput

- **Blocking first steps:** K0 (shared contracts), then U1 for the client group.
- **Independent workstreams:** backend (A1 to A4) and client (U1 to U8) touch disjoint files after K0 and can run at the same time. The client works against a
  fake transport until the walk (C42).
- **Shared mutable state:** the files under `## Shared files`. Inside the client group the component files are shared, so its slices run in sequence.
- **Smallest safe decomposition:** two implementers after K0, or one in the order K0, A1 to A4, U1 to U8.

## Slices

| Group | Slice | Content | Checks | Needs |
| --- | --- | --- | --- | --- |
| backend | K0 | wire types, transport interface, exclusion rules | C13 | - |
| backend | A1 | search: `indexWorkspace` options, `FileSearchService`, route | C9, C10, C11, C12 | K0 |
| backend | A2 | `FileWatchService`, change stream | C18, C20 | K0 |
| backend | A3 | download route and its limit | C25 | K0 |
| backend | A4 | `POST /files/open` per workspace, `POST /open-with/launch-path` | C23, C24, C34 | K0 |
| client | U1 | move, wiring, transport token and default client, structure | C39, C44, C45 | K0 |
| client | U2 | tree | C1, C2, C3, C4, C5, C6, C7 | U1 |
| client | U3 | header, reload, live refresh | C16, C17, C19 | U2 |
| client | U4 | search screen and preferences | C8, C14, C15 | U3 |
| client | U5 | menus | C21, C22, C26 | U4 |
| client | U6 | file view | C30, C31, C32, C33 | U5 |
| client | U7 | keyboard, current file, focus request | C27, C28, C29 | U6 |
| client | U8 | right panel entry, host inputs, Mod+P, chat receiver, hidden and switch behaviour, docs, walk | C35, C36, C37, C38, C40, C41, C42, C43 | U7; the walk also needs A1 to A4 |

What a client slice does without the backend slices:

| Slice | Without the backend |
| --- | --- |
| U1 | Works. The user sees nothing new. |
| U2 | Works: `files/list` exists. |
| U3 | Header, reload and opener work. No live refresh; the user presses reload. |
| U4 | Does not work: the search control is hidden (AC 38). |
| U5 | Partly: Open and Copy path work. Open in an application and Show in folder need A4; Download and Save as... need A3. |
| U6 | Works: `files/read` and `files/raw` exist. |
| U7 | Arrow keys and the current file work. |
| U8 | Works; Mod+P opens the tab, and has no search field to focus until A1. |

The owner confirmed that the backend part is ours, so all slices are delivered.

## Shared files

| File | Slices | Also changed by |
| --- | --- | --- |
| `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.{ts,spec.ts}` | U8 (one receiver) | commands-parity S4 and S5; live message ids (running). Start U8 after both |
| `src/frontend/src/app/app.config.ts` | U8 (chat token) | commands-parity S5, skills-parity |
| `src/frontend/src/assets/i18n/en.json`, `pt.json` | U2 to U8 | the other three specs, browser |
| `src/frontend/tsconfig.spec.json`, `src/frontend/angular.json` | U1, U8 | the other three specs, frontend test globs (running) |
| `src/frontend/tsconfig.json`, `src/frontend/src/app/plugins/tsconfig.browser-app.json`, `src/frontend/src/tailwind.css` | U1 | hooks-parity P4 and P6 |
| `package-lock.json` | U1 (`plugins/files` peers) | hooks-parity, commands-parity S3 |
| `src/ui/harness/public-api.ts`, `src/ui/harness/README.md` | U1, U8 | modal (running, README) |
| `AGENTS.md`, `PARITY.md` | U8 | every spec and task |
| `src/frontend/src/app/components/shell/root-shell.component.ts` | U8 | none found |
| `src/ui/harness/right-panel/**` | U8 | none found |
| `plugins/files/**`, `plugins/open-with/**` | all | none found; `plugins/files` mentions are read by commands-parity and skills-parity, not changed |

No overlap with `workspace.service.ts`, the topbar, `global.scss`, `plugins/browser/**` or `plugins/terminal/**`.

## State entries

Proposed for `workdocs/ai/specs/STATE.md`; the orchestrator numbers them. `plan.md` `## Differences from the source` says "None" because the
validator accepts rows only with an `AD-NNN` of that file, which this run could not edit.

- `GET /workspaces/:workspaceId/files/search` is served by `@decaf-ts/harness-files` with the shape and budgets of door 1; `.gitignore` through `git ls-files`.
- `GET /workspaces/:workspaceId/files/changes?dir=` streams `ready` and `change { dirs }` for at most 64 named directories and 8 streams per workspace; no recursive watch.
- `GET /workspaces/:workspaceId/files/download` serves attachments up to `files.download.maxBytes` (32 MiB).
- `POST /files/open` accepts `workspaceId` (exact body, loopback, relative reply); `POST /open-with/launch-path` takes `{ workspaceId, appId, path }`.
- `localStorage` key `dcf-harness-workspace-files-search.v1` holds the search preferences per workspace root.
- `@decaf-ts/harness-files/ui` is host-agnostic: inputs, `WORKSPACE_FILES_TRANSPORT` and the optional `WORKSPACE_FILES_CHAT`.

## Findings outside the task

- `readSseStream` (`src/ui/harness/api/sse.ts`) sends no bearer token, so `HarnessUiApi.streamWorkflowRun` should fail on a server with a token. Read in the code, not reproduced.
- `harness.workspaces.fileLoading` and `harness.workspaces.preview.image`, used by the file preview, are missing from both catalogues. U6 adds them.
- `src/ui/harness/workspaces/harness-workspace-files-tab/*.spec.ts` and `src/ui/harness/api/*.spec.ts` are not in the frontend test program; the runner refuses them today.
- The library has no context menu component (ticket for `@decaf-ts/for-angular`, not filed by this run).

## Baseline gates

Measured on 2026-12-21 between `fff4f44` and the base commit, with neighbours committing in the same checkout.

| Gate | Result | Time |
| --- | --- | --- |
| jest: `tests/unit/plugins/{files,open-with}`, `tests/unit/structure`, `b1-standards`, and the integration suites `files-open`, `files-plugin-{boot,v2,inactive}`, `open-with-plugin`, `workspace-files-raw` | 27 suites, 133 tests passed | 39 s |
| `npm run test:frontend` on `workspace.service.spec.ts` | 3 passed | 19 s |
| `npm run test:frontend` on `harness-workspace-topbar-host/*.spec.ts` | 1 passed | 22 s |
| `npm run test:frontend` on `harness-workspace-chat/*.spec.ts` | 1 passed, 1 failed: a reproduction test of the live message ids task, run before its fix | 20 s |
| `npm run test:frontend` on `root-shell.component.spec.ts` and the terminal panel spec | 18 passed | 25 s |
| `npm run test:frontend` on `harness-workspace-files-tab/*.spec.ts` | build error: the file is not in the test program | 19 s |
| the five `tsc` commands of `Build:` | exit 0 | 2 to 6 s each |
| eslint on the folders of `Build:` | exit 0 | 2 s |

The full suite was not measured. `eslint src/frontend/src/app/plugins` exits 2 because the folder is ignored: do not add it to a gate.

## Complexity

- Score: 8
- Justification: 45 checks in 13 slices and 6 one-way doors across two plugins and the client, with path confinement, a process-wide watcher and a large component; analogs exist for the plugin layout, the opener and the panel entry.

## Regression test

required: C34, with the existing `files-open.test.ts`, `files-plugin-v2.test.ts`, `open-with-plugin.test.ts` and `workspace-files-raw.test.ts`, guards the core file routes, the `@` picker index and the two open routes that other consumers use; C45 guards the standards suites that read the old folder.

## Tokens

- planner: not available
- implementer (backend lane): not available

## Implementation: backend lane (K0, A1, A2, A3, A4)

Lane implemented by the backend implementer on branch `spec/terminal-plugin-owned-ui`, in place. Client slices U1 to U8 are the client lane's.

### Built

- **K0 (shared contracts):** `plugins/files/src/shared/search-rules.ts` (dsh exclusion rules: `normalizeRulePath`, 19 defaults, rule edits, preference read/change helpers) and `plugins/files/src/shared/workspace-files.ts` (wire types of the search, change, download and open routes, `IWorkspaceFilesTransport`, door constants). Exported from `shared/index.ts`.
- **A1 (search):** `indexWorkspace` extended with `exclude` (name or workspace-relative path), `includeHidden`, `followSymlinks`, `filter`, `unreadable`; defaults preserve the `@` picker result. New `backend/workspace-search.ts` (parameter validation, `git ls-files -co --exclude-standard -z` filter spawned without a shell and killed by the deadline, budgets 512 / 100000 / 30000 ms, depth-then-path sort, timeout 503). `FileSearchService.workspaceSearch` resolves the workspace through `harness-workspace-registry` `requireRoot` and ignores the picker settings. `FilesWorkspaceController` (`@Controller("workspaces")`) registered in `filesBundle.register` behind `files.surface.enabled`.
- **A2 (change stream):** `FileWatchService` (`@service("harness-files-watch")`): one non-recursive `fs.watch(..., { persistent: false })` per canonical directory shared by subscribers, reference-counted and closed on the last one; a directory that disappears drops its watch without ending the stream; 200 ms coalescing per stream, sorted `{ dirs }`; cap 64 dirs and 8 streams per workspace (429); realpath escape 403. `GET /workspaces/:workspaceId/files/changes` SSE sends `ready` then `change { dirs }`; `filesBundle` closes all streams on disable.
- **A3 (download):** `FileOpenService.download` reuses `resolveOpenTarget`, opens the file, stats the handle and refuses over `files.download.maxBytes` (413, default 32 MiB from `FilesEnvironment.files.download.maxBytes`). `GET /workspaces/:workspaceId/files/download` streams the handle with the five door-3 headers (`application/octet-stream`, `attachment` disposition, `nosniff`, CSP `default-src 'none'; sandbox`, `no-store`).
- **A4 (per-file open):** `POST /files/open` with `workspaceId` (exact body, loopback rule first, strict path validation before resolution, realpath confinement, workspace-relative reply); without it the old contract is unchanged. `POST /open-with/launch-path` (`{ workspaceId, appId, path }` only) with the same loopback/confine rules, 404 for missing entry or workspace, 502 for launcher failure; `buildLaunchSpec` gained `targetPath` to put the file's absolute path in `%f`/`%F`/`%u`/`%U` while the cwd stays the workspace root.

### Commits

| Slice | Commit | Subject |
| --- | --- | --- |
| docs | `7fb6a20` | `DECAF-895 docs(files): record workspace-files-tab-parity spec` |
| K0 | `a306196` | `DECAF-895 feat(files): K0 shared contracts` |
| A1 | `595d5f1` | `DECAF-895 feat(files): A1 workspace search` |
| A2 | `edc625e` | `DECAF-895 feat(files): A2 workspace change stream` |
| A3 | `a8f0e7c` | `DECAF-895 feat(files): A3 workspace file download` |
| A4 | `77baa84` | `DECAF-895 feat(files): A4 per-file open routes` |

### Proofs (verbatim)

Build before integration: `npm --prefix plugins/files run build` and `npm --prefix plugins/open-with run build`.

`Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/files tests/unit/plugins/open-with --runInBand --verbose`

```
    ✓ C18 watcher reports named directories only coalesces and closes on last unsubscribe (1996 ms)
    ✓ C13 exclusion rules normalize refuse and restore like dsh (4 ms)
    ✓ C9 search matches names and paths and never enters excluded or hidden directories (11 ms)
    ✓ C10 gitignore applies only inside a git repository (40 ms)
    ✓ C11 search enforces result entry and time budgets and never follows symlinks (100 ms)
    ✓ C24 reveal and launch-path argv per platform without a shell (5 ms)
Test Suites: 18 passed, 18 total
Tests:       81 passed, 81 total
```

`Run integration` (the nine suites of checks.md):

```
PASS tests/integration/server/files-open.test.ts
PASS tests/integration/server/files-plugin-inactive.test.ts
PASS tests/integration/server/files-plugin-v2.test.ts
PASS tests/integration/server/files-workspace-changes.test.ts (6.775 s)
    ✓ C20 changes stream sends ready and change frames and answers 400 401 403 404 429 (662 ms)
PASS tests/integration/server/files-workspace-download.test.ts
    ✓ C25 download serves attachments with safe headers and refuses bad paths (19 ms)
PASS tests/integration/server/files-workspace-open.test.ts
    ✓ C23 per-file open routes confine the path and refuse non-loopback peers (65 ms)
    ✓ C34 existing file routes and open-with launch keep their contracts (28 ms)
PASS tests/integration/server/files-workspace-search.test.ts
    ✓ C12 search route validates input and answers 200 400 401 404 (49 ms)
PASS tests/integration/server/open-with-plugin.test.ts
PASS tests/integration/server/workspace-files-raw.test.ts
Test Suites: 9 passed, 9 total
Tests:       20 passed, 20 total
```

Typecheck: `npx tsc -p plugins/files/tsconfig.json --noEmit`, `npx tsc -p plugins/open-with/tsconfig.json --noEmit`, `npx tsc -p tsconfig.json --noEmit` exit 0 at the end of the lane.

`npx eslint plugins/files/src/backend plugins/files/src/shared plugins/open-with/src` exit 0. The full `Build:` eslint command currently fails only in the client lane's in-progress files under `plugins/files/src/ui` (neighbour's work, not part of these commits).

### Deviations and flagged decisions

- `DECISION FLAGGED FOR REVIEW: added resolveRegisteredWorkspaceRoot to plugins/files/src/backend/workspace-root.ts (outside Files to change) vs duplicating requireRoot in search, watch, download and open` - one canonical helper for the four services; the registry error (404) propagates unchanged.
- `DECISION FLAGGED FOR REVIEW: workspace search matches directory entries from the walk (empty directories included) and always skips VCS metadata names (.git, .svn, .hg, .bzr, .jj, .sl); symlinks are neither listed nor followed vs only files plus inferred ancestor directories as dsh's ripgrep does` - the criteria speak of entry names and the walked tree; VCS names match dsh; links stay closed per C11.
- `DECISION FLAGGED FOR REVIEW: FileWatchService.configure({ watch }) seam for C18 handle/sharing proof vs spying on node:fs` - matches the existing injectable-seam pattern (`indexWorkspace` opener, `OpenWithService.configure`).
- `DECISION FLAGGED FOR REVIEW: POST /files/open with workspaceId runs the loopback rule before body validation (as open-with launch does) vs after validation` - C23 asks for 403 before any lookup; non-loopback malformed bodies answer 403.
- `DECISION FLAGGED FOR REVIEW: launch-path accepts a file or directory target (rejects other types) vs files only` - none of the criteria rejects a directory; the entry must resolve inside the workspace.
- `DECISION FLAGGED FOR REVIEW: git ls-files failures other than "not a repository" (exit 128) and no git binary behave as no filter with a warning vs failing the search` - door 1 only prescribes "no git or no repository: no filter"; the deadline still ends in 503.
- `DECISION FLAGGED FOR REVIEW: download keeps resolveOpenTarget's lexical escape 403 and does not apply the strict `..` → 400 validator` - C25 expects 403 for escapes; door 4's 400 rules apply to the two open routes.
- `DECISION FLAGGED FOR REVIEW: C12/C20 invalid input raises FilesValidationError (400, message carries `[FilesValidationError][400]`) vs a HarnessError named ValidationError` - plugin errors must be subclasses from the plugin's `shared/errors.ts`; the timeout error is named `WorkspaceSearchTimeout` with code 503 as C11 states.

### Difficulties

- `tests/integration/server/files-workspace-changes.test.ts` needed a short settle after closing the eight concurrent streams so the server observed the disconnects before Jest checked open handles; without it Jest reported an open handle (FSWatcher) after the suite passed.
- The client lane edits files under `plugins/files/src/ui` and `plugins/files/src/shared/workspace-files.ts` in the same checkout; none of those edits were staged or committed by this lane.

### Documented symbols (comments written or updated)

- `shared/search-rules.ts`: all new exports (`ExclusionRule`, `RuleInvalidReason`, `RulePathResult`, `WorkspaceSearchPreferences`, `DEFAULT_EXCLUDED_PATHS`, `normalizeRulePath`, `defaultRules`, `defaultSearchPreferences`, `addRule`, `removeRule`, `setRuleEnabled`, `enabledPaths`, `isDefaultRules`, `readSearchPreferences`, `changedSearchPreferences`, `isHiddenEntry`).
- `shared/workspace-files.ts`: all new exports (wire interfaces, `WorkspaceFilesRequestError`, `IWorkspaceFilesTransport`, `WORKSPACE_FILES_*` constants).
- `shared/errors.ts`: `FilesForbiddenError`, `FilesTooLargeError`, `FilesStreamLimitError`, `WorkspaceSearchTimeoutError`.
- `shared/config.ts`: `FilesEnvironmentShape.download`, `FilesEnvironment` summary.
- `shared/contracts.ts`: `WorkspaceFileOpenRequest`.
- `backend/files.ts`: `IndexOptions` fields and `indexWorkspace` summary.
- `backend/workspace-search.ts`: `WorkspaceSearchQuery`, `WorkspaceSearchParams`, `WorkspaceSearchLimits`, `WorkspaceSearchOptions`, `parseWorkspaceSearchParams`, `searchWorkspace`, `matchesWorkspaceSearchQuery`.
- `backend/workspace-root.ts`: `resolveRegisteredWorkspaceRoot`.
- `backend/services/FileSearchService.ts`: `workspaceSearch`; `backend/services/FileOpenService.ts`: `FileDownload`, `validateWorkspaceOpenBody`, `open`, `download`.
- `backend/services/FileWatchService.ts`: `FileWatchStream`, `FileWatchFn`, `FileWatchServiceOptions`, `normalizeWatchDirs`, `FileWatchService` (`configure`, `reset`, `openChanges`, `closeAll`).
- `backend/open.ts`: `validateWorkspaceRelativePath`, `decideLocalOnlyAccess`.
- `backend/http/FilesController.ts`: `open`; `backend/http/FilesWorkspaceController.ts`: class, `search`, `download`, `changes`.
- `plugins/open-with`: `OpenWithLaunchPathRequest`, `BuildLaunchSpecOptions.targetPath`, `buildLaunchSpec`, `validateLaunchPathBody`, `OpenWithService.launchPath`, `OpenWithController.launchPath`, README and AGENTS docs.

