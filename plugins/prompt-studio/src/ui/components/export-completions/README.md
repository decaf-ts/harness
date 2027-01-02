# Prompt Studio export completions dialog (`ngx-decaf-harness-prompt-studio-export-completions`)

Dialog that exports the selected completions (or one completion) as CSV, XLSX or JSON with the
chosen include columns.

## Consumer API

- Inputs: `open` (`model`, two-way), `promptId` (string), `filters`
  (`PromptStudioCompletionFilters | undefined`, the active list filters), `completionId`
  (`string | null`, one completion instead of the filtered list), plus the component contract
  inputs.
- Output: `exportedEvent` with the sent `PromptStudioCompletionsExportQuery`.
- Uses `PROMPT_STUDIO_TRANSPORT.exportCompletions(promptId, query)` and saves the answered file
  through `promptStudioDownloadFile`.

## Behaviour contracts

- Offers "Apply search and filters", "Include info", "Include ratings", "Include model
  settings", "Include prompts" and `csv`, `xlsx` and `json` (buttons with `aria-pressed`).
- Without an active search or filter (`filters` absent or empty: no search, no ref, no grade, not
  archived) the dialog says "No search or filters active..." and disables "Apply search and
  filters".
- The filters travel in the query only when "Apply search and filters" is checked; the flags
  travel always. A `completionId` travels whenever the dialog was opened for one completion and
  a note (`prompt-studio-export-completions-single`) says only that completion is exported.
- Opened from the workspace completions actions (`prompt-studio-export-completions-open`), from
  the export action of a completion card (`prompt-studio-completion-export`) and from the export
  action inside its completion dialog (`prompt-studio-prompt-dialog-export`), both passing the
  completion id.

## Gotchas (do not regress)

- Opening the dialog resets "Apply search and filters" and the error; the include flags and
  format stay as chosen in this component instance.

## Contract spec

`export-completions.component.spec.ts` proves C61, C62 and C63. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/export-completions/*.spec.ts'`.
