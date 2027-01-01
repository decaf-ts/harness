# Prompt Studio model bar (`ngx-decaf-harness-prompt-studio-model-bar`)

Model picker and parameter chips of a prompt. Offers the models of `GET /ai/providers` through the
library `ngx-decaf-harness-chat-model-selector` in its `panel` variant, with the favourites of the
chat (`DcfHarnessChatModelFavoritesService`, `localStorage` key `dcf-harness.chat.model-favorites`).
No form field for a key, address or URL exists here.

## Consumer API

- Inputs: `provider`, `model`, `params` (`PromptStudioParams`), `messages`, `texts` and
  `variables` (for the input estimate of the cost estimate), plus the component contract inputs.
- Outputs: `modelChange` `{ provider, model }`, `paramsChange` `PromptStudioParams`.
- Public computed for the owner and specs: `chatModels`, `effectiveParams`, `notSent`.

## Behaviour contracts

- Providers whose descriptor carries `ownTools: true` (CLI providers) are left out of the picker.
- Parameters: universal chips (`maxTokens`, `temperature`, `topP`, `stop`, `reasoningEffort` only
  when the model has efforts) and protocol-limited chips (`frequencyPenalty`, `presencePenalty`,
  `seed`, `webSearch`, `jsonMode`) only while `supportedParameters` of the model info names them.
- Ranges and defaults: temperature `0` to `2` (`0` to `1` on `anthropic-messages`, from
  `maxTemperature`, clamped on edit), top P `0` to `1`, penalties `-2` to `2`, seed `0+`, stop
  sequences one per line up to 4.
- JSON mode on shows the notice that some APIs require the word "json" in the prompt.
- The price row shows the input and output price per 1M tokens from the model info, formatted with
  the currency, or "Price unknown" when `priceKnown` is not true or a price is missing; an unknown
  price is never shown as `0`. The row also holds `ngx-decaf-harness-prompt-studio-cost-estimate`
  (see `../cost-estimate/README.md`) with the text of the active, non-muted blocks and the
  `maxTokens` of the stored params.
- The selector receives a `theme` override for `panelPopover` so the panel opens downward; the
  chat composer default opens upward and would clip at the top of the Prompt Studio page.
- **Do not regress:** a stored parameter the chosen model does not take stays in the input, is
  listed as not sent, and `effectiveParams` omits it from the request. That includes a stored
  `reasoningEffort` the chosen model does not offer (`info.efforts` lacks it): it shows in the
  not-sent row and is left out of `effectiveParams`. `paramsChange` starts from the full stored
  `params` so editing another parameter keeps the untaken stored value in the patch.
- The parameter panel closes on Escape and on a click outside the model bar; a click inside the
  panel keeps it open.
- The chat model selector is mounted with `[showPanelSettings]="false"`: the picker shows models
  only, never the Effort, Fast mode or Auto-compact rows the model bar does not bind.
- Translated texts (`chips`, open parameter texts, price texts) follow a language change.
- The parameter panel is a `role="group"` popover with an id referenced by `aria-controls` of the
  chip: never `role="menu"` (axe `aria-required-children` failure with inputs inside).
- `modelInfo` carries `protocol` and `maxTemperature` (optional fields added to the shared contract
  and answered by `PromptStudioService.modelInfo`).

## Contract spec

`model-bar.component.spec.ts` proves C81–C86 and C90. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`.
