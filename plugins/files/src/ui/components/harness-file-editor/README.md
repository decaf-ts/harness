# DcfHarnessFileEditorComponent

`ngx-decaf-harness-file-editor`: the editor of one workspace file.

Inputs: `workspaceId`, `path`, `root` (keys the draft), `file` (`content`, `version`, `writable`).
Public: `dirty()`, `save()`, `confirmDiscard()`.

`DcfCodeEditorComponent` of `@decaf-ts/for-angular` takes no extensions (no wrapping, search,
save key or line marks) and keeps its view private, so the view is built in
`helpers/editor-setup.ts` from the same packages. Confirmations are `presentModalConfirm`.

Unsaved text stays with its file in the memory of the page (`helpers/file-buffers.ts`), keyed by
`<root>::<path>`, with cursor and undo history: a change of tab, session, workspace or route loses
nothing, and the browser warns before the page goes. The files setting `askUnsaved` (off by default)
decides whether closing or leaving asks to discard. A save refused with `409` asks before overwriting;
one refused with `404` creates the file and its folders again.
Reload always asks when the text is unsaved, then shows the disk.
