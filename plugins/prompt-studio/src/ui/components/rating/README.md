# Prompt Studio rating (`ngx-decaf-harness-prompt-studio-rating`)

Four-level rating control of a completion: Great, Good, Neutral and Bad. Each grade is a button
with its colour dot, its icon and its name in text; the name is also its accessible label and
tooltip.

## Consumer API

- Inputs: `completionId` (required), `rating` (`PromptStudioRating | null`, the stored grade),
  `disabled`, plus the component contract inputs.
- Outputs: `ratedEvent` with the completion the server stored after a rating or a clear.

## Behaviour contracts

- Pressing a grade sends `PATCH /prompt-studio/completions/:id { rating }`; pressing the grade
  already set sends `{ rating: null }` and clears it. The pressed marker follows the server
  answer; a refused request keeps the previous grade and shows its message
  (`prompt-studio-rating-error`).
- Grade colours live in `theme.ts`: `PROMPT_STUDIO_RATING_COLORS` (dot), `PROMPT_STUDIO_RATING_EDGES`
  (card edge, light and dark tokens) and `PROMPT_STUDIO_RATING_ICONS` (star, thumb-up, circle,
  thumb-down). The completion card applies the edge colour of its stored grade.
- Labels and tooltips are `harness.promptStudio.rating.<grade>` and
  `harness.promptStudio.rating.rate` ("Rate: Great").

## Do not regress

- Removing the card-edge tokens from either palette fails C7; the card edge is the grade marker,
  not only the pressed button.
- Pressing a grade while a request is in flight is ignored (the buttons disable while busy).

## Contract spec

`rating.component.spec.ts` proves C7. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/rating/*.spec.ts'`.
