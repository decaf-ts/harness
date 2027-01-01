# Prompt Studio details (`ngx-decaf-harness-prompt-studio-details`)

The Details tab of a prompt: "Created on", "Total completions", "Inference cost" per currency and
the editable "Description / Notes".

## Consumer API

- Inputs: `prompt` (`PromptStudioPromptView | null`), `totalCompletions` (default `0`), `costs`
  (`PromptStudioCost[]`: `{ currency, amount }`), plus the component contract inputs.
- Output: `notesEvent` `{ notes }` — the person pressed "Save notes".

## Behaviour contracts

- The notes draft is reset only when the prompt id changes; a reload of the same prompt keeps what
  the person typed.
- Cost shows one formatted amount per currency (`formatPromptStudioMoney`), or "No cost yet".
- The tab only emits the notes; the owner sends the PATCH.

## Contract spec

`details.component.spec.ts` proves C78. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/details/*.spec.ts'`.
