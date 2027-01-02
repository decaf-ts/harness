# Prompt Studio completion card (`ngx-decaf-harness-prompt-studio-completion-card`)

One completion of a prompt in the chosen list mode: Minimal (one line), Details or Details +
Fragments. Details shows output (or error), model, sent parameters, duration, tokens per second,
tokens in/out, cost and relative time, the rating control, the collapse, copy, "Completion prompt",
archive/restore and delete controls, and the frozen fragments trail in Details + Fragments.

## Consumer API

- Inputs: `completion` (`PromptStudioCompletionView`, required), `now` (reference moment in epoch
  milliseconds for the relative time; `0` uses the current time), `mode`
  (`"minimal" | "details" | "details-fragments"`, default `"details"`), `format`
  (`"text" | "markdown"`, default `"text"`), plus the component contract inputs.
- Outputs: `cancelEvent` with the completion id when Cancel is pressed on a queued or running
  completion; `ratedEvent` with the completion the server stored after a rating or a clear;
  `archiveEvent`, `restoreEvent` and `deleteEvent` with the completion id (the workspace owns the
  requests and confirmations).

## Behaviour contracts

- The card edge is the grade colour of the stored rating (`theme.ts` `edge`, light and dark tokens)
  with `border-l-4`; an unrated completion uses `edgeDefault`.
- Collapsing hides the body (output, error and fragments trail) and leaves the footer line; the
  collapse control carries `aria-expanded`.
- Output formats: Text draws the output raw in a `<pre>`; Markdown draws it through
  `ngx-decaf-harness-markdown`; an output that parses as a JSON object or array is drawn as a
  `ngx-decaf-harness-chat-code-block` (`language="json"`, wrapping long lines) in both formats.
- Copy puts the stored output on the clipboard. "Completion prompt" opens
  `ngx-decaf-harness-prompt-studio-prompt-dialog` with the frozen prompt.
- Minimal mode draws `prompt-studio-completion-minimal` (model, one-line output, status, ago) and
  no body or footer.

## Behaviour contracts

- Status is translated from `harness.promptStudio.completion.status.<status>`.
- Cancel is shown only while the completion is `queued` or `running`; a finished one (`done`,
  `failed`, `cancelled`, `interrupted`) has no Cancel button.
- Tokens per second is `outputTokens / (durationMs / 1000)` with one decimal; duration, tokens and
  parameters show "None" when the completion carries none.
- Cost shows the formatted amount in its currency when the completion carries one; a finished
  (`done`) completion without a known price shows "Price unknown"; a queued, running, failed,
  cancelled or interrupted completion without a cost shows "None". "Price unknown" never shows on a
  completion that did not finish.
- Amounts use `formatPromptStudioMoney`: a real non-zero cost never rounds to `$0.00` (a tiny cost
  keeps the digits it needs, e.g. `0.000045` shows `$0.000045`).
- Every translated text and the relative time follow a language change without a reload.
- The completion error is shown without the harness prefixes (`[ConnectionError][503] ...` shows
  the text after the prefixes), through the same cleaner as the other refusals.
- At 390 px the header, rating control, actions and footer wrap inside the card: the model name
  truncates, the rating grade buttons wrap to new rows and the params line keeps a readable width
  (`completion-card` and `rating` hosts are block boxes with `min-width: 0`).

## Contract spec

`completion-card.component.spec.ts` proves C7 (card edge colours), C32 (formats and JSON), C34
(collapse), C43 (copy) and C87 and runs axe on the rendered card. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'`.

## Export action (spec 6)

- Footer icon control `prompt-studio-completion-export` emits `exportEvent` with the completion
  id; the export action inside the completion prompt dialog (`prompt-dialog`) closes the dialog
  and emits the same event. The workspace opens the `export-completions` dialog with that
  `completionId` (C63, proven in the export-completions spec).
