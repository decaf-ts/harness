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
- implementer (client lane): not available
- implementer (U8): not available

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


## Implementation: client lane (U1-U7)

**Commits:** `b9358be` (pure `git mv` of the component into `plugins/files/src/ui/components/harness-workspace-files-tab/`) and `de0cdb8d` (`DECAF-895 feat(files): U1-U7 workspace files tab client parity`).

**What was built:** the client lane U1-U7 of the approved plan on top of K0: the moved `HarnessWorkspaceFilesTab` with the transport seam (`WORKSPACE_FILES_TRANSPORT`, root default `DcfHarnessWorkspaceFilesService`, `provideWorkspaceFilesTransport`, optional `WORKSPACE_FILES_CHAT`); the pure helpers `helpers/files-tree.ts`, `helpers/navigator-layout.ts`, `helpers/search-preferences.ts`; the `@decaf-ts/harness-files/ui` entry and `./ui` wiring; the `files.panel` registration and stub removal; the catalogue keys and component README; and the component spec covering C1-C8, C14-C17, C19, C21-C22, C26-C33, C39 with the client C44/C45 gates.

**Data shape:** one record per listed directory (`status`, `entries`, `truncated`, `error`) keyed by relative path, the expanded `ReadonlySet<string>`, the search preferences signal and the file-view state; rows, state lines and watched directories are computed from them. The wire types and transport contract stay in `plugins/files/src/shared/workspace-files.ts`.

**Changed files:** `package-lock.json`; `plugins/files/package.json`, `tsconfig.json`, `src/shared/workspace-files.ts`; `plugins/files/src/ui/index.ts`, `components/harness-workspace-files-tab/*`, `helpers/*`, `transport/*`; `plugins/workspaces/src/index.ts`; `src/frontend/src/app/pages/workspace/WorkspacePageModel.ts`, `src/frontend/src/app/plugins/files-panel.registration.ts`, `files-panel.registration.spec.ts`, `panel-stubs.registration.ts`, `tsconfig.browser-app.json`; `src/frontend/tsconfig.json`, `tsconfig.spec.json`, `src/frontend/src/tailwind.css`, `src/frontend/src/assets/i18n/en.json` and `pt.json` (only the `harness.workspaces.*` files keys); `src/ui/harness/public-api.ts`, `src/ui/harness/api/sse.ts`, `src/ui/harness/README.md`; `tests/e2e/phase2-plugin-matrix.e2e.ts`; `tests/unit/frontend/harness-ui/b1-standards.test.ts`.

**Deviations / flagged decisions:**
- `DECISION FLAGGED FOR REVIEW: optional apps() discovery on IWorkspaceFilesTransport vs a direct open-with fetch` - AC 19/20/24 need the discovered default editor/file manager and AC 33 restricts the component to the transport; K0 had no apps method, so an additive optional `apps(signal?)` and `WorkspaceFilesAppsResult`/`WorkspaceFilesOpenWithApp` were added to `plugins/files/src/shared/workspace-files.ts`.
- `DECISION FLAGGED FOR REVIEW: readSseStream headers and status-bearing errors vs a private stream reader` - the bearer token requirement and C40 404 detection need both; `ReadSseOptions.headers` and an `error.status` property were added to `src/ui/harness/api/sse.ts` and `readSseStream` is exported from `@harness/ui`.
- `DECISION FLAGGED FOR REVIEW: files.panel registration and WorkspacePageModel import created in U1 vs U8` - C44 (`check_structure.py`) requires `src/frontend/src/app/plugins/files-panel.registration.ts` and no `stub.files` at U1; host input forwarding (C36), Mod+P (C41), chat receiver (C43), the remaining docs and live walk stay for U8 as dispatched.
- `DECISION FLAGGED FOR REVIEW: one client commit for U1-U7 vs one commit per slice` - C44 requires the exact full `plugins/files/src/ui` tree at U1 and the component is one shared file across U2-U7; a green-per-slice history would need synthetic intermediate component states, so the client implementation landed in one commit after the pure move.
- `DECISION FLAGGED FOR REVIEW: search preference persistence split vs a single write` - rule edits persist only when the settings panel closes; the eye and `.gitignore` checkbox persist their own fields immediately without flushing pending rule edits (matches AC 13 wording).
- Checks `Run fe` in `checks.md` names `../../plugins/...`, which resolves to no tests in this checkout's Angular project; the working runner invocation names each spec as `../../../plugins/...` and is pasted below.
- Visual limit repeated: the owner supplied no dsh screenshots; appearance is checked against the cited CSS values. U8's live walk (C42) was left for the later run, so screenshots/BEFORE-AFTER are not produced here.

