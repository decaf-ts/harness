# Amendment 1: client lane

## Delivered

| Slice | Content |
| --- | --- |
| R1 | tree under a root row, sort menu, search field always visible, the search itself unchanged |
| R2 | row menus, pinned applications, chat button, copy; the earlier items kept beside them |
| R3 | file view in place of the tree, tree docked on the right, path field |
| R4 | one right panel tab per file |
| E1 | editor, save with version, drafts, unsaved guard |
| G1 (chat) | quote, file and folder chips, several per conversation, lines revealed; chips of an unstarted conversation kept per workspace |
| E2 | rename, delete, new file, new folder |
| E3 | upload of files and folders, picker and drop, question before replacing |
| R5 | split panes, open to the side, lower pane, tab badge, saved tab state |
| V1 (part) | images, SVG, PDF, binary and too-large files, front matter hidden |
| Live fixes | editor styles on a tab being mounted, file tab without the tree header, delete in red |

## Left

- V1: HTML preview, Markdown local images and links, Mermaid, contents list, large text paging, JSON lines.
- X1: extras and the four new fields in the settings, language grammars.
- X2: document viewers.
- G1 git: row letters, editor marks, blame (after the git plugin).
- W1: structure check, `plugins/files/AGENTS.md`, `PARITY.md`, `STATE.md`, full live walk.
- "Open in place" setting: no settings field exists; with tabs a file always opens in its own tab.
- An open file tab keeps the old path after its file is renamed or deleted from another tab.

## New components

| Component | Base |
| --- | --- |
| `DcfHarnessFileEditorComponent` | CodeMirror directly: the library code editor takes no extensions or language input and keeps its view private |

`ShellResizeHandleComponent` moved from the app to `@harness/ui`; not new. No tree, view, upload or extras component was created.

Candidate for for-angular: an `extensions` (or language) input on `ngx-decaf-code-editor`.

## Calls for the git plugin

- Lower pane: `requestRightPanelEntry(id, data, { key, title, side: "down" })`.
- Badge: `RightPanelEntry.badge(key?)`, nothing for `0` or `""`.
- Saved state: list `savedState` and `saveState` in `hostInputs`.

## Proof

- Frontend specs of `plugins/files`, right panel and workspaces: 25 files, 320 tests, green; browser plugin specs green at the chip change.
- `tsc` of the app and spec projects clean at R5; `eslint` of the touched folders clean.
- Live walk, partial: server built from this branch in a scratch copy, mock model, a throwaway repository. Seen: tree, file tab restored after reload, edit and save, quote chip, menu, open to the side, SVG, light and dark. The 390 px view was not checked with the panel open. Not walked: upload, rename, delete, conflict, drag of tabs, PDF.
- In that copy the open-with plugin failed to load (module not found), so "Open with" was not seen.
- `Run structure`, the `Build:` line and the integration suites were not run by this lane.

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: tree, view and upload stay inside the tab component vs one component each as the structure check expects - fewer new components; `check_structure_amendment_1.py` does not pass.
- DECISION FLAGGED FOR REVIEW: upload asks Replace or cancel, no separate skip - the library confirmation has two answers.
- DECISION FLAGGED FOR REVIEW: drafts and the instance tabs live in browser storage (drafts `localStorage`, tabs and pane layout `sessionStorage`).
- DECISION FLAGGED FOR REVIEW: the hidden-files control changes the search only; the tree always lists them.

## Finishing round: header, tabs, font, menu

- One file header row: path, state, Preview/Edit (Markdown), save as a check button, refresh, tree control. The editor draws it through two templates the tab hands it.
- File tabs come before the panel tabs, with the icon of the file type in its colour; a reload adds no "New tab".
- Editor in the harness monospace token; the row menu uses the panel and item classes of Open with; "Open" only without a tabs host (no "open in place" setting yet).
- Search field takes its own line at the default width; the header actions wrap below it.
- Proof: specs of `plugins/files` and the right panel, 12 files, 75 tests, green (the saved state of a tab included); `tsc -p tsconfig.app.json` and eslint clean. Live walk on a scratch server: tree, menu, edit, save, reload, dark, 390 px. Not walked there: Markdown header switch, read-only line.

## Finishing round: previews and the panel of each session

- Markdown: local images and links, Mermaid block, safe raw HTML, contents list from three headings. Large text by pages, JSON Lines as records, HTML in a sandboxed frame behind a short-lived ticket (a later fix corrects the route in the plugin router and the row limit). `HarnessFilePreviewComponent` was extended; no new component.
- Right panel per session: `SessionPanel` model and `GET`/`PUT /sessions/:id/panel`; own tabs, panes, active tab, width and open state; tabs of other sessions of the workspace stay mounted; leaving the workspace asks about unsaved text and unmounts them. The old browser storage key is removed. Archived sessions keep their panel.
- One walk on a scratch server: markdown, large file, session switch, back, reload, dark, narrow. Not seen on screen: the HTML frame (its route was checked with requests), Mermaid, the question before leaving a workspace.
- Limits: the browser Back button leaves a workspace without the question (the editor draft is kept); Mermaid needs the `mermaid` package installed.
- Not built: X1 (extras and the four settings fields, "open in place", languages), X2 (document viewers), structure check and module map (W1), live walk of upload, rename, delete, conflict, tab drag, PDF, CRLF, Open with, keyboard.

## Review round: unsaved text, stored panels, preview fence

- Applying a session's state to the shell is no longer a change; nothing is written before the stored document arrived; only changed parts are sent and the server merges them.
- One route guard asks on every way out of a workspace; nothing is discarded until every tab agrees; deleting a file asks about its tabs of every session; a draft follows a rename; a text too large for a draft makes the browser ask before the page goes.
- The preview ticket is bound to the workspace: the address carries the workspace path, the query is ignored, the session field is gone.
- `DcfHarnessRightPanelStateService`; quote chips are never written over chips that were not read, and writes go in order.
- Proof: the new tests failed before the change and pass after (frontend 33 files, 359 tests; `preview-service` and `session-panel-service` 5), run on a copy of HEAD with only this change, the other lanes' specs left out of the build. No browser run.
- Not covered: stored panels of sessions never opened in this run keep a tab of a renamed or deleted file.

## Tokens

not available
