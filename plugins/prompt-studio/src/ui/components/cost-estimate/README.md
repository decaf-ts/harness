# Prompt Studio cost estimate (`ngx-decaf-harness-prompt-studio-cost-estimate`)

Estimated cost per completion of the open prompt: the trigger shows the range and opening it
shows the breakdown in the shared `ngx-decaf-harness-modal` over a `ngx-decaf-card`.

## Consumer API

- Inputs: `info` (`PromptStudioModelInfo | null`, the answer of `GET /prompt-studio/models/info`),
  `text` (the composed prompt text), `maxTokens` (token limit of the completion, optional), plus the
  component contract inputs.
- Public computed for the owner and specs: `inputTokens`, `estimate`.

## Behaviour contracts

- Input tokens are `estimateContent(text)` of `@decaf-ts/harness/shared`: 4 characters per token.
- The price comes from `info`; when `priceKnown` is not true or a price is not a finite number of 0
  or more, the component renders nothing.
- The range runs from the input estimate times the input price plus 1 output token to the input
  estimate times the input price plus `maxTokens` times the output price (per 1M tokens). With no
  token limit it shows only the lower bound.
- Amounts use `formatPromptStudioEstimate`, the same precision and the same `formatPromptStudioMoney`
  formatter as the card, the Details tab and the model bar prices: a real non-zero amount never
  renders as `0`, it keeps the fractional digits it needs (up to 12), and the text follows the active
  UI language (`US$ 0,000024` in Portuguese, `$0.000024` in English).
- Opening the breakdown shows the context cost (input tokens times input price), the minimum total
  and the maximum total (when a token limit is set), each with its amount and detail, and the notes
  that tokens are estimated at 4 characters each and that prices may be out of date.

## Gotchas

- **Do not regress:** with `priceKnown: false` the host renders no trigger, no badge and no number;
  the model bar shows "Price unknown" for that case instead.

## Contract spec

`cost-estimate.component.spec.ts` proves C91–C93. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/cost-estimate/*.spec.ts'`.