**Proofs (verbatim summaries):**

`python3 workdocs/ai/specs/features/workspace-files-tab-parity/evidence/check_structure.py`
```text
STRUCTURE OK
```

`NO_COLOR=1 npm run test:frontend -- '../../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts' '../../../plugins/files/src/ui/helpers/files-tree.spec.ts' '../../../plugins/files/src/ui/helpers/navigator-layout.spec.ts' '../../../plugins/files/src/ui/helpers/search-preferences.spec.ts' '../../../plugins/files/src/ui/transport/workspace-files.client.spec.ts'`
```text
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/navigator-layout.spec.ts > navigator layout geometry > C31 navigator geometry and layout follow the dsh breakpoints 7ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C2 levels sort folders first in natural order 7ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C3 rows draw folder and file-type icons 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C4 hidden entries are off by default and the eye shows them 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C5 each directory shows its loading empty hidden-only or failed state 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > C7 symlink and other entries neither expand nor open 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > matches name ranges case-insensitively and splits highlights 0ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/files-tree.spec.ts > files tree helpers > mentions reject whitespace and @ 0ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/search-preferences.spec.ts > workspace search preferences storage > C14 search preferences persist per root with only changed fields 10ms
 ✓ |harness-client| ../../plugins/files/src/ui/helpers/search-preferences.spec.ts > workspace search preferences storage > malformed stored values read as defaults 1ms
 ✓ |harness-client| ../../plugins/files/src/ui/transport/workspace-files.client.spec.ts > DcfHarnessWorkspaceFilesService > C39 the default client authenticates every request and can be replaced 23ms
 ✓ |harness-client| ../../plugins/files/src/ui/transport/workspace-files.client.spec.ts > DcfHarnessWorkspaceFilesService > C39 provideWorkspaceFilesTransport makes the component use Fake 55ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C1 folders expand and collapse in place without a back-stack 105ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C2 levels sort folders first in natural order 24ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C3 rows draw folder and file-type icons 22ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C4 hidden entries are off by default and the eye shows them 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C5 each directory shows its loading empty hidden-only truncated or failed line 79ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C6 rows use the dsh indent padding gap and ellipsis classes 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab > C7 symlink and other entries neither expand nor open 20ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab header, reload and live refresh > C16 header shows path reload search toggle and opener in order 70ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab header, reload and live refresh > C17 reload refreshes expanded levels in place and reruns the search 75ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab header, reload and live refresh > C19 change frames refresh only expanded directories and the stream reconnects with backoff 17ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab search > C8 search draws highlighted pruned results with a count and clearing restores the tree 177ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab search > C14 search preferences persist per root with only changed fields 143ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab search > C15 search shows empty hint truncated incomplete and failure states 225ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab context menus > C21 file and folder rows open the dsh menus in order 48ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab context menus > C22 each menu item performs its action and failures raise an alert 317ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab context menus > C22 add to chat is absent when no host provides the token 16ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab context menus > C26 menu and header drop the application items when open-with is disabled 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C30 a file opens in the file view beside the tree 19ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C31 navigator geometry and layout follow the dsh breakpoints 18ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C32 the tree resizes by keyboard and pointer and can be hidden 27ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C33 every files tab string is translated in en and pt 2ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C27 arrow keys move between the field and rows 20ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C28 a focus request opens the search and focuses the field 111ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab file view, layout and keyboard > C29 the current file is marked and revealed 76ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab launch fallback and malformed preferences > C22 launch-path falls back to the discovered file manager 22ms
 ✓ |harness-client| ../../plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts > HarnessWorkspaceFilesTab launch fallback and malformed preferences > C14 malformed stored preferences read as defaults 9ms
 Test Files  5 passed (5)
      Tests  38 passed (38)
```

`NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/b1-standards.test.ts tests/unit/structure --runInBand`
```text
Test Suites: 8 passed, 8 total
Tests:       47 passed, 47 total
Snapshots:   0 total
Time:        2.503 s
```

Typecheck and lint gates: `npx tsc -p tsconfig.json --noEmit`, `npx tsc -p plugins/files/tsconfig.json --noEmit`, `npx tsc -p plugins/open-with/tsconfig.json --noEmit`, `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .`, `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` and `npx eslint --no-error-on-unmatched-pattern plugins/files/src plugins/open-with/src src/ui/harness/right-panel src/ui/harness/workspaces src/ui/harness/public-api.ts` all exited 0. The frontend runner ran outside the live browser; U8's live walk and screenshots remain for the later run.

### Frontend report

**Reference Map**
- Target: `plugins/files/src/ui/components/harness-workspace-files-tab/harness-workspace-files-tab.component.ts:217`, template `...component.html:1`, theme `...theme.ts:1`.
- Analog: the moved component's own previous files for states/testids; `src/ui/harness/open-with/open-with-button.component.html:39` for the dropdown/menu and icon-button patterns; `src/ui/harness/right-panel/harness-right-panel/harness-right-panel.component.ts:122` for `ngComponentOutlet` host inputs; `src/frontend/src/app/plugins/terminal-panel.registration.ts:21` for the panel entry.
- Kit primitives: `ngx-decaf-button`, `ngx-decaf-icon`, `ngx-decaf-dropdown`, `ngx-decaf-dropdown-item`, `ngx-decaf-searchbar`, `ngx-decaf-input`, `ngx-decaf-checkbox`, `ngx-decaf-tooltip`, `DcfTranslatePipe`, `HarnessFilePreviewComponent`, `OpenWithButtonComponent` (imports at `...component.ts:30` and template `...component.html:1`).
- Styles/tokens: harness tokens `src/ui/harness/styles/tokens.css:1` and the right-panel class map convention `src/ui/harness/right-panel/harness-right-panel/theme.ts:1`; no hex/rgb, no BEM hooks, `dark:` pairs on colour utilities in `theme.ts`.
- Repository rules applied: `workdocs/ai/skills/harness-ui-components/SKILL.md:1`, `harness-plugin/SKILL.md:1`, `decaf-angular-component/SKILL.md:1`, `decaf-angular-testing/SKILL.md:1`, `decaf-angular-consumer/SKILL.md:1`, `skt-code-documenter` (prompts read: `/home/demerson/development/saaskit/utils/ai/prompts/documentation/typescript/doc.md`).
- Gaps: no library context-menu component (dropdown/dropdown-item used); `DcfButtonComponent` has no `ariaCurrent` input, so `aria-current` stays on the row host.

**Quality checklist**
- Decoration: verified - utility classes/tokens only, no decorative patterns or raw hex.
- States: verified by specs - tree loading/empty/hidden-only/truncated/error, search empty/truncated/incomplete/error/retry, file loading/error/retry, action alerts/status.
- Accessibility: verified by rendered-DOM specs - roles, `aria-expanded`/`aria-pressed`/`aria-current`, separator value attributes, focus return and keyboard routes; live contrast in browser not checked.
- Visual verification: `not visually verified - check /workspace/<id> right panel Files entry at wide and 390 px, light and dark; tree, search, file menu, file view, and the right region at 320 px and 640 px; U8 live walk left for the later run`.
- Kit findings: context-menu gap and `DcfButtonComponent` `aria-current` gap recorded here; not filed as tickets by this run.

### Documented symbols

