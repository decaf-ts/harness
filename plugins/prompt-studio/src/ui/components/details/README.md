# Prompt Studio details (`ngx-decaf-harness-prompt-studio-details`)

The Details tab of a prompt: "Created on", "Total completions", "Inference cost" per currency and
the editable "Description / Notes".

## Consumer API

- Inputs: `prompt` (`PromptStudioPromptView | null`), `totalCompletions` (default `0`), `costs`
  (`PromptStudioCost[]`: `{ currency, amount }`), `completions` (loaded `PromptStudioCompletionView[]`,
  read for the unpriced count), plus the component contract inputs.
- Output: `notesEvent` `{ notes }` — the person pressed "Save notes".

## Behaviour contracts

- The notes draft is reset only when the prompt id changes; a reload of the same prompt keeps what
  the person typed.
- Cost shows one formatted amount per currency (`formatPromptStudioMoney`, same precision as the
  card and the estimate; a non-zero cost never shows as `$0.00`).
- The tab counts the loaded completions that finished (`status: "done"`) without a known price:
  with any it shows "1 completion has no known price" or "N completions have no known price",
  beside the known sums or instead of "No cost yet". "No cost yet" shows only when there is no
  cost and no unpriced completion.
- Gotcha: `costs` is summed by the server over every completion of the prompt, while the unpriced
  count reads the loaded page rows; with more pages than one, the count covers the loaded page
  only until the shared page contract carries a server-counted total.
- Texts and the date follow a language change.
- The tab only emits the notes; the owner sends the PATCH.

## Contract spec

`details.component.spec.ts` proves C78. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/details/*.spec.ts'`.
