# Amendment 1: the Files panel with editing and optional extras

**Approved**: 2026-12-22 - user: "[...] tu ta pegando a porra das coisas do lugar errado, ja to vendo que vai ter que refazer. [...]"

**Approved** (extras, then the default plugin): 2026-12-22 - user: "vira settings, se o usuaeio quiser baixa os adicionais nas settings pra usar", then "sim"

**Owner's decision, 2026-12-22** (search): the search stays as it is today, the owner prefers it. `shared/search-rules.ts` and `backend/workspace-search.ts` stay: names or paths, marks and count, `.gitignore`, hidden entries and the exclusion rules, with their tests. It adds one rule: a path hidden by `excludedPatterns` is not returned by the search.

**Owner's decision, 2026-12-22** (editor): the editor sends to the chat too: AC 253 and AC 258 use composer chips, door 11, slices K2 and B7.

**Owner's decision, 2026-12-22** (scope): nothing new beyond this amendment from here on; what is already written stays (New file and New folder, the version check on save); an upload replaces, `replace=false` refuses an existing name. Git is its own plugin `plugins/git`: slice B6, C60, C77 and the git routes of door 8 move there.

The owner approved the three decisions: the panel edits files, the extras are downloaded from the settings, the plugin is on by default. The criteria
below are the planner's reading of that decision. Every choice of the planner is under `Assumptions` with `n`, and in `REPORT.md` as a flagged decision.

This file replaces the first version of the amendment. It wins over `plan.md` where they differ; `plan.md` marks each criterion it replaces.

## Problem

The delivered Files tab does not behave as the owner expects: other
order, other menus, the tree on the other side. It also does not edit: a user who sees a typo must leave the harness. Documents, spreadsheets and most
languages show as text or as an error, and shipping viewers for all of them would make every install heavy. On a default boot the plugin is off, so the panel shows the tree only.

When this ships, the Files panel changes: files are edited and saved, created, renamed, deleted and uploaded in place. A user who wants more
formats downloads them in the Files settings, and the plugin is on without configuration.

## Shape

This reuses the change stream, the workspace root lookup, the opened-handle proof of `FileOpenService`, the open-with plugin, the right panel entry, the default client,
`HarnessFilePreviewComponent`, `GenuiMermaidComponent` and `DcfHarnessModalComponent`. Rules that change an outcome run in pure modules of `plugins/files/src/shared` and
`plugins/files/src/ui/helpers`, and in the backend services, all reached by the present test commands.

1. The tab lists each open folder through `FilesWorkspaceController` (exists), route of door 1. The server applies the excluded patterns of `FilesSettings` (exists, door 6).
2. Search uses its present route (door 1 of `plan.md`), git state the routes of door 8, the change stream stays (exists).
3. A file opens in `DcfHarnessFileViewComponent` (new), which reads the content route of door 2 through `ConfinedFiles` (new): it proves the opened folder, then works by name inside it.
4. Ctrl/Cmd+S sends the text with the version it was read with. `FileContentService` (new) compares, writes a temporary sibling and renames it.
5. Create, rename and delete go to `FileMutationService` (new), door 3; uploads to `FileUploadService` (new), door 4.
6. In the settings, `DcfHarnessFilesExtrasComponent` (new) asks `FilesExtrasService` (new) to download one extra, door 7. It checks the integrity of the archive before it opens it and
   keeps the listed files in the harness home.
7. The view loads an installed extra through the same plugin route: languages into the editor of the page, document viewers into a frame without access to the page.
8. Out: the saved, created, renamed, deleted or uploaded entry, a change frame of its folder, and the installed extra.

