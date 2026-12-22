# Amendment 1: file editing and the other missing dsh behaviours

**Status: not approved.** The owner asked for "a parte de edição e outras funcionalidades que nao temos" and "PARIDADE DE
COMPORTAMENTO" on 2026-12-21, but has not seen these criteria. Nothing here is built, and `checks.md` has no
check for it, until the owner approves.

## Problem

`plan.md` brings the files tree, search, menus and a read-only file view. dsh does more with files. The gap table in
`REPORT.md` lists every behaviour; this amendment holds the ones `plan.md` does not cover.

Two dsh sources were read, and they differ on editing:

- Upstream never edits a file. `ui-sidebar-documentpreview/README.md` says "Preview, not editing", and its
  editor is built with `EditorState.readOnly.of(true)` (`src/client/source/editor.ts:75`).
- The owner's build edits. `dsh/src/web-sidebar/extended/client/TextEditor.tsx` is an editable CodeMirror with
  Ctrl/Cmd+S, a dirty dot and draft backup; `EditorHost.tsx` hosts it; `fs.write`, `fs.rename`, `fs.remove`
  and `/sidebar/upload` in `host.ts` write to disk.

So editing follows the owner's build. Who pays today: a user who sees a typo in a file must leave the harness.

When this ships, a file opened in the Files tab can be edited and saved, files can be renamed, deleted and
uploaded, and the viewers show the formats dsh shows.

## Shape

Everything lives in `plugins/files`, on top of the slices of `plan.md`. The editor is the CodeMirror 6 already
installed for `DcfCodeEditorComponent` (`@decaf-ts/for-angular/code-editor`); that component has no language
input, dirty state or save key, so a small harness component wraps CodeMirror directly.

0. The file view asks `GET /workspaces/:id/files/content` (door 1) for the whole text with a version token.
1. Typing marks the file as changed and keeps a draft copy in the browser (door 3).
2. Ctrl/Cmd+S or the save control sends `PUT /workspaces/:id/files/content` (door 1) with the token.
3. The plugin checks the realpath and the token, writes a temporary sibling with the mode of the file and
   renames it into place, then returns the new token.
4. Rename and delete post to the routes of door 2; upload streams the file to the upload route of door 2.
5. Out: the saved file, the renamed, deleted or uploaded entry, and a change frame for its directory.