- `plugins/files/src/shared/workspace-files.ts`: `WorkspaceFilesOpenWithApp`, `WorkspaceFilesAppsResult`, optional `IWorkspaceFilesTransport.apps`.
- `plugins/files/src/ui/helpers/files-tree.ts`: `isExpandableEntry`, `isOpenableEntry`, `orderEntries`, `filterHiddenEntries`, `visibleEntries`, `levelState`, `matchRanges`, `highlightParts`, `fileIconName`, `canMentionPath`, `classifyFilesError` and their types.
- `plugins/files/src/ui/helpers/navigator-layout.ts`: geometry constants, `navigatorLayoutMode`, `clampNavigatorWidth`, `navigatorGeometry`.
- `plugins/files/src/ui/helpers/search-preferences.ts`: storage key, `readWorkspaceSearchPreferences`, `writeWorkspaceSearchPreferences`.
- `plugins/files/src/ui/transport/*`: `WORKSPACE_FILES_TRANSPORT`, `provideWorkspaceFilesTransport`, `WORKSPACE_FILES_CHAT`, `WorkspaceFilesChat`, `DcfHarnessWorkspaceFilesService`.
- `plugins/files/src/ui/index.ts`: entry exports; `HarnessWorkspaceFilesTab`: public inputs/outputs and theme.

**check_proofs:** `python3 /home/demerson/development/saaskit/utils/ai/skills/spec-lean/scripts/check_proofs.py workspace-files-tab-parity` ran at HEAD after the client lane commits: 20 pass, 33 fail. The failures are the U1-U7 `run fe` proofs whose command in `checks.md` uses `../../plugins/...` (resolves no tests; the explicit `../../../plugins/...` run above passes 38 tests), the U8 checks (C35-C38, C40-C41, C43, live walk C42) left for the later run by dispatch, and the shared dirty tree of neighbour lanes.


## Implementation: U8 (host contract, lifecycle checks, live walk and docs)

Implemented by the client implementer on branch `spec/terminal-plugin-owned-ui`, in place. Commits:

| Slice | Commit | Subject |
| --- | --- | --- |
| U8 | `35ee4937` | `DECAF-895 feat(files): U8 host contract, lifecycle checks and docs` |
| U8 live fixes | `80016db6` | `DECAF-895 fix(files): fill files tab host and position context menu` |

### Built

- **Right panel host contract:** `RightPanelEntry` gained optional `shortcut` and the host context now supplies `workspaceId`, `workspacePath`, `defaultEditor`, `sessionId`, `apiBaseUrl` and `apiToken` only for names listed in `hostInputs`. `files-panel.registration.ts` registers `files.panel` with `shortcut: "Mod+P"`; the panel listens on the document while mounted, prevents the browser print dialog for Ctrl+P/Meta+P without Shift/Alt and calls the existing `requestRightPanelEntry(id, { focusRequest })` request signal (no second signal). The root shell already opens the region or narrow drawer from that signal. `DcfHarnessWorkspaceFilesTab` keeps one tab (reuses the open one) and receives a new `focusRequest` each press.
- **Chat receiver:** `DcfHarnessComposerInsertService` (`src/ui/harness/workspaces/composer-insert.service.ts`, exported from `@harness/ui`) is the root signal bridge (`request` has `{ id, text }`, `insert(text)` and `addReference(path)` -> `@path `). `app.config.ts` provides `WORKSPACE_FILES_CHAT` with `useExisting` of the service. `HarnessWorkspaceChatComponent` watches the request signal and calls `composer.insertAtCursor` once per request; the chat template, session strip and `workspace.service.ts` are untouched.
- **Lifecycle, hidden, switch and disabled plugin:** added C37 (width 0 holds no stream and keeps state; showing again opens one stream and relists root + expanded), C38 (workspace switch aborts running requests and watcher, clears expanded/search/file and ignores late answers; `null` shows the pick-a-workspace line and sends no requests; destroy closes the stream and revokes object URLs) and C40 (watch 404 while list 200 marks the plugin disabled, drops search/reveal/add-to-chat/download/save-as, stops reconnect, and keeps tree expansion and file view working). The dead duplicate `return` in the watch-failure branch was removed.
- **Docs:** updated `plugins/files/AGENTS.md`, `plugins/files/README.md`, the component README, `src/ui/harness/README.md`, the right-panel README, the root `AGENTS.md` module map and rules, and `PARITY.md` files section; added state entries AD-060..AD-065 in `workdocs/ai/specs/STATE.md`; corrected `checks.md` `Run fe` to `../../../plugins/files/src/ui/**/*.spec.ts`.
- **Live walk fixes:** the component host was inline/zero height inside the right-panel tabpanel, so the tree body rendered with height 0; fixed in `harness-workspace-files-tab.component.scss` (`:host { width: 100%; height: 100%; min-height: 0 }`). The context menu's `menuPanel` carried `fixed` with `left/top` applied to the `ngx-decaf-dropdown` host instead of the fixed box, placing the menu below the viewport; fixed by giving `menu-host` the fixed positioning and `menuStyle()` and removing `fixed` from the inner panel. C21 now asserts the fixed wrapper carries the clamped coordinates.

