# Prompt Studio preview (`ngx-decaf-harness-prompt-studio-preview`)

Preview dialog of the prompt: the SHA-256 hash and the composed system and user text, each with a
copy control. The system and user text wrap long lines, keeping line breaks and breaking long
unbroken strings, with no sideways scroll.

## Consumer API

- Inputs: `open` (`model`, two-way), `prompt`, `texts` (draft by variant id), `projectVariables`,
  plus the component contract inputs.
- Output: `copyEvent` (`"hash" | "system" | "user"`).

## Behaviour contracts

- Composes with the shared `composePrompt` and `versionsFromTexts`: the same function Generate uses
  on the server, so both report the same composed text and hash for the same prompt. The hash is
  the SHA-256 of the JSON of `sent`.
- Copy controls: `prompt-studio-preview-copy-hash`, `-copy-system`, `-copy-user`.

## Contract spec

`preview.component.spec.ts` proves C46 and C47. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/preview/*.spec.ts'`.

- Data blocks (spec 3): `datasets` (`PromptStudioDatasetView[]`) and `dataTexts` (drafts by item
  id) let `composePrompt` wrap the latest item text with the dataset prefix and suffix literally,
  without scanning `{{name}}` inside the item; a missing dataset/item composes empty.

## Export prompt (spec 6)

- The modal footer offers "Export prompt" (`prompt-studio-preview-export`), which closes Preview
  and opens the `export-prompt` dialog (`ngx-decaf-harness-prompt-studio-export-prompt`) for the
  prompt shown. Proof: C60 in the export-prompt spec.
