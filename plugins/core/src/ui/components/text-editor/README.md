# DcfHarnessTextEditorComponent

`ngx-decaf-harness-text-editor`: the shared text editor of the harness, used by the Files editor and
by the Markdown fields of the Agents screens.

Inputs: `value` (`valueChange`), `disabled`, `readOnly`, `path`, `language`, `extensions`, `label`,
`required`, `placeholder`, `error`, `help`, `height` (`xs | sm | md | lg | xl | fill`), `resizable`,
`lineNumbers`, `wrap`, `previewable`, `mode` (`edit | preview`), `previewTemplate`, `leading`, `state`,
`ariaLabel`, `documentId`.

`extensions` takes extra CodeMirror extensions (decorations, keymaps, autocomplete) and passes them to
`createTextEditor` beside the language extensions. They are read once, when the editor mounts: a
caller that changes what they draw updates them from inside the extension itself. With no
`extensions` input the editor is unchanged.
Outputs: `valueChange`, `save` (Mod-s), `selectEvent`, `blurEvent`.

A value that arrives from outside, or a new `documentId` (agent id, place id), always starts a new
CodeMirror state with no undo history, also when the two documents hold the same text, so text typed
for one agent or place never returns with Ctrl+Z in another. A value that changes while CodeMirror
loads is applied once the view exists, with the current read-only state and palette. Before the view
is destroyed the component keeps its snapshot (document, cursor, undo history) and scroll for its
owner.

CodeMirror loads on demand (`editor-setup.ts`). Grammars beyond JavaScript and TypeScript come from
`HARNESS_EDITOR_LANGUAGES`, answered by the files plugin with its `languages` extra; without it the
text stays plain. The Markdown preview uses `ngx-decaf-harness-markdown`.

Public methods: `setText` (undoable, for the Files editor), `reveal`, `scrollTop`, `setScrollTop`,
`previewScrollTop`, `setPreviewScrollTop`, `snapshot`, `focus`, `hasEditor`.