```mermaid
sequenceDiagram
    participant T as HarnessWorkspaceFilesTab (exists, rebuilt)
    participant V as DcfHarnessFileViewComponent (new)
    participant C as FilesWorkspaceController (exists, extended)
    participant F as ConfinedFiles (new)
    participant W as FileContentService (new)
    participant M as FileMutationService (new)
    participant U as FileUploadService (new)
    participant S as DcfHarnessFilesExtrasComponent (new)
    participant X as FilesExtrasService (new)
    T->>C: 1-2. tree, search, git state
    V->>C: 3. content
    C->>W: read
    W->>F: open the folder, prove it, open the file
    W-->>V: text, version, encoding, line ending
    V->>C: 4. save with the version
    C->>W: compare, write sibling, rename
    W-->>V: new version, or 409
    T->>C: 5. create, rename, delete, upload
    C->>M: create, rename, delete
    C->>U: upload
    S->>X: 6. install one extra
    X-->>S: progress, ready or failed
    V->>X: 7. files of an installed extra
    C-->>T: 8. change frame
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | The files plugin stops being read-only. It writes inside a registered workspace on a user action only; no tool is registered for it and the model still receives no file content. |
| security notes | `plugins/files/AGENTS.md` says "no network calls". That line becomes: no network call except the download of an extra, by a user of this machine, from the two fixed hosts of door 7. |
| stored data | `FilesSettings` gains four fields; a row without them reads as the defaults, no migration. Drafts in browser storage. Extras in the harness home. Composer chips of door 11, one row per session. The search rules of browser storage (`dcf-harness-workspace-files-search.v1`) are read as today. |
| server | The Host guard accepts raw bytes on the two routes of door 5. |
| default boot | Three default plugins instead of two; the `@path` rewrite of messages is on for everyone. |
| settings page | A section backed by a model may also show a component under the form. |
| readers | `GET /files/search` (the `@` picker), `POST /files/open` without a workspace and the four core file routes keep their contracts. `AD-064` is superseded; `AD-060` stays (owner's decision on the search). |

```mermaid
erDiagram
    WorkspaceRecord ||--o{ WorkspaceFile : "contains"
    WorkspaceFile ||--o| EditorDraft : "backed up as"
    FilesSettings ||--o{ ExcludedPattern : "filters the tree with"
    FilesExtra ||--o{ InstalledFile : "installed as"
```

New: `EditorDraft` (browser storage), the four settings fields, `FilesExtra` (a list in the code) and its installed files. One-way constraints: doors 6, 7 and 9.

```mermaid
stateDiagram-v2
    [*] --> Clean
    Clean --> Unsaved : typing or restored draft
    Unsaved --> Saving : save
    Saving --> Clean : 200
    Saving --> Conflict : 409
    Saving --> Failed : any other error
    Failed --> Saving : save
    Conflict --> Saving : overwrite, with the version read again
    Conflict --> Clean : reload from disk
    Conflict --> Unsaved : cancel
```

## Surface

All routes are served by the files plugin and answer `404` while it is disabled. "REST clients" means: bearer token when configured, loopback bind otherwise.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /workspaces/:workspaceId/files/tree` | `path` (default `.`) | `{ path, entries: [{ name, path, type, hidden, link?, broken?, compact? }], truncated }` | `200`, `400`, `401`, `403`, `404` | REST clients. An escape gets `403` |
| `GET /workspaces/:workspaceId/files/search` | as delivered: `q`, `exclude`, `hidden`, `gitignore` | `{ query, matches: [{ path, type }], count, truncated, incomplete }` | `200`, `400`, `401`, `404`, `503` | REST clients |
| `GET /files/sessions/:sessionId/quotes` | - | `{ quotes: [{ id, kind, path, lines?, text }] }` | `200`, `400`, `401`, `404` | REST clients |
| `PUT /files/sessions/:sessionId/quotes` | `{ quotes }` only; an empty list removes the row | `{ quotes }` | `200`, `400`, `401`, `404`, `413` | REST clients |
| `GET /workspaces/:workspaceId/files/content` | `path` | `{ path, kind, content?, version, encoding?, eol?, size, writable }` | `200`, `400`, `401`, `403`, `404` | REST clients. An escape gets `403` |
| `GET /workspaces/:workspaceId/files/content/page` | `path`, `offset` in bytes | `{ text, offset, nextOffset, eof, size, encoding }` | `200`, `400`, `401`, `403`, `404` | REST clients |
| `PUT /workspaces/:workspaceId/files/content` | query `path`, `version`; body `application/octet-stream`, the text in UTF-8 | `{ path, version, size, encoding, eol }` | `200`, `400`, `401`, `403`, `404`, `409`, `413`, `415`, `422` | REST clients |
| `POST /workspaces/:workspaceId/files/create` | `{ path, kind }` only, `kind` `file` or `directory` | `{ path, kind }` | `201`, `400`, `401`, `403`, `404`, `409` | REST clients |
| `POST /workspaces/:workspaceId/files/rename` | `{ path, name }` only | `{ path }` | `201`, `400`, `401`, `403`, `404`, `409` | REST clients |
| `POST /workspaces/:workspaceId/files/delete` | `{ path }` only | `{ path }` | `201`, `400`, `401`, `403`, `404` | REST clients |
| `POST /workspaces/:workspaceId/files/upload` | query `path`, `replace` (`true` or `false`, default `false`); body `application/octet-stream` | `{ path, size }` | `201`, `400`, `401`, `403`, `404`, `409`, `413` | REST clients |
| `GET /workspaces/:workspaceId/files/git/status` | - | `{ repository, entries: [{ path, code }] }` | `200`, `401`, `404`, `503` | REST clients |
| `GET /workspaces/:workspaceId/files/git/lines` | `path` | `{ lines: [{ line, kind }] }` | `200`, `400`, `401`, `403`, `404`, `503` | REST clients |
| `GET /workspaces/:workspaceId/files/git/blame` | `path`, `line` | `{ author, date, summary, commit }` or `null` | `200`, `400`, `401`, `403`, `404`, `503` | REST clients |
| `GET /files/extras` | - | `{ extras: [{ id, version, state, bytes, host, licence, files }] }` | `200`, `401`, `404` | REST clients |
| `GET /files/extras/events` | - | SSE: the state of the job first, then each change | `200`, `401`, `404` | REST clients |
| `POST /files/extras/:id/install` | - | the state of the job | `200`, `202`, `401`, `403`, `404`, `409` | Loopback callers that also pass the REST rule; another peer gets `403` before any lookup |
| `DELETE /files/extras/:id/install` | - | the state after the cancel | `200`, `401`, `403`, `404` | as above |
| `DELETE /files/extras/:id` | - | `{ id, state }` | `200`, `401`, `403`, `404`, `409` | as above |
| `GET /files/extras/:id/files/:name` | - | bytes of one listed file | `200`, `401`, `404`, `409` | REST clients. A file whose hash changed gets `409` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Tree | `GET .../files/tree?path=<rel>`, the patterns from the settings, on the server. The search keeps door 1 of `plan.md` and also leaves out what the patterns hide. | The core `files/list`: it has no link target, no patterns, and is open to `BUG-22-12-2026-32`. |
| 2. Content with a version | `version` is the SHA-256 of the bytes on disk, in hexadecimal. `kind` is `text`, `binary` or `too-large` (over 5242880 bytes). `encoding` is one of 10 encoding names, `eol` is `lf`, `crlf` or `mixed`. Pages of 131072 bytes, cut at the last line break. | A modification time: two writes in one tick look equal. `files/read`: it cuts at 2000 lines and drops the last line break, so saving it would destroy data. |
| 3. Mutations | `POST .../files/create`, `.../rename`, `.../delete`, each with an exact body. | A general move route: rename stays inside one folder. `DELETE` with a body. |
| 4. Upload | One request per file, `POST .../files/upload?path=<rel>&replace=false`, limit 134217728 bytes. | Multipart: a parser more. Base64 in JSON: a third more bytes and the whole file in memory. |
| 5. Raw bodies through the Host guard | `application/octet-stream` is accepted for `PUT /workspaces/<id>/files/content` and `POST /workspaces/<id>/files/upload` only, after the same Host and Origin checks. The plugin reads the stream and enforces the limit; the JSON limit of the server stays 2 MB. Limits: 8388608 bytes for a save (the text in UTF-8 can be larger than the 5242880 bytes it was read from), 134217728 for an upload. | A larger JSON limit: it would apply to other routes or need a second parser. |
| 6. Settings fields | `FilesSettings`: `excludedPatterns: string[]` (default `[".DS_Store", "Thumbs.db"]`, at most 64, 256 characters each), `compactFolders: boolean` (`false`), `gitGutter: boolean` (`true`), `pinnedApps: string[]` (`[]`). | Browser storage (`AD-064`): they would differ per browser. |
| 7. Extras | A fixed list in `plugins/files/src/shared/extras.ts`: id, and per package name, version, archive address, `sha512-...` integrity, and the exact files kept. Installed in `<harness home>/externals/files/<id>/<list version>/`, marker `INSTALLED.json` with the SHA-256 of each file, written last. Hosts: `registry.npmjs.org` and `cdn.sheetjs.com`, no redirect. | npm at run time: it runs scripts, resolves other versions and writes to `node_modules`. A mirror of ours: nobody maintains it. |
| 8. Contract of the plugin UI | `IWorkspaceFilesTransport` gains `tree`, `content`, `page`, `save`, `create`, `rename`, `remove`, `upload`, `openDefault`, `gitStatus`, `gitLines`, `gitBlame`, `settings`, `saveSetting`; `list`, `read` and `blob` stay for the disabled plugin; `search` takes the text only. The bytes of images, PDF, documents and the local files of a preview come from `download` (door 3 of `plan.md`, through the proved folder, 33554432 bytes), never from `blob` while the plugin is on. `WORKSPACE_FILES_EXTRAS: InjectionToken<IFilesExtrasTransport>` with a root default. `WorkspaceFilesChat` gains optional `addText(text: string)`. New input `openRequest: { path, line?, lineEnd?, token } \| null`. | One transport for both: the settings page has no workspace. |
| 9. Draft storage | `localStorage` key `dcf-harness-workspace-files-draft:<workspace root>::<path>`, value `{ text, savedAt, version }`; at most 8 drafts, 200000 characters each and 600000 in total, oldest removed first. | Drafts on the server: a draft is local to one browser. |
| 10. Default plugin | `DEFAULT_ENABLED_PLUGINS = ["@decaf-ts/harness-genui", "@decaf-ts/harness-open-with", "@decaf-ts/harness-files"]`. | Turning it on in the environment file: an installed harness would still boot without it. |
| 11. Composer chips | `FileQuote` `{ id, kind: "quote"\|"file"\|"folder", path, lines?: { start, end }, text }` (`shared/quotes.ts`); one persisted row per session, at most 200 chips, `text` at most 8192 characters, the list at most 524288 bytes (`413`). Chips removed with the session: the harness deletes no session today, so a request for an unknown session answers `404` and drops its row. | Browser storage: the owner's rule is that session data lives on the server. |

The list of door 7. Integrity values were read from the registry and, for `xlsx`, from an existing lockfile on 2026-12-22:

| Extra | Package | Files kept | Integrity |
| --- | --- | --- | --- |
| `languages` | `@codemirror/legacy-modes` 6.5.4 | `mode/*.js` used by the map | `sha512-/cZr6qZyl08iYNLGsJ862CXXNI51LryRFRE40ejgoIjXZz0C1rGkD3/Ek5jM/8w1ceRjqtt4qx/KLMh4zBTgew==` |
| `languages` | `@codemirror/lang-markdown` 6.5.3 | `dist/index.js` | `sha512-gNfFYi5jS6JkWD5kLW3cXB3g2uMYec9wzjYurMLDHeB0P2Ppc/Qe8UtDv7EBR5BzPQbkaW3/50+7qLtS//1Pqw==` |
| `languages` | `@codemirror/lang-html` 6.4.12 | `dist/index.js` | `sha512-pw2ReWKUqSkbvh76RAT4NYxiogRu+PWkR2ukAwO9uOgrm8uipkzjtKKtNpyeAQwHOqxEeSvAXZ6vr3AfyB9y/w==` |
| `languages` | `@codemirror/lang-css` 6.3.1 | `dist/index.js` | `sha512-kr5fwBGiGtmz6l0LSJIbno9QrifNMUusivHbnA1H6Dmqy4HZFte3UAICix1VuKo0lMPKQr2rqB+0BkKi/S3Ejg==` |
| `languages` | `@codemirror/lang-php` 6.0.2 | `dist/index.js` | `sha512-ZKy2v1n8Fc8oEXj0Th0PUMXzQJ0AIR6TaZU+PbDHExFwdu+guzOA4jmCHS1Nz4vbFezwD7LyBdDnddSJeScMCA==` |
| `languages` | `@codemirror/lang-vue` 0.1.3 | `dist/index.js` | `sha512-QSKdtYTDRhEHCfo5zOShzxCmqKJvgGrZwDQSdbvCRJ5pRLWBS7pD/8e/tH44aVQT6FKm0t6RVNoSUWHOI5vNug==` |
| `languages` | `@lezer/markdown` 1.8.3 | `dist/index.js` | `sha512-rI5BN6IpWmigtUPwvWvFck8/nptMhyYshEKCnyponMu8B+lBlt1d9rMbwHm4ejS+wd1fwd6P7hgAWZirfZ1lYg==` |
| `languages` | `@lezer/html` 1.3.14 | `dist/index.js` | `sha512-eX9cwtLgt4q+C+M0ILnAf83PWkoF4OWijkk7sJmmnHhG/hZNKi4CHS1Fsk2xrvL3LkpaBokNuK7awwyL/Hc6kA==` |
| `languages` | `@lezer/css` 1.3.9 | `dist/index.js` | `sha512-ZmzgvTOBdJWGIsY/ItAfN7UW8DV802oZG+jeG6E508SwEzz5YhuAajptpWPICvIyqYAD2+VjMdOS40GgGkyEOQ==` |
| `languages` | `@lezer/php` 1.0.6 | `dist/index.js` | `sha512-QJ2xNXPmsm/Z3IpThq8fnJrEIVpxhsIoj6GZBW0JYEd/l9zxpJZW216X4fzqQY4vgpdGIumypvI4uQjd4tnYtw==` |
| `pdf` | `pdfjs-dist` 6.3.289 | `build/pdf.min.mjs`, `build/pdf.worker.min.mjs` | `sha512-ZHjSVpDa3D6izMq8/04lvkhkATUmL9px6ChPaXc1k6nU2Mrhlg1/7F0bdUqCwUjw3NsPTfPZsMDUU6ZIcRaeQw==` |
| `word` | `docx-preview` 0.4.1 | `dist/docx-preview.min.js` | `sha512-Dv4g+LeE0swHpPvNC0lAT0YsR5Zq5pAxw7d3vHQ8EChBLgIrqqe9VPL5nVt2HBJap8bEZbXUI0TJob7kBeNU9w==` |
| `word` | `jszip` 3.10.2 | `dist/jszip.min.js` | `sha512-3l+rb15IOWtUhU0H5MFqES/T6Kh7abYwjosBey/vD6hDt8zoEffkSC5Ws5SGtgVw3gBx2NEbhTeSW1+kWkpyTQ==` |
| `powerpoint` | `@aiden0z/pptx-renderer` 1.2.4 | `dist/aiden0z-pptx-renderer.browser.es.js` | `sha512-/4X/BApiknc/JM4nAWQRp5zrnA2GKSMv5r1u3XLsMvySw9DTQjyXIKRtltRsmIYfoN32tHGFnrSlGok7nFS60w==` |
| `sheets` | `xlsx` 0.20.3, `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` | `dist/xlsx.full.min.js` | `sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==` |

`xlsx` 0.18.5 of npm has two published flaws (GHSA-4r6h-8v6p-xvw6, GHSA-5pgg-2g8v-p4x9) and is not used.

- Nothing else in this change is hard to reverse.

## Criteria

### R1: Tree, header and search (P1)

**Acceptance Criteria**

201. WHEN the tab opens for a workspace THEN it SHALL show a root row with the name of the workspace folder and its entries one level below it. Each row SHALL be 28 px high, indented by 22 px per level plus 6 px, with a chevron on folders only.
202. The tab SHALL list every entry the server returns, and draw an entry whose name starts with `.` dimmed. There SHALL be no control that hides them.
203. WHEN the user activates a closed folder THEN the tab SHALL list it first and open it when the answer arrives, or after 2000 ms with a loading line. An empty folder SHALL stay closed. A failed listing SHALL open and show the failure line. Closing a folder SHALL keep which folders below it were open.
    - `a/` open with `a/b/` open, close `a/`, open `a/` -> `a/b/` is open again
204. The tab SHALL sort by name, ignoring case, folders first. A sort menu SHALL offer Name, Type and Folders first. Links to folders count as folders.
    - `file10`, `file2`, `B`, `a/` -> `a/`, `B`, `file10`, `file2`; by type -> no extension first, then by extension, then by name
205. WHEN an entry is a link THEN the row SHALL carry a link mark. A link to a folder inside the workspace SHALL open as a folder and one to a file SHALL open as a file. A broken link SHALL be drawn as broken. A link that leaves the workspace SHALL show the "outside the workspace" line when it is opened, with no way to turn the protection off.
206. The server SHALL leave out of the tree and of the search each entry that a pattern of `excludedPatterns` matches: a pattern without `/` matches a name at any depth, one with `/` matches the path from the root, `**/` at the start matches any suffix, `*` stops at `/`, `**` does not, `?` is one character.
    - `*.log` hides `a/b.log`; `src/gen` hides `src/gen` and not `lib/gen`; `**/tmp/x` hides `a/tmp/x`
207. The header SHALL hold the search control as it is today (toggle, field, eye, `.gitignore`, rules), the sort menu, refresh, Upload files and Upload folder. WHEN the user presses refresh or the window gets the focus again THEN the tab SHALL list the root and every open folder again, keeping the rows until each answer arrives.
208. The search SHALL stay as delivered (the search criteria of `plan.md`: names or paths, marked result tree and count, `.gitignore`, hidden entries, exclusion rules) - owner's decision of 2026-12-22.
209. The search route SHALL keep its contract and SHALL NOT return a path that a pattern of `excludedPatterns` hides, nor walk into a folder it hides.
    - `excludedPatterns: ["src/gen"]` -> `q=gen` does not find `src/gen` nor anything below it

### R2: Row menus (P1)

**Acceptance Criteria**

210. WHEN the user opens the menu of a file THEN it SHALL list, in order: Open with default app, the pinned applications and a separator when there are any, Open with, Show in file manager, Download, Copy relative path, Copy absolute path, a separator, Rename, Delete. For a folder it SHALL list the pinned applications, Open with, Show in file manager, Upload here, New file, New folder, both copies, a separator, Rename, Delete. The root row SHALL have the folder menu without Rename and Delete.
211. WHEN the user chooses Open with THEN a second list SHALL show the applications the open-with plugin found, each with a pin. A pin SHALL add or remove the application from the first level at once and be kept in `pinnedApps`.
212. WHEN a path is copied THEN the row SHALL show "Copied" for 1200 ms. A failed action SHALL show an alert above the tree with the action and the reason, and a close control.
213. WHILE a row has the pointer or the focus it SHALL show a button that adds it to the chat as a chip of door 11, kind `file` or `folder`, whose text is `@<path>`, `@<path>/` or `@./`. IF the host gives no chat THEN the button SHALL be absent. IF the path has a space or `@` THEN it SHALL be disabled.
214. IF the open-with plugin is disabled THEN Open with and the pinned applications SHALL be absent. Open with default app and Show in file manager SHALL use `POST /files/open` and keep its loopback rule.

### R3: File view and tree side by side (P1)

**Acceptance Criteria**

215. WHEN a file is activated THEN the panel SHALL show it in place of the tree, in the same tab. The tree SHALL be closed until the user opens it with a control; the tab SHALL keep that choice for the next files. It SHALL open on the right side, 240 px wide, from 160 to 480 px. WHILE it is open, choosing another file SHALL keep it open and change the file. WHILE the panel is under 400 px wide the open tree SHALL cover it, and choosing a file SHALL close it.
216. The separator SHALL be on the left edge of the tree: dragging left or ArrowLeft widens it, ArrowRight narrows it, 20 px per key, Home the minimum and End the maximum. It SHALL keep the attributes of AC 30.
217. The header of the file SHALL hold the path in a field, relative to the root. Enter SHALL open the path that was typed; Escape or leaving the field SHALL restore the present one. It SHALL also hold the Preview and Edit switch when the file has both, the unsaved mark, Save, the state text, refresh, the tree control and close.

### E1: Edit and save (P1)

**Acceptance Criteria**

218. WHEN a text file of at most 5242880 bytes opens THEN it SHALL open in an editor with line numbers, line wrapping, undo history, 2-column tabs, and find and replace with case, word and regular expression options. Markdown, HTML and JSONL files SHALL open in their preview, with the switch of AC 217.
219. WHEN the user presses Ctrl+S (Cmd+S on macOS) or Save THEN the text SHALL be saved. There SHALL be no automatic save. The header SHALL show the unsaved mark while the text differs from the saved one, then "Saving", "Saved" or "Save failed".
220. WHEN a save succeeds THEN the file SHALL hold the new text in the encoding, byte order mark, line ending and permission bits it had. An interrupted save SHALL leave the earlier file whole and no temporary file. IF the text has a character its encoding cannot hold THEN the server SHALL answer `422` and write nothing. IF the file mixes line endings THEN the view SHALL say before the save which one is going to be used.
221. IF the bytes on disk no longer match `version` THEN the server SHALL answer `409` and write nothing, and the view SHALL keep the text and offer Reload from disk, Overwrite and Cancel. Overwrite SHALL read the version again and save with it. No path of the client SHALL save without a version.
222. IF there is unsaved text WHEN the user opens another file, closes the file, refreshes it, deletes it or a folder above it, or the workspace changes THEN the tab SHALL ask before it discards the text. For a workspace change, and when the page closes, the draft SHALL be kept instead.
223. WHEN a file whose draft differs from the disk opens THEN the tab SHALL offer to restore it. Restoring SHALL count as unsaved text; refusing SHALL remove the draft. A save SHALL remove the draft.
    - a draft whose `version` is not the one on disk -> the offer says that the file changed since
224. IF the file is binary, larger than AC 218 or not writable by the server THEN the view SHALL be read-only and say why.
225. The server SHALL read and write through the folder it opened and proved to be inside the workspace, never through a path it checked before. IF a folder is replaced by a link between the check and the operation THEN nothing outside the workspace SHALL be read or changed. Saving a link inside the workspace SHALL change its target and keep the link.
    - Linux: `/proc/self/fd/<folder>/<name>` (`evidence/fd-directory-probe.mjs`); without `/proc`: two equal resolutions around the operation, with the weaker window written in the README
226. IF a request names an absolute path, a `..` segment, NUL, more than 4096 characters or an unknown key THEN the server SHALL answer `400`. An escape SHALL answer `403`, a missing entry `404`, a write to a folder `400`, a body over the limit of door 5 `413`, a save over a binary file `415`.
227. A write SHALL need what the other writes of the REST API need: bearer token when configured, Host rule and Origin rule. It SHALL NOT pass through the approval broker, because it is an act of the user, and no tool SHALL be registered for it.

### E2: Create, rename, delete (P1)

**Acceptance Criteria**

228. WHEN the user chooses New file or New folder THEN a name field SHALL appear inside that folder. Enter SHALL create it, Escape SHALL cancel. A new file SHALL be empty and open in the editor.
229. WHEN the user chooses Rename THEN the name SHALL become a field with the name selected. Enter or leaving the field SHALL rename, Escape SHALL cancel, and an equal name SHALL do nothing. A key of an input method SHALL be ignored.
230. IF a name is empty, `.`, `..` or holds `/`, `\` or NUL THEN the field SHALL say so and the server SHALL answer `400`. IF the name exists THEN the server SHALL answer `409` and change nothing. The root SHALL be neither renamed nor deleted (`400`).
231. WHEN the user chooses Delete THEN a dialog SHALL name the entry and say that it is permanent, and for a folder that everything inside goes with it. Only its Delete button SHALL delete.
232. Renaming or deleting a link SHALL act on the link and not on its target, also for a link to a folder.
233. WHEN the open file, or a folder above it, is renamed THEN the view SHALL follow it and keep the unsaved text. WHEN it is deleted THEN the view SHALL close.

### E3: Upload (P2)

**Acceptance Criteria**

234. WHEN the user uses Upload files, Upload folder or Upload here, or drops files or folders on the tree THEN they SHALL go to the root, to that folder, or for a drop on a file row to its folder. A folder SHALL keep its structure. WHILE files are dragged over the tree it SHALL mark the target. A second upload SHALL wait until the first ends.
235. WHILE an upload runs a panel over the tab SHALL show the target, the count, the present name and Cancel; Escape SHALL cancel and a click outside SHALL not. A cancelled, failed or too large file SHALL leave nothing at its target. The rest SHALL go on after a failure. The result line SHALL stay for a failure and leave after 3500 ms for a success.
236. IF a file exists THEN the server SHALL answer `409` without `replace=true`, and the tab SHALL ask once, with the names, whether to replace, skip or cancel. A file over 134217728 bytes SHALL get `413`. A missing folder of the path SHALL be created.

### V1: Viewers without packages (P2)

**Acceptance Criteria**

237. WHEN an image opens, SVG included, THEN it SHALL show as an image and its markup SHALL never enter the page. WHEN a PDF opens THEN the viewer of the browser SHALL show it in a frame, with a download control. A binary file SHALL show a notice and a download control. IF a file of a viewer is over the download limit (33554432 bytes, `413`) THEN the view SHALL say so and offer Open with default app.
238. WHEN a Markdown file opens THEN the preview SHALL hide a closed YAML block at its start, load images with relative paths from the workspace, open links to workspace files in the view, draw Mermaid blocks, show safe HTML only, and offer a contents list from 3 headings up. It SHALL show the unsaved text.
239. WHEN an HTML file opens THEN it SHALL show in a frame with `sandbox="allow-scripts allow-popups allow-downloads allow-modals"`, never with `allow-same-origin`. Its relative images, styles and scripts SHALL be put into the document by the client, at most 50 files and 5242880 bytes; what does not fit SHALL be named in a line.
240. WHEN a text file over the limit of AC 218 opens THEN the view SHALL load pages as the user scrolls, with Load all up to 50000 rows, and a download control. A `.jsonl` or `.ndjson` file SHALL show one record per line that opens as a tree, and mark the invalid ones.
241. The preview SHALL keep the scroll position of each file while the tab lives, also between Preview and Edit.

### X1: Extras in the settings, and the languages (P2)

**Acceptance Criteria**

242. The Files settings SHALL list the five extras of door 7 with what each one opens, its size, host, licence and state. Nothing SHALL be downloaded before the user asks. Install SHALL show the progress and Cancel; an installed extra SHALL offer Remove.
243. WHEN an extra is installed THEN the server SHALL download each archive of door 7 from its fixed address without following a redirect, compare the SHA-512 of the archive before it opens it, keep only the listed files, and write the marker last. IF the integrity, the size limit (134217728 bytes in total) or the time limit (600000 ms) fails, or the user cancels, THEN nothing SHALL remain and an earlier complete install SHALL stay.
    - an archive with `../x` or a link among its entries -> those entries are ignored, because only listed names are kept
244. IF the caller is not on this machine THEN install, cancel and remove SHALL answer `403` before any lookup. One install SHALL run at a time: the same extra again gets `200` with the state, another one `409`. Nothing SHALL be written in `node_modules`, the repository or a workspace.
245. WHEN a file of an extra is served THEN the server SHALL compare its SHA-256 with the marker. IF it differs THEN it SHALL answer `409`, and the settings SHALL offer to install it again.
246. WHILE `languages` is installed the editor SHALL highlight the 48 kinds registered in `EXTRA_LANGUAGE_FACTORIES` (`ui/helpers/editor-languages.ts`). WHILE it is not, JavaScript and TypeScript SHALL be highlighted and the rest be plain text. Installing it SHALL need no restart. A grammar that fails to load SHALL leave plain text and one log line.
247. The Files settings SHALL also edit the four fields of door 6. An invalid pattern SHALL show the reason beside the field.

### X2: Document viewers (P3)

**Acceptance Criteria**

248. WHILE `word`, `powerpoint` or `sheets` is installed the view SHALL show `.docx`, `.pptx`, and `.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv` files, read-only. Sheets SHALL have a list of their sheets, and show at most 250000 cells with a line when there are more. A `.csv` or `.tsv` file SHALL keep Edit. WHILE it is not installed the view SHALL say which extra opens the file, with a link to the settings and the download control.
249. WHILE `pdf` is installed the view SHALL show the PDF with selectable text, fit to width and zoom from 25% to 400%, and a control to go back to the viewer of the browser.
250. The code of `word`, `powerpoint`, `sheets` and `pdf`, and the document, SHALL run in a frame with `sandbox="allow-scripts"` alone. The page SHALL hand it the code and the bytes by message, and the frame SHALL NOT read the token, the storage or the page. A document that fails or takes more than 30000 ms SHALL show the reason and the download control.

### G1: Git, chat and lines (P3)

**Acceptance Criteria**

251. WHILE the workspace is a git repository and the tab is visible THEN the file rows SHALL show their state each 2500 ms with a letter, a colour and a text for screen readers: untracked, added, modified, renamed, copied, deleted, conflict. Git SHALL run without a shell, with a limit of 10000 ms, and without external diff, text conversion or file system monitor of the repository.
252. WHILE `gitGutter` is on the editor SHALL mark added, changed and removed lines, and pointing at a line SHALL show who changed it last. WHILE `compactFolders` is on a chain of folders with one folder inside each SHALL be one row.
253. WHEN the user selects text in the editor or in the Markdown preview THEN an "Add to conversation" button SHALL put a chip `Quote a.md L12-15` in the composer draft. A click on the chip SHALL reopen the file at those lines and flash them for 2400 ms. Sending SHALL turn it into a fenced block headed `<path>:<first>-<last>` up to 500 characters, and into that heading only above. In the preview the lines are given only when the selection occurs once in the source.
258. Chips SHALL survive a reload, kept on the server per session (door 11), never in browser storage.
254. WHEN the host sends `openRequest` THEN the tab SHALL open the file, in the editor when there is a line, put the line on screen and mark the range for 2000 ms. IF there is unsaved text THEN AC 222 SHALL apply first.

### D1: On by default (P1)

**Acceptance Criteria**

255. WHEN the server starts without a plugin list THEN `@decaf-ts/harness-files` SHALL be enabled. `PLUGINS__DISABLED__N` SHALL turn it off, and an explicit `enabledPlugins` option SHALL replace the whole list.
256. IF the plugin is disabled THEN the tab SHALL list the tree and show files read-only through the core routes, and SHALL hide search, menus that write, uploads, the chat button and git state. The settings SHALL say that the extras need the plugin.
257. The panel SHALL stay in the right panel only. The session tab strip, the chat slot and `WorkspaceService` SHALL NOT change.

## Slices and lanes

K1 comes first and is committed before the two lanes start. After it the lanes touch different files, except the ones listed in `REPORT.md`. The client works against a fake transport until W1.

| Lane | Slice | Content | Checks | Needs |
| --- | --- | --- | --- | --- |
| both | K1 | additive only, so the old tab keeps working: wire types, new transport methods with the default client and the fakes of the specs, extras list, settings fields, patterns, limits, errors | C10, C13 | - |
| both | K2 | additive: quote records and text helpers, `quotes` and `saveQuotes` of the transport (optional), `addQuote` of the chat seam | C78 | K1 |
| backend | B1 | tree route, the search leaves out what the patterns hide, default plugin | C9, C11, C12, C46, C47, C80 | K1 |
| backend | B2 | `ConfinedFiles`, content, pages, save, Host guard | C48, C49, C50, C51, C52, C53 | K1 |
| backend | B3 | create, rename, delete; download through links | C25, C54, C55 | B2 |
| backend | B4 | upload | C56, C57 | B2 |
| backend | B5 | extras: download, proof, files, job, routes | C58, C59 | K1 |
| backend | B6 | moved to the plugin `plugins/git` | - | - |
| backend | B7 | chip store and routes | C79 | K2 |
| client | R1 | components split, tree, header; the search and its rules panel move as they are | C1 to C7, C16, C17, C81 to C83 | K1 |
| client | R2 | menus, pins, chat button, copy | C21, C22, C26, C61 | R1 |
| client | R3 | file view, tree on the right, path field | C30, C31, C32, C62 | R2 |
| client | E1 | editor, save, conflict, drafts | C63, C64, C65 | R3 |
| client | E2 | create, rename, delete in the tree | C66 | E1 |
| client | E3 | upload | C67 | E2 |
| client | V1 | viewers without packages | C68, C69, C70, C71 | E1 |
| client | X1 | extras and fields in the settings, languages | C14, C72, C73 | V1 |
| client | X2 | document frames | C74 | X1 |
| client | G1 | git marks, joined folders, composer chips of a selection and of a row, chip click with flash, open at a line | C15, C75, C76 | V1, K2 |
| both | W1 | deletes `search-rules.ts` and its test, structure, translations, live walk, documents | C33, C42, C44, C45 | all |

R1 to R3 with B1 can be delivered and shown to the owner before the rest.

## Out of scope

| Excluded | Why |
| --- | --- |
| One tab per file, open in a new tab, open to the side | Not offered: our right panel has one Files tab; more tabs change the panel, not the plugin. Files open in place. |
| The switch that turns the workspace fence off (`workspaceFence`) | It would remove the confinement rule. |
| HTML preview without the sandbox (`htmlViewerNoSandbox`, `htmlViewerDefaultUnsafe`) | The page would run with the rights and the token of the harness. |
| SSH host and custom editors by address template | The open-with plugin finds the applications of the machine; an address template would launch what the user typed. |
| `.doc` and `.ppt` | Download only. |
| Editing spreadsheets and documents | Not offered. |
| Icons registered by other plugins, viewer plugins, switches per viewer | A plugin market inside the panel. |
| Files named in the chat that open the panel, "Show in folder" of produced files | Work of the chat. `openRequest` (AC 254) is ready for it: ticket when this ships. |
| The Changes tab (stage, commit, graph) | Another spec: the git plugin. |
| Moving entries between folders, a trash | Not offered. |
| `BUG-22-12-2026-32` in the core routes | Its own bug. The panel stops using them while the plugin is on. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Creating files and folders | In the folder menu, with an inline field | The owner asked for it; the design is ours. | n |
| PDF | The viewer of the browser is built in; the `pdf` extra adds text, width and zoom | The owner lists PDF among the extras; the browser shows it with no package. | n |
| Additions of the delivered tab | Kept: arrow keys, Ctrl+P, mark of the current file, truncated line, tree covering a narrow panel, close control. Dropped: Save as, opener in the header | Kept where the same gesture does not change; dropped where another control does the same thing. The search, its eye, `.gitignore` filter, rules panel and result tree are kept (owner's decision of 2026-12-22). | n |
| Overwriting on upload | Ask first | The rule of the project says to ask. | n |
| Saving over a file that changed | Ask first | Same rule. | n |
| Encoding on save | The one of the file | Same rule. | n |
| Colours and icons of the rows | Our tokens and sprite, with a wider map of types | Our design system wins over coloured artwork. | n |
| Languages | 10 small packages: exact grammars for Markdown, HTML, CSS, PHP and Vue, stream modes for the rest | A grammar per language would be 27 packages. The colours of some languages differ a little. | n |
| Rights of `languages` | It runs in the page, inside the editor, protected by the fixed version and integrity | A grammar works on the state of the editor and cannot live in a frame. | n |
| Row window between the last check and the rename | Accepted, about a millisecond, with saves of one path one at a time | No system call compares and replaces in one step. | n |
| Hard links, owner and extended attributes | A save makes a new file: mode kept, owner when allowed, hard links broken | Editors do the same. | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source: the binding sources are the owner's decisions of 2026-12-22, and nothing here departs from them. Every departure is an `Out of scope` or an
`Assumptions` row, and a flagged decision in `REPORT.md`.

## Sources

- The owner's decisions of 2026-12-22, quoted at the top. Binding.
- `plugins/browser/src/backend/services/BrowserInstallService.ts` and `plugins/browser/src/ui/components/harness-browser-chrome-install/`: the analog of the install job. It checks a version and has no loopback rule; doors 7 and AC 243 to 245 add both.
- `evidence/fd-directory-probe.mjs` and `.txt`: a folder swapped for a link after it was opened does not move the write outside.
- `workdocs/ai/artifacts/BUG-22-12-2026-32-base-workspace-file-readers-escape-works.md`.

## Skills

| Skill | Why it applies |
| --- | --- |
| `harness-ui-components` (repo) | Placement, wiring and names of the new components. |
| `harness-plugin` (repo) | Services, controllers and settings of the plugin. |
| `decaf-angular-component` (repo) | `theme.ts`, `@Dynamic`, `IDecafComponent`. |
| `decaf-angular-styling` (repo) | Tokens and dark pairs, the editor theme included. |
| `decaf-angular-consumer` (repo) | Library components first. |
| `decaf-angular-renderer` (repo) | The settings form stays rendered from its model. |
| `decaf-angular-testing` (repo) | Angular specs. |
| `security-check` (global) | First for B2 to B5: confinement, archives, limits, frames. |
| `angular`, `typescript`, `vitest` (global) | Components, pure helpers, specs. |
| `accessibility-audit`, `frontend-design` (global) | Menus, dialogs, separator, live regions; craft only. |
| `playwright-cli` (global) | The live walk. |
