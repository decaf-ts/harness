# AGENTS.md - prompt-studio

`@decaf-ts/harness-prompt-studio`: prompts, versions, datasets, completions and evaluators of
Prompt Studio (v2 plugin, id `prompt-studio`).

## Boundaries

- `src/shared/` holds the decorated models, constants, contracts, parameter rules and errors.
- `src/backend/` holds `PromptStudioService` (`harness-prompt-studio`), `PromptRunService`
  (`harness-prompt-studio-runs`), the `prompt-studio` controller, the `PromptStudio` update
  source and the bundle. A backend never imports `@decaf-ts/harness` at runtime.
- `src/ui/` holds the components, the transport (`transport/client.ts`, `PROMPT_STUDIO_TRANSPORT`),
  the formatting helpers, the texts (`i18n/{en,pt}.json`), the testing fake transport and the plugin
  class (`plugin.ts`, shell entry `shell.ts`, `public-api.ts`).
- The page belongs to the application: `src/frontend/src/app/pages/prompt-studio/PromptStudioPage.ts`
  places `DcfHarnessPromptStudioWorkspaceComponent` with `@uislot`; the guard lives in
  `src/frontend/src/app/guards/prompt-studio.guard.ts` and `PLUGIN_PATHS` maps `studio/prompts` to
  `prompt-studio`.
- Every model applies `expose("never")` from the bundle: no generated CRUD route reaches a row.
- A used version never changes: saving text for an owner whose head version has `usedAt` creates
  the next version instead of rewriting it. Removing a variant or block on `PATCH` deletes the
  versions of the dropped variants; deleting a prompt removes those of its current variants,
  completions and evaluators. A blank prompt name answers `400`.
- `GET /prompt-studio/prompts/:id/completions` returns `costs` ({ currency, cost }[]) summed over
  every completion of the prompt, not only the page; an unknown price adds nothing.
- A completion freezes `params` as only the sendable parameters of the chosen model (protocol
  `supportedParameters` plus a stored `reasoningEffort` the model offers); `answeredModel` is the
  model the answer stream reports, else the requested one.
- The run queue resets when the plugin registers; stopping the plugin or server aborts running
  calls and marks live `queued`/`running` completions `interrupted`. With cost collection off the
  completion takes its cost from `CostService.priceFor` and records no cost row.
- The model bar reads model info (`supportedParameters`, `efforts`, `maxTemperature`, `protocol`,
  `priceKnown`, `inputPerMillion`, `outputPerMillion`, `currency`) from
  `GET /prompt-studio/models/info` and never renders a key or address field; the picker is
  `ngx-decaf-harness-chat-model-selector` with the chat favourites. It shows the input and output
  price per 1M tokens or "Price unknown" (never `0`) and hosts `cost-estimate`, whose input tokens
  come from `estimateContent` (4 characters per token) over the active non-muted blocks; without a
  known price it renders nothing.
- A stale `409` save reloads the prompt and keeps only the variants typed since the last save or
  reload; the side menu's selected prompt survives the menu `closeEvent` that precedes `selectEvent`.

