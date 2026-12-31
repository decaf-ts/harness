# DcfHarnessFileEditorComponent

`ngx-decaf-harness-file-editor`: the editor of one workspace file.

Inputs: `workspaceId`, `path`, `root` (keys the draft), `file` (`content`, `version`, `writable`),
`hideSave` (leaves the save button out of the bar; Ctrl+S still saves).
Public: `dirty()`, `save()`, `confirmDiscard()`.

CodeMirror is built in the shared `ngx-decaf-harness-text-editor` of the core plugin; this editor
adds the file's line numbers, height `fill`, the path as accessible name and the undoable `setText`.
Confirmations are `presentModalConfirm`.

Unsaved text stays with its file in the memory of the page (`helpers/buffers.ts`), keyed by
`<root>::<path>`, with cursor and undo history: a change of tab, session, workspace or route loses
nothing, and the browser warns before the page goes. The files setting `askUnsaved` (off by default)
decides whether closing or leaving asks to discard. A save refused with `409` asks before overwriting;
one refused with `404` creates the file and its folders again.
Reload always asks when the text is unsaved, then shows the disk.
