# Prompt Studio completion prompt dialog (`ngx-decaf-harness-prompt-studio-prompt-dialog`)

Dialog opened by "Completion prompt" on a completion card: hash, frozen system and user text,
output, output character and word counts, and the input and output tokens.

## Consumer API

- Inputs: `open` (`model(false)`), `completion` (`PromptStudioCompletionView | null`), plus the
  component contract inputs.
- No outputs; closing sets `open` to `false`.

## Behaviour contracts

- Shows the frozen `sent` system and user text, `hash`, `output` and `usage` of the completion,
  never the live prompt. With no usage stored the token counts show `-`.
- Output character count is `output.length`; word count splits the trimmed output on whitespace.
- System, user and output texts use `ngx-decaf-harness-chat-code-block` with `wrapLines`, so long
  lines wrap and the dialog never scrolls sideways at 390 px.
- Every text (hash, system, user, output) has a copy control that puts that text on the
  clipboard; a browser without the clipboard API still leaves the text on screen.
- Testids: `prompt-studio-prompt-dialog`, `-hash`, `-copy-hash`, `-system-text`,
  `-copy-system`, `-user-text`, `-copy-user`, `-output-text`, `-copy-output`, `-output-chars`,
  `-output-words`, `-input-tokens`, `-output-tokens`, `-close`.

## Contract spec

`prompt-dialog.component.spec.ts` proves C15. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/prompt-dialog/*.spec.ts'`.

## Export the completion (spec 6)

- Output `exportEvent` (`string`, the completion id) and a footer action "Export"
  (`prompt-studio-prompt-dialog-export`). The completion card closes this dialog and forwards the
  id to the workspace, which opens the `export-completions` dialog for that one completion
  (C63, proven in the export-completions spec).
