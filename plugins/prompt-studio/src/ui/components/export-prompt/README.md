# Prompt Studio export prompt dialog (`ngx-decaf-harness-prompt-studio-export-prompt`)

Dialog that exports one prompt as TXT, CSV, XLSX or JSON and asks how variables are displayed.

## Consumer API

- Inputs: `open` (`model`, two-way), `promptId` (string), plus the component contract inputs.
- Output: `exportedEvent` with `{ format, variables }` after the file was downloaded.
- Uses `PROMPT_STUDIO_TRANSPORT.exportPrompt(promptId, { format, variables })` and saves the
  answered file through `promptStudioDownloadFile` (`helpers/download.ts`).

## Behaviour contracts

- Asks "How to display variables?" with "Value" and "Name" (`variables` modes `value | name`);
  offers `txt`, `csv`, `xlsx` and `json`; each choice is a button with `aria-pressed`.
- Submitting sends the chosen format and variables mode, downloads the file and closes the
  dialog; a refusal keeps the dialog open and shows `prompt-studio-export-prompt-error`.
- Opened from Preview (`prompt-studio-preview-export` in the preview footer) and from the
  completions actions of the workspace (`prompt-studio-export-prompt-open`). Preview closes
  itself before opening the dialog.

## Gotchas (do not regress)

- `aria-pressed` lives on the inner `button` of `ngx-decaf-button`, not on the host element.

## Contract spec

`export-prompt.component.spec.ts` proves C60 (dialog controls, Preview entry point and the
workspace completions action). Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/export-prompt/*.spec.ts'`.
