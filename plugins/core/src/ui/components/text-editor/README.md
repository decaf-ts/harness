# DcfHarnessTextEditorComponent

`ngx-decaf-harness-text-editor`: the shared text editor of the harness, used by the Files editor and
by the Markdown fields of the Agents screens.

Inputs: `value` (`valueChange`), `disabled`, `readOnly`, `path`, `language`, `label`, `required`,
`placeholder`, `error`, `help`, `height` (`sm | md | lg | xl | fill`), `resizable`, `lineNumbers`,
`wrap`, `previewable`, `mode` (`edit | preview`), `previewTemplate`, `leading`.
Outputs: `valueChange`, `save` (Mod-s), `selectEvent`.

CodeMirror loads on demand (`editor-setup.ts`). Grammars beyond JavaScript and TypeScript come from
`HARNESS_EDITOR_LANGUAGES`, answered by the files plugin with its `languages` extra; without it the
text stays plain. The Markdown preview uses `ngx-decaf-harness-markdown`.

Public methods: `setText`, `reveal`, `scrollTop`, `setScrollTop`, `previewScrollTop`,
`setPreviewScrollTop`, `snapshot`, `focus`, `hasEditor`.