```mermaid
sequenceDiagram
    participant T as HarnessWorkspaceFilesTab (exists)
    participant E as DcfHarnessFileEditorComponent (new)
    participant C as FilesWorkspaceController (exists after plan.md)
    participant M as FileMutationService (new)
    T->>C: 0. GET files/content
    C-->>E: text, version, encoding, line ending
    E->>E: 1. draft copy in the browser
    E->>C: 2. PUT files/content with version
    C->>M: 3. confine, compare version, write
    M-->>E: new version, or 409
    T->>C: 4. rename, delete, upload
    C->>M: confine and apply
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | The files plugin stops being read-only: it writes, renames, deletes and uploads inside a registered workspace, on a user action only. |
| stored data | Files of the user's workspace. Drafts in browser `localStorage`. No server table. |
| security notes | `plugins/files/AGENTS.md` says the model never receives file content; that stays. It gains a section on user writes. |
| server | Two limits in `src/server/bootstrap.ts` (see door 4). |

```mermaid
erDiagram
    WorkspaceRecord ||--o{ WorkspaceFile : "contains"
    WorkspaceFile ||--o| EditorDraft : "backed up as"
```

New: `EditorDraft`, a browser `localStorage` entry per workspace root and path. One-way constraint: its key and shape
(door 3).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /workspaces/:workspaceId/files/content` | `path` | `{ path, kind, content?, version, encoding?, eol?, size, writable }`, `kind` `text`, `binary` or `too-large` | `200`, `400`, `401`, `403`, `404` | Harness REST clients (bearer token when configured, loopback bind otherwise). An escape gets `403`, a missing entry `404`, a directory `400` |
| `PUT /workspaces/:workspaceId/files/content` | `{ path, content, version }` only | `{ path, version, size }` | `200`, `400`, `401`, `403`, `404`, `409`, `413`, `415` | As above. A changed file gets `409`, one that is not text `415`, one above the limit `413` |
| `POST /workspaces/:workspaceId/files/rename` | `{ path, name }` only | `{ path }` | `200`, `400`, `401`, `403`, `404`, `409` | As above. An existing name gets `409` |
| `POST /workspaces/:workspaceId/files/delete` | `{ path }` only | `{ path }` | `200`, `400`, `401`, `403`, `404` | As above |
| `POST /workspaces/:workspaceId/files/upload` | query `dir`, `path`; raw body `application/octet-stream` | `{ path, size }` | `201`, `400`, `401`, `403`, `404`, `413` | As above |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Whole-file text with a version | `GET`/`PUT /workspaces/:workspaceId/files/content`. `version` is the SHA-256 of the bytes on disk, in hexadecimal. `encoding` is one of dsh `TextEncoding` (`text-encoding.ts`), `eol` is `lf` or `crlf`, and both are read again from disk before a save. | Editing the answer of `files/read`: it stops at 2000 lines and 2000 characters per line and drops the final line break, so saving it would destroy data. A modification time as version: two writes in one tick look equal. |
| 2. Mutation routes | `POST .../files/rename { path, name }`, `POST .../files/delete { path }`, `POST .../files/upload?dir=<rel>&path=<rel>` with the raw bytes. | `DELETE` with a body, and a general move route: dsh renames inside one directory only. |
| 3. Draft storage | `localStorage` key `dcf-harness-workspace-files-draft:<workspace root>::<path>`, value `{ text, savedAt }`; at most 8 drafts, 200000 characters each and 600000 in total, oldest removed first (`editor-draft-backup.ts`). | Drafts on the server: dsh keeps them in the browser. |
| 4. Server limits | The JSON body limit of `src/server/bootstrap.ts` (2 MB) becomes 8 MB for `PUT .../files/content` only, and the JSON-only rule for writes accepts `application/octet-stream` on the upload route only. | Raising the limit for every route. Base64 inside JSON for uploads: a third more bytes and the whole file in memory. |

## Criteria

### E1: Edit and save a text file (P1)

**Acceptance Criteria**

101. WHEN a text file of at most 5 MiB opens THEN the view SHALL load the whole file through `files/content` and show an editor with line numbers, wrapping, undo history and find. A Markdown, HTML or JSONL file SHALL open in its preview with an Edit / Preview switch, and the preview SHALL render the unsaved text.
102. WHEN the user presses Ctrl+S (Cmd+S on macOS) in the editor, or the save control, THEN the text SHALL be saved. There SHALL be no automatic save. The header SHALL show "Unsaved" while the text differs from the last saved one, then "Saving", "Saved" or "Save failed".
103. WHEN a save succeeds THEN the file on disk SHALL hold the new text in the encoding, byte order mark and line ending it had, with its permission bits, and an interrupted save SHALL leave the earlier file whole.
104. IF the bytes on disk no longer match `version` THEN the server SHALL answer `409` and write nothing, and the editor SHALL keep the text and offer "Reload from disk", "Overwrite" and "Cancel". Overwrite SHALL send the version the `409` reported. The harness SHALL NOT overwrite a changed file without that choice.
105. WHEN the open file changes on disk THEN a view without unsaved text SHALL reload it at the same scroll position, and a view with unsaved text SHALL show a notice and keep the text.
106. IF there is unsaved text WHEN the user opens another file in the view, closes it, reloads it, renames or deletes the file, or switches the workspace THEN the component SHALL ask before it discards the text. WHEN the page closes THEN the draft SHALL be kept.
107. WHEN a file with a kept draft that differs from the disk opens THEN the component SHALL offer to restore it; restoring SHALL count as unsaved text and refusing SHALL remove the draft. A successful save SHALL remove the draft.
108. IF the file is binary, above 5 MiB or not writable by the server process THEN the view SHALL be read-only and say why: a binary file with a download control, a file above the limit with the paged view of AC 121.
109. IF a write names a path outside the workspace by realpath, a link that leaves it, a directory, NUL, an absolute path, a `..` segment or an unknown key THEN the server SHALL refuse it with the status of the Surface table and change nothing. Writing through a link inside the workspace SHALL change its target and keep the link.
110. A write SHALL need only what every other write of the REST API needs: the bearer token when configured, the Host rule and the Origin rule. It is an action of the user, so it SHALL NOT go through the approval broker or the tool permission presets, which rule what the agent does. No tool SHALL be registered for it.

### E2: Rename and delete (P1)

**Acceptance Criteria**

111. WHEN the user chooses Rename in the menu of a file or folder THEN its name SHALL become a field with the name selected. Enter SHALL rename, Escape SHALL cancel. IF the name is empty, `.`, `..` or holds `/` or `\` THEN the field SHALL show the reason. IF the name exists THEN the server SHALL answer `409` and change nothing.
112. WHEN the user chooses Delete THEN a confirmation SHALL name the entry and say that the deletion is permanent, and for a folder that everything inside goes with it. Only its confirm control SHALL delete.
113. Renaming or deleting a link SHALL act on the link, not on its target. The workspace root SHALL be neither renamed nor deleted (`400`).
114. WHEN the file on view is renamed THEN the view SHALL follow it to the new path. WHEN it, or a folder above it, is deleted THEN the view SHALL close.

### E3: Upload (P2)

**Acceptance Criteria**

115. The header SHALL have "Upload files" and "Upload folder", and the folder menu "Upload here". WHEN files are dropped on a folder row, a file row or the empty tree THEN they SHALL go to that folder, to the folder of that file or to the root.
116. WHILE an upload runs a panel SHALL show the target, the count, the current name and a cancel control. A cancelled, failed or oversized file SHALL leave nothing at its target. The rest SHALL go on after one failure, and the result SHALL name what failed.
117. A folder SHALL keep its structure. IF a relative path is absolute or holds an empty, `.` or `..` segment THEN the server SHALL answer `400`. A file above 128 MiB SHALL answer `413`. An existing file SHALL be replaced only after the user confirms.

### E4: Viewers without new dependencies (P2)

**Acceptance Criteria**

118. WHEN a code file opens THEN the view SHALL show line numbers, highlighting, a language label, copy, a wrap switch and find with case, word and regular expression options. Languages without an installed grammar SHALL show as plain text.
119. WHEN a file has more than one viewer THEN a control SHALL offer them (preview, code, plain text). SVG SHALL show as an image, and its markup SHALL never enter the page.
120. WHEN a Markdown file opens THEN its front matter SHALL show as a key and value list, images with relative paths SHALL load from the workspace, links to workspace files SHALL open in the view, Mermaid blocks SHALL draw and a document with 3 headings or more SHALL have a table of contents.
121. WHEN a text file above 5 MiB opens THEN the view SHALL load pages of 128 KiB as the user scrolls, offer "Load all" up to 50000 rows and a download. A `.jsonl` file SHALL show one collapsible record per line and mark the invalid ones.
122. WHEN an image opens THEN it SHALL fit the width, with zoom from 25% to 400%, Ctrl+wheel and drag to pan.
123. WHEN an HTML file opens THEN it SHALL show in an iframe with `sandbox="allow-scripts"` and without `allow-same-origin`.
124. The view SHALL keep the scroll position of each file while the component lives, and reload the file on view when it changes on disk (AC 105).

### E5: Tree extras (P3)

**Acceptance Criteria**

125. WHILE the workspace is a git repository file rows SHALL show their state (untracked, added, modified, renamed, deleted, conflict) with a letter and a colour, and a text for screen readers.
126. The header SHALL offer sorting by name or type and "folders first" (on by default). A setting SHALL join a chain of folders that hold a single folder into one row.
127. The menus SHALL add "Copy relative path", and each row an "add to chat" control on hover and focus; a folder SHALL insert `@<path>/`.

### E6: From the file to the chat (P3)

**Acceptance Criteria**

128. WHEN the user selects text in a code or Markdown view THEN a control SHALL add it to the chat with the path and line range.
129. WHEN the user drags an image from the view to the composer THEN the original file SHALL be attached.
130. WHEN the chat names a file and line THEN opening it SHALL show the file at that line and mark it for 2 seconds.

### E7: Git marks in the editor (P3)

**Acceptance Criteria**

131. WHILE the setting is on the editor gutter SHALL mark added, changed and removed lines, and pointing at a line SHALL show who changed it last.

### H1: PDF viewer (P2, own approval)

**Acceptance Criteria**

132. WHEN a PDF opens THEN the view SHALL show its pages with selectable text, fit width and zoom from 25% to 400%.

### H2: Spreadsheet viewer (P3, own approval)

**Acceptance Criteria**

133. WHEN an `.xlsx`, `.xls`, `.csv` or `.tsv` file of at most 16 MiB and 250000 cells opens THEN the view SHALL show its sheets read-only, with cell selection, copy and the formula of the cell.

### H3: Word and PowerPoint viewer (P3, own approval)

**Acceptance Criteria**

134. WHEN a `.doc`, `.docx`, `.ppt` or `.pptx` file opens THEN the view SHALL show it converted to PDF, or say what is missing on this machine.

### H4: More highlighting languages (P3, own approval)

**Acceptance Criteria**

135. The editor SHALL highlight the languages of the owner's build (`dsh/src/web-sidebar/extended/client/lang.ts`).

## New dependencies

Sizes are the unpacked npm packages on 2026-12-21, not the bytes the browser downloads. All would load on first use.

| Slice | Package | Size | Licence | Note |
| --- | --- | --- | --- | --- |
| H1 | `pdfjs-dist` 6.3.289 | 34.8 MB | Apache-2.0 | What upstream uses. Without it: the owner's build shows the PDF in an iframe with the viewer of the browser, no package, no zoom control of ours |
| H2 | `exceljs` 4.4.0 | 21.8 MB | MIT | `.xlsx`; dsh patches it |
| H2 | `@fortune-sheet/react` 1.0.4 | 8.2 MB | MIT | A React grid, dsh patches it. In Angular it would bring React with it; a grid of ours is the alternative |
| H2 | `@fortune-sheet/core` 1.0.4 | 6.8 MB | MIT | As above |
| H2 | `papaparse` 5.7.0 | 0.27 MB | MIT | `.csv`, `.tsv` |
| H2 | `xlsx` 0.20.3 (SheetJS, from its own site) | not measured | Apache-2.0 | `.xls`; not on npm in this version |
| H3 | none | - | - | `plugins/office` already converts to PDF in a sandbox. Needs H1 to show it |
| H4 | `@codemirror/lang-*` (about 14 packages) and `@codemirror/legacy-modes` | 0.01 to 0.08 MB each measured, 2.0 MB | MIT | JavaScript and TypeScript are installed today |
| E4 | none | - | - | Mermaid is loaded by `genui-asset-loader.service.ts` as an asset; front matter needs `yaml` 2.9.1 (ISC), installed today as a transitive package, so it becomes a direct one |

## Out of scope

| Excluded | Why |
| --- | --- |
| Creating an empty file or folder, moving between folders, copy and paste of files | Neither dsh source has it. |
| Automatic save | Neither dsh source has it. |
| Open to the side, open in a new tab, open in float | They depend on the pane layout of dsh. Our right panel has one Files tab. |
| Save as dialog of the operating system, reveal after a download | Desktop shell only. The browser part is in `plan.md` AC 20. |
| Pinning applications in the menu, SSH targets, the workspace fence switch, exclusion patterns of the tree | Settings of the owner's build for its own shell. Turning the fence off would remove the realpath confinement. |
| Unsafe HTML preview (sandbox off) | It would run the page with the rights of the harness. |
| Compaction summary tab | It shows a chat event, not a file. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Which dsh to follow for editing | The owner's build | Upstream does not edit. | n |
| Size limit for editing | 5 MiB (`editor-limits.ts`) | Same as dsh; it needs door 4. Without door 4 the limit would be about 1.5 MB. | n |
| Uploading over an existing file | Ask first | dsh replaces without asking. | n |
| Deleting | Permanent, after a confirmation | Same as dsh, which has no trash. | n |

**Open questions:**

1. `blocks` - Approve E1, E2 and E3, which write to disk.
2. `open` - Approve E4 to E7. Recommended order: E4, E5, E6, E7.
3. `blocks` - Accept or refuse each dependency of H1, H2 and H4. Recommended: H1 with `pdfjs-dist`, H3 on top
   of it, H4 yes, and H2 only `.csv` and `.tsv` with `papaparse` until someone needs `.xlsx`.

## Differences from the source

None - the product matches the source: no binding source exists beyond the owner's words quoted above. Three
departures from the owner's build are deliberate and need the owner's word with the approval:

- `fs.write` there replaces a file that changed on disk without a warning; AC 104 refuses.
- `fs.write` there always saves UTF-8 as typed, although `text-encoding.ts` has the helpers to keep the format; AC 103 keeps it.
- Its temporary file gets default permission bits; AC 103 keeps those of the file.

## Sources

- The owner's words quoted at the top. Reference until the owner approves this text.
- `/home/demerson/development/saaskit/harness/dsh/src/web-sidebar/extended/`: `client/TextEditor.tsx`, `client/EditorHost.tsx`,
  `client/editor-draft-backup.ts`, `client/FileTree.tsx`, `client/TreePanel.tsx`, `client/LargeFileView.tsx`, `client/upload.ts`,
  `client/builtins/viewers.tsx`, `editor-limits.ts`, `text-encoding.ts`, `host.ts` (`fs.write`, `fs.rename`, `fs.remove`,
  `/sidebar/upload`), `utils/fs-operations.ts`, `utils/path-security.ts`. Read-only reference.
- `upstream/packages/client/ui-sidebar-documentpreview/README.md`, `ui-file-drag/README.md`, `ui-file-actions/README.md`. Read-only
  reference.
- Harness limits read: `src/server/bootstrap.ts` (`useBodyParser`, JSON-only writes), `src/plugins/PluginHttpRegistry.ts`
  (`MAX_PLUGIN_BODY_BYTES`, 100 KB for routes mounted at runtime), `src/core/tools/FileSystemService.ts`.

## Skills

The list of `plan.md` applies, with `security-check` first for E1 to E3.
