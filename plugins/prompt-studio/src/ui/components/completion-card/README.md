# Prompt Studio completion card (`ngx-decaf-harness-prompt-studio-completion-card`)

One completion of a prompt: output (or error), model, sent parameters, duration, tokens per second,
tokens in/out, cost and relative time.

## Consumer API

- Inputs: `completion` (`PromptStudioCompletionView`, required), `now` (reference moment in epoch
  milliseconds for the relative time; `0` uses the current time), plus the component contract inputs.
- Outputs: `cancelEvent` with the completion id when Cancel is pressed on a queued or running
  completion.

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

## Contract spec

`completion-card.component.spec.ts` proves C87 and runs axe on the rendered card. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'`.