### Live walk C42

Scratch copy `/tmp/claude-1000/s/495706334736/scratchpad/files-live.0CqZwL` (`git archive HEAD` at `80016db6`, linked `node_modules`, built root + files + open-with), own free ports `46311` (API) and `46312` (Angular dev server), isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`, mock LLM (`HARNESS__LLM__PROVIDER=mock`), temporary git-less workspace, `PLUGINS__ENABLED__*` files + open-with (restarted without files for the disabled phase). Scripts `evidence/live-enabled.cjs` and `evidence/live-disabled.cjs`; results `evidence/live-enabled-results.json` and `evidence/live-disabled-results.json`; both reported `FAILURES []`.

All eight steps held:

1. `/workspace/<id>` -> right panel Files card -> root rows `assets, docs, empty, node_modules, src, app.log, README.md` (folders first, no dot-files).
2. Creating `src/live-new.ts` in expanded `src` appeared in 278 ms; creating `docs/new-in-docs.md` in collapsed `docs` left rows unchanged.
3. Search `app` gave 2 results (`src/app.ts`, `app.log`); settings disabled `node_modules`; closing gave 5 results including `node_modules/pkg/app-helper.js`; Escape restored the tree.
4. At 320 px opening `src/app.ts` hid the tree and the toggle brought it back; at 640 px the tree sat beside the file; the 320 px file view hides the tree in fill mode.
5. File menu items in order: Open, Show in folder, Open in Visual Studio Code, Copy path, Add to chat, Download, Save as...; Show in folder 201, Open in Visual Studio Code 201, Copy path copied `/tmp/.../workspace/src/app.ts` and showed `Path copied`, Add to chat changed `hello world` to `hello @src/app.ts world`, Download suggested `app.ts`.
6. Switching to the Terminal tab and back kept the search text `live`, file `src/live-new.ts` and preserved search results after closing the file (at 320 px fill mode).
7. Closing the region and pressing Ctrl+P: `defaultPrevented: true`, region open, one Files tab active, search input focused; at 390 px the drawer opened (`data-drawer=open`) with the same state.
8. Restarting the server without the files plugin: tree and file view loaded (`files/list`/`files/read` 200), only `files/changes` 404; search control, Show in folder, Add to chat, Download and Save as... absent; Open, Open in Visual Studio Code and Copy path remained.

Screenshots (`evidence/after-*.png`, 60 files): tree, tree-expanded, search, search-node-modules, settings, file menu, folder menu, file view, file-view-tree-toggle, empty folder, search-empty, error file view, Ctrl+P, and disabled-plugin tree/menu/file view; light and dark; right region at 320 px and 640 px; page at 390 px drawer (including disabled phase). No dsh screenshot exists; appearance was checked against the cited CSS values and visually reviewed in the captured images.

### Proofs and gates

`PATH="$PWD/node_modules/.bin:$PATH" python3 /home/demerson/development/saaskit/utils/ai/skills/spec-lean/scripts/check_proofs.py workspace-files-tab-parity` at HEAD `80016db6`: **51 pass, 0 fail** (`proofs.md`). The tree was dirty only from neighbour lanes' uncommitted files. The local `PATH` prefix is required because `/bin/sh -c npx tsc` otherwise picks a global TypeScript 5.8.3 and rejects `ignoreDeprecations: "6.0"`; with the local `tsc` 6.0.3 all five Build commands pass. `Run unit` 18 suites / 81 tests; `Run integration` 9 suites; `Run fe` 5 files / 42 tests; `Run host` 6 files / 55 tests; `Run standards` 8 suites / 47 tests; `Run structure` `STRUCTURE OK`.

### Flagged decisions

- `requestRightPanelEntry` was reused as the single request signal for Mod+P, with `RightPanelEntry.shortcut` selecting the entry; no second signal was added.
- `DcfHarnessComposerInsertService` implements `addReference(path)` so `WORKSPACE_FILES_CHAT` is wired with `useExisting` from `app.config.ts`.
- The disabled-plugin rule hides Save as... together with Download/Show in folder/Add to chat and the search control, matching C40 and AC 38; Open, Open in app and Copy path remain.
- `checks.md` C42 now marks the walk done; `checks.md` `Run fe` path was corrected to `../../../plugins/...` and `proofs.md` records the 51-pass run.

### Documented symbols

- `src/ui/harness/workspaces/composer-insert.service.ts`: `ComposerInsertRequest`, `DcfHarnessComposerInsertService.request`, `.insert(text)`, `.addReference(path)`.
- `src/ui/harness/right-panel/harness-right-panel/right-panel.registry.ts`: `RightPanelEntry.shortcut`, extended `hostInputs` contract.
- `src/ui/harness/right-panel/harness-right-panel/harness-right-panel.component.ts`: `inputsFor` workspace context, `handleModP`.
- `plugins/files/src/ui/components/harness-workspace-files-tab/*`: host-fill scss, fixed menu wrapper, AD-060..AD-065 state entries.
- `workdocs/ai/specs/STATE.md`: AD-060 (search route), AD-061 (changes stream), AD-062 (download route), AD-063 (per-file open routes), AD-064 (search preferences key), AD-065 (host-agnostic UI and tokens).

## Amendment 1

Planned on 2026-12-22. **Base commit:** c9854bc76c36ccde94d5ae66875086e0b1aba05f. Criteria, doors and slices: `amendment-1.md`. Checks: `checks.md`.

### Playbook of the amendment

Feature, on the existing spec (planner steps: scenario, data shape, decisions, regression test, baseline). Scenario: the live walk of `IMPLEMENTER-PROMPT.md`. Data shape: `amendment-1.md`, Shape. The first delivery had one structural miss: its behaviour was
never confirmed with the owner.

### Slices, lanes and order

| Order | Backend lane | Client lane | Size |
| --- | --- | --- | --- |
| 1 | K1, alone, before both; it only adds, so the old tab works until R1 | | small |
| 2 | B1 tree, search, default plugin | R1 tree, header, search | medium / large |
| 3 | B2 content and save | R2 menus | large / medium |
| 4 | B3 create, rename, delete | R3 file view | medium / medium |
| 5 | B4 upload | E1 editor | medium / large |
| 6 | B5 extras | E2 create, rename, delete; E3 upload | large / medium |
| 7 | B6 git | V1 viewers | small / large |
| 8 | | X1 languages and settings; X2 documents; G1 git, chat, lines | large |
| 9 | W1, both | | medium |

The client lane is longer, and it is sequential: every slice but X2 changes the tab or the file view. After R3 the owner can already try the panel.

### Shared files of the amendment

| File | Slice | Also changed by |
| --- | --- | --- |
| `src/server/bootstrap.ts` | B2 | any server task; one block inside `createHostGuard` |
| `src/core/config.ts`, `tests/unit/server/boot-config.test.ts` | B1 | any task that adds a default plugin |
| `plugins/files/src/backend/bundle.ts` | B1 to B6, one lane | - |
| `src/frontend/src/assets/i18n/en.json`, `pt.json` | each client slice | every frontend task |
| `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`, `components/main/main.component.*`, `services/harness-api.client.ts` | X1 | hooks, webhook, skills and commands tasks |
| `src/ui/harness/workspaces/composer-insert.service.ts`, `harness-file-preview/` | R2, V1 | chat tasks |
| root `package.json`, `package-lock.json` | E1 | any task that adds a package |
| `AGENTS.md`, `README.md`, `PARITY.md`, `STATE.md` | B1, W1 | every task |

### Owner's decisions of 2026-12-22, after planning

The search stays as delivered; the editor sends to the chat too, chips included (amendment AC 213, 253, 258, door 11, slices K2 and B7). Nothing of the contracts and the backend is thrown away, and the UI keeps the search screen and `search-preferences.ts`. This replaces the flagged decision that removed the eye, the `.gitignore` filter, the rules panel and the result tree, and the state entry that superseded `AD-060`.

- DECISION FLAGGED FOR REVIEW: the header keeps today's search control (behind its toggle) vs a field always on screen (AC 207) - the owner keeps the search as it is.
- DECISION FLAGGED FOR REVIEW: chips are removed lazily (a request for an unknown session drops the row) vs a sweep at boot - the harness has no session deletion today.
- DECISION FLAGGED FOR REVIEW: file and folder chips share the store of the quotes vs a store for quotes only - our composer draft does not survive a reload by itself.

Git moves to its own plugin, `plugins/git` (owner's decision of 2026-12-22): B6, C60 and C77 go to the git spec. The git contracts of K1 stay until that plugin moves them to `@decaf-ts/harness-git/shared`.

### Flagged decisions of the amendment

Data rules kept:

- DECISION FLAGGED FOR REVIEW: a save asks when the file changed on disk vs overwriting - the rule of the task.
- DECISION FLAGGED FOR REVIEW: an upload asks before it replaces vs replacing at once - same rule.
- DECISION FLAGGED FOR REVIEW: a save keeps encoding, line ending and mode vs writing UTF-8 with the default mode - same rule.
- DECISION FLAGGED FOR REVIEW: no switch for the workspace fence and none for the HTML sandbox vs offering both switches - the first removes confinement, the second gives a page the rights of the harness.
- DECISION FLAGGED FOR REVIEW: relative files of an HTML page are put into the document vs serving them by address - a frame cannot send our token. A page that fetches files from its own script will not find them.

Shape:

- DECISION FLAGGED FOR REVIEW: one Files tab, files opened in place vs one tab per file, new tab, open to the side - our right panel has one tab per entry.
- DECISION FLAGGED FOR REVIEW: New file and New folder in the folder menu vs no such control - the owner asked for it, the design is ours.
- DECISION FLAGGED FOR REVIEW: keep arrow keys, Ctrl+P, mark of the current file, truncated line, covering tree on a narrow panel and close control vs leaving them out - they add and do not change a gesture.
- DECISION FLAGGED FOR REVIEW: remove the eye, the `.gitignore` filter, the rules panel, the result tree, Save as and the opener of the header vs keeping them - other controls do the same work. "Open with" on the root row replaces the opener.
- DECISION FLAGGED FOR REVIEW: our tokens and icon sprite vs coloured file-type artwork - our design system wins.
- DECISION FLAGGED FOR REVIEW: a folder in the search result opens in the tree vs opening it as a file, which is an error.
- DECISION FLAGGED FOR REVIEW: applications found by the open-with plugin vs an SSH host and typed address templates - an address template would launch what the user typed.

Extras and default:

- DECISION FLAGGED FOR REVIEW: PDF opens in the viewer of the browser without a download, and a `pdf` extra adds a richer viewer vs PDF only as an extra - the browser already shows it; the owner also named PDF among the extras.
- DECISION FLAGGED FOR REVIEW: `languages` is exact grammars for Markdown, HTML, CSS, PHP and Vue and stream modes for the rest vs a grammar per language - 10 packages and not 27; colours of some languages differ a little.
- DECISION FLAGGED FOR REVIEW: SheetJS from `cdn.sheetjs.com` vs npm - the npm version has two published flaws and gets no fix. It is a second host allowed to the server.
- DECISION FLAGGED FOR REVIEW: install, cancel and remove only from this machine vs any REST client - the rule of the task. A harness opened from another machine shows the extras and cannot install them.
- DECISION FLAGGED FOR REVIEW: viewers in a frame with an opaque origin vs running them in the page - they read files nobody checked.
- DECISION FLAGGED FOR REVIEW: `languages` runs in the page, trusted by its fixed version and integrity vs a frame for it too - a grammar works on the state of the editor.
- DECISION FLAGGED FOR REVIEW: raw bodies through the Host guard for two routes vs a larger JSON limit - it changes `src/server`, after the same Host and Origin checks.
- DECISION FLAGGED FOR REVIEW: enabling the plugin by default also turns on the `@path` rewrite of messages for everyone vs a separate switch - the setting "Path mentions" already turns it off.
- DECISION FLAGGED FOR REVIEW: the core list and read routes stay open to `BUG-22-12-2026-32` vs fixing them here - the panel stops using them while the plugin is on; the bug has its own file.

### State entries proposed (the orchestrator numbers them after AD-065)

- `AD-060` and `AD-064` superseded: search takes the text only, names only; excluded patterns live in `FilesSettings`.
- Content of workspace files is read and written by the files plugin with a SHA-256 version, through the opened folder; no save without a version.
- Two routes accept raw bodies through the Host guard.
- Extras: fixed list with SHA-512, harness home only, from this machine only, run in frames without the origin.
- `@decaf-ts/harness-files` is a default plugin.

### Baseline gates of the amendment

At `c9854bc7`, 2026-12-22, one at a time, foreground:

| Gate | Result |
| --- | --- |
| `Build:` line of `checks.md`: five typechecks and eslint, with `src/server/bootstrap.ts` and `src/core/config.ts` | exit 0 |
| jest, unit: files, open-with, structure, `b1-standards`, `boot-config` | 27 suites, 140 tests, green |
| jest, integration: search, changes, download, open, `files-open`, `files-plugin-v2`, `files-plugin-inactive`, `open-with-plugin`, `workspace-files-raw` | 9 suites, 24 tests, green |
| frontend, `plugins/files/src/ui` | 5 files, 43 tests, green |
| frontend, right panel, `files-panel.registration`, `main.component` | 3 files, 43 tests, green |
| `check_structure.py` (first delivery) | `STRUCTURE OK` |
| `check_structure_amendment_1.py` | fails by design until W1 |
| `validate_plan.py` on `plan.md` and on `amendment-1.md`, `validate_checks.py` | exit 0, 0 errors |

Not run: the full unit, integration and frontend suites, the rest of `Run host`, a production build.

### Complexity of the amendment

**9/10.** The plugin starts to write user files, download code and run viewers on files nobody checked; the client screen is replaced; a server guard and the default boot change; two lanes.

### Regression test

**required:** C49 to C51 (a save never loses bytes and never leaves the workspace), C52 (the Host guard still refuses raw bodies elsewhere) and C47 (default plugins), written before the code of their slices; existing: C18, C20, C23, C34, C37 and the picker suites of `tests/unit/plugins/files`.
Reason: score 9, user data at risk, a public contract, and a default boot that other suites describe.

### Tokens of the amendment

- planner: input not available, output not available.

## Amendment 1, backend lane

K1, K2, B1 to B5 and B7 are committed; B6 moved to `plugins/git`. Commits, proofs, deviations and flagged decisions: `evidence/A1-BACKEND-REPORT.md`.

- implementer (backend) tokens: input not available, output not available.
