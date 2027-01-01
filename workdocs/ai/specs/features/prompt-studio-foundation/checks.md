# Prompt Studio 1: foundation checks

Build: `npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run build:plugins`; `npx eslint src plugins harness-plugin-sdk desktop/server`; `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`
Run core-llm: `npx vitest run tests/unit/core/llm/llm-request-parameters.test.ts --reporter=verbose`
Run core-gate: `npx vitest run tests/unit/core/llm/llm-call-gate.test.ts --reporter=verbose`
Run providers-params: `npx vitest run plugins/providers/tests/unit/supported-parameters.test.ts --reporter=verbose`
Run anthropic-json: `npx vitest run plugins/providers/tests/unit/anthropic-json.test.ts --reporter=verbose`
Run ps-models: `npx vitest run plugins/prompt-studio/tests/unit/models.test.ts --reporter=verbose`
Run ps-api: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-api.test.ts --reporter=verbose`
Run ps-run: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-run.test.ts --reporter=verbose`
Run ps-queue: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-queue.test.ts --reporter=verbose`
Run ps-restart: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-restart.test.ts --reporter=verbose`
Run ps-updates: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-updates.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/prompt-studio-foundation/plan.md`

Each test title starts with its check id in brackets (`[C1] ...`); the proof line is that mark. The
frontend runner takes only include globs, so those proofs are judged by exit code. The backend tests
boot the real server and speak HTTP to it; no route guard is tested by calling it by hand. Price is
not implemented in this spec: price and estimate checks read only the existing `CostService.priceFor`.
The Promptmetheus captures are functional reference only (AD-206); no check compares a screenshot.
97 checks in 6 slices · 4 one-way doors · 0 open.

## Checks

### S1 - Core: request parameters, adapters, call gate, Anthropic JSON

**C1** - `LlmRequest` accepts `responseFormat` (`"json"` only), `webSearch` (`contextSize` `low`/`medium`/`high`), `seed`, `frequencyPenalty` and `presencePenalty`; `buildOpenAiRequestBody` writes `response_format: { type: "json_object" }`, `seed`, `frequency_penalty` and `presence_penalty` when set and omits all four when absent (door 3)
Proof: run core-llm | ✓ [C1]

**C2** - `openai-completions` takes `responseFormat`, `seed`, `frequencyPenalty` and `presencePenalty` and not `webSearch`: `supportedParameters(model)` answers exactly those four, the request body carries the wire fields, and a parameter it does not take is omitted (door 3)
Proof: run providers-params | ✓ [C2]

**C3** - `openai-responses` takes `responseFormat` (`text.format` json) and `webSearch` (tool `openai.tools.webSearch` with `searchContextSize`), not `seed`, `frequencyPenalty` or `presencePenalty`: `supportedParameters(model)` answers exactly `responseFormat` and `webSearch`; the other three are omitted from the request body and a `webSearch` with no `contextSize` sends the tool with no size (door 3)
Proof: run providers-params | ✓ [C3]

**C4** - `anthropic-messages` takes `responseFormat` (the mechanism of C6) and `webSearch` (tool `webSearch_20250305`, on or off, no size), not `seed`, `frequencyPenalty` or `presencePenalty`: `supportedParameters(model)` answers exactly `responseFormat` and `webSearch`; the other three are omitted from the request body (door 3)
Proof: run providers-params | ✓ [C4]

**C5** - `google-generative-ai` takes `responseFormat` (`generationConfig.responseMimeType` `"application/json"`), `webSearch` (tool `googleSearch`, on or off, no size), `seed` and both penalties in `generationConfig`; on a model whose capability lacks penalties `supportedParameters(model)` omits `frequencyPenalty` and `presencePenalty` and the request omits them (door 3)
Proof: run providers-params | ✓ [C5]

**C6** - JSON mode on `anthropic-messages` asks the model for JSON output through the mechanism the installed `@ai-sdk/anthropic` honors: a probe asserts the installed SDK ignores a `responseFormat` with no schema, and with the adapter's open-object schema the captured wire body carries the JSON directive the SDK emits (forced `json` tool with `tool_choice`, or `output_config.format.type: "json_schema"`) and the completion output is the JSON text answered by the fake Anthropic server (AC 38)
Proof: run anthropic-json | ✓ [C6]

**C7** - `LlmCallGate` (`harness-llm-call-gate`) has `use(check)` returning a disposer and `check({ projectId, provider, runId })`; the server start registers the paused-project check and the budget check there: a paused project, an archived project and a budget stop each answer a stop with a reason, a budget that only asks answers asking, with every check passing it answers `undefined`, and disposing a check removes it (door 4)
Proof: run core-gate | ✓ [C7]

**C8** - A gate check that throws is logged as a warning and `check` answers `undefined` so the call goes on, as `useCallGate` does for workflows (AC 23)
Proof: run core-gate | ✓ [C8]

### S2 - Plugin backend: models, routes, run service, version queue, restart, update source

**C9** - The bundle registers services `harness-prompt-studio` and `harness-prompt-studio-runs` and controller `prompt-studio`; the seven `@table` models (`harness_prompt_studio_projects`, `harness_prompt_studio_prompts`, `harness_prompt_studio_datasets`, `harness_prompt_studio_items`, `harness_prompt_studio_versions`, `harness_prompt_studio_completions`, `harness_prompt_studio_evaluators`) round-trip every stored field through the fs adapter, and every generated CRUD route for each table answers `404` (bundle applies `expose("never")`, door 1, door 2)
Proof: run ps-models | ✓ [C9]

**C10** - `projectId` is required on prompt, dataset and completion: creating any of the three without it is refused and stores no row (door 2)
Proof: run ps-models | ✓ [C10]

**C11** - A version's `body` never changes once `usedAt` is set: saving text for a variant whose head version has `usedAt` creates version `number + 1` and leaves the used version's body unchanged; an unused head is updated in place (door 2, AC 32)
Proof: run ps-models | ✓ [C11]

**C12** - Every Prompt Studio route answers `401` with no session: `GET /prompt-studio/projects/:projectId/prompts`, `POST /prompt-studio/projects/:projectId/prompts`, `GET /prompt-studio/projects/:projectId/datasets`, `GET /prompt-studio/prompts/:id`, `PATCH /prompt-studio/prompts/:id`, `POST /prompt-studio/prompts/:id/duplicate`, `DELETE /prompt-studio/prompts/:id`, `POST /prompt-studio/prompts/:id/completions`, `GET /prompt-studio/prompts/:id/completions`, `POST /prompt-studio/completions/:id/cancel`, `GET /prompt-studio/models/info` (Surface, authorization)
Proof: run ps-api | ✓ [C12]

**C13** - Every route of C12 answers `403` to an admitted `limited` remote device (Surface, authorization)
Proof: run ps-api | ✓ [C13]

**C14** - `GET /prompt-studio/projects/:projectId/prompts` answers `200` with the prompts of the project, each carrying its count of completions, and `200` with `[]` when the project has none (AC 4, AC 10)
Proof: run ps-api | ✓ [C14]

**C15** - `GET /prompt-studio/projects/:projectId/prompts` answers `404` for an unknown project (Surface)
Proof: run ps-api | ✓ [C15]

**C16** - `GET /prompt-studio/projects/:projectId/datasets` answers `200` with the datasets of the project, each carrying its count of items, and `200` with `[]` when the project has none (AC 4)
Proof: run ps-api | ✓ [C16]

**C17** - `GET /prompt-studio/projects/:projectId/datasets` answers `404` for an unknown project (Surface)
Proof: run ps-api | ✓ [C17]

**C18** - `POST /prompt-studio/projects/:projectId/prompts` answers `201` with a prompt whose name is generated when absent, holding an empty system message and a user message with one empty text block, `revision: 1`, stored under the project of the path (AC 6, door 2)
Proof: run ps-api | ✓ [C18]

**C19** - `POST /prompt-studio/projects/:projectId/prompts` answers `400` and stores nothing for a `name` that is not a string or is longer than 200 characters (Surface)
Proof: run ps-api | ✓ [C19]

**C20** - `POST /prompt-studio/projects/:projectId/prompts` answers `404` for an unknown project (Surface)
Proof: run ps-api | ✓ [C20]

**C21** - `POST /prompt-studio/projects/:projectId/prompts` answers `409` when another prompt of the project already has that name ignoring case, and two creations with no name get different generated names (Surface)
Proof: run ps-api | ✓ [C21]

**C22** - `GET /prompt-studio/prompts/:id` answers `200` with the prompt and the latest text of each variant (Surface)
Proof: run ps-api | ✓ [C22]

**C23** - `GET /prompt-studio/prompts/:id` answers `404` for an unknown id (Surface)
Proof: run ps-api | ✓ [C23]

**C24** - `PATCH /prompt-studio/prompts/:id` with the current `revision` stores the given `name`, `notes`, `provider`, `model`, `params`, `messages` or `texts`, answers `200` with `revision + 1`, and stores no other field (Surface)
Proof: run ps-api | ✓ [C24]

**C25** - `PATCH /prompt-studio/prompts/:id` answers `400` and stores nothing for a missing or non-integer `revision`, a non-string `notes`, or a `name` longer than 200 characters (Surface)
Proof: run ps-api | ✓ [C25]

**C26** - `PATCH /prompt-studio/prompts/:id` answers `404` for an unknown id (Surface)
Proof: run ps-api | ✓ [C26]

**C27** - `PATCH /prompt-studio/prompts/:id` answers `409` for a `revision` older than the stored one, leaving the stored prompt unchanged, and for a `name` another prompt of the project already has ignoring case (AC 11, Surface)
Proof: run ps-api | ✓ [C27]

**C28** - `PATCH /prompt-studio/prompts/:id` answers `422` naming the parameter and stores nothing for a parameter the chosen model does not take or a value outside its range (AC 17)
Proof: run ps-api | ✓ [C28]

**C29** - `POST /prompt-studio/prompts/:id/duplicate` answers `201` with a new prompt copying blocks, variants, latest texts, variables and evaluators, and no completion (AC 7)
Proof: run ps-api | ✓ [C29]

**C30** - `POST /prompt-studio/prompts/:id/duplicate` answers `404` for an unknown id (Surface)
Proof: run ps-api | ✓ [C30]

**C31** - `DELETE /prompt-studio/prompts/:id` answers `204` and removes the prompt, its versions, completions and evaluators, and the cost rows written for its completions stay in `CostService` (AC 9)
Proof: run ps-api | ✓ [C31]

**C32** - `DELETE /prompt-studio/prompts/:id` answers `404` for an unknown id (Surface)
Proof: run ps-api | ✓ [C32]

**C33** - `DELETE /prompt-studio/prompts/:id` answers `409` while the prompt has a queued or running completion and removes nothing (AC 8)
Proof: run ps-api | ✓ [C33]

**C34** - `POST /prompt-studio/prompts/:id/completions` answers `202` with a completion in status `queued` (AC 21)
Proof: run ps-api | ✓ [C34]

**C35** - `POST /prompt-studio/prompts/:id/completions` answers `404` for an unknown prompt id (Surface)
Proof: run ps-api | ✓ [C35]

**C36** - At the POST, a paused project answers `409` with the reason and stores no completion (AC 23)
Proof: run ps-api | ✓ [C36]

**C37** - At the POST, an archived project answers `409` with the reason and stores no completion (AC 23)
Proof: run ps-api | ✓ [C37]

**C38** - At the POST, a budget stop answers `409` with the reason and stores no completion (AC 23)
Proof: run ps-api | ✓ [C38]

**C39** - At the POST, a budget limit that only asks still answers `409` with the reason and stores no completion (AC 23)
Proof: run ps-api | ✓ [C39]

**C40** - `POST /prompt-studio/prompts/:id/completions` answers `422` and creates no completion when the prompt has no provider, no model, or every block is empty or muted (AC 22)
Proof: run ps-api | ✓ [C40]

**C41** - `GET /prompt-studio/prompts/:id/completions` answers `200` with rows newest first, 20 at a time, and the total; page 2 returns the next 20 (AC 34)
Proof: run ps-api | ✓ [C41]

**C42** - `GET /prompt-studio/prompts/:id/completions` answers `400` for a `page` or `limit` that is not a positive integer or a `limit` above 100 (Surface)
Proof: run ps-api | ✓ [C42]

**C43** - `GET /prompt-studio/prompts/:id/completions` answers `404` for an unknown prompt id (Surface)
Proof: run ps-api | ✓ [C43]

**C44** - `POST /prompt-studio/completions/:id/cancel` answers `200` with the completion in status `cancelled` for a queued or a running completion (AC 29)
Proof: run ps-api | ✓ [C44]

**C45** - `POST /prompt-studio/completions/:id/cancel` answers `404` for an unknown id (Surface)
Proof: run ps-api | ✓ [C45]

**C46** - `POST /prompt-studio/completions/:id/cancel` answers `409` for a completion that is neither queued nor running (`done`, `failed`, `cancelled`, `interrupted`) (AC 29, Surface)
Proof: run ps-api | ✓ [C46]

**C47** - `GET /prompt-studio/models/info` answers `200` for a registered provider and model with the input and output price per 1M tokens from `CostService.priceFor`, or `priceKnown: false` with no amount when `priceFor` has none, plus the context window, efforts and `supportedParameters` of that model's adapter (Surface, AC 14)
Proof: run ps-api | ✓ [C47]

**C48** - `GET /prompt-studio/models/info` answers `400` when the `provider` or `model` query is missing (Surface)
Proof: run ps-api | ✓ [C48]

**C49** - `GET /prompt-studio/models/info` answers `200` for an unregistered provider and model with price unknown (`priceKnown: false`, no amount, never `0`), context window `"unknown"` (never `0`), efforts `[]` and supported parameters `[]` (AC 13, AC 14)
Proof: run ps-api | ✓ [C49]

**C50** - Update source `PromptStudio` is registered while the plugin is on with item = prompt id: `check` accepts a stored prompt id and refuses an unknown id, every completion state change publishes `changed()` with no piece on the prompt's item, and the open page re-reads the completions on it without a reload (AC 28, Surface)
Proof: run ps-updates | ✓ [C50]

**C51** - `PromptRunService` calls `clientFor(provider, model)` of the prompt's chosen provider and model with no fallback and no reserve: a prompt on a non-default provider sends the call to that provider's address, and a shared client returned by `clientFor` is not shut down (AC 24)
Proof: run ps-run | ✓ [C51]

**C52** - The request sends the system message as the request's system text and the user message as one user message, with no harness system prompt, no tools and no project instructions, and `notes` is never sent (AC 25, AC 10)
Proof: run ps-run | ✓ [C52]

**C53** - When the call ends the completion is `done` and stores output, usage, duration, the answering model and the cost (AC 26)
Proof: run ps-run | ✓ [C53]

**C54** - On a provider error the completion is `failed` with the message and the API key never appears in the stored error (AC 26)
Proof: run ps-run | ✓ [C54]

**C55** - When the queued call is about to start and the gate refuses, the completion becomes `failed` with the reason and no model call is made (AC 23)
Proof: run ps-queue | ✓ [C55]

**C56** - When usage arrives `CostService.record` is called once with `id` = completion id and the completion's `projectId`, and the completion stores the same cost; with cost collection off the completion still stores its cost from `priceFor`; with no known price it stores `priceKnown: false` and no amount; the cost report and budget limits read that row with no session and no agent (AC 27)
Proof: run ps-run | ✓ [C56]

**C57** - A completion freezes `sent`, `hash` (SHA-256 of the JSON of `sent`), `fragments`, `variables` and `params` at creation, and no later edit of the prompt or of a dataset item changes any of them (AC 32)
Proof: run ps-run | ✓ [C57]

**C58** - At most 4 calls run at once per server; the rest stay `queued` and start as slots free (queued -> running, assumption: runs at once 4)
Proof: run ps-queue | ✓ [C58]

**C59** - Cancelling a queued completion before its call starts sets it `cancelled` and makes no model call (queued -> cancelled, AC 29)
Proof: run ps-queue | ✓ [C59]

**C60** - Cancelling a running completion aborts the call and sets it `cancelled` (running -> cancelled, AC 29)
Proof: run ps-queue | ✓ [C60]

**C61** - A server start sets every `queued` completion to `interrupted` (queued -> interrupted, AC 30)
Proof: run ps-restart | ✓ [C61]

**C62** - A server start sets every `running` completion to `interrupted` (running -> interrupted, AC 30)
Proof: run ps-restart | ✓ [C62]

**C63** - When a version is used by a new completion its `usedAt` is set before the call; one queue per project serializes every save of a prompt, item or evaluator and every such marking, so a save arriving while Generate runs is either in the completion or in a new version (AC 33)
Proof: run ps-queue | ✓ [C63]

**C64** - An item saved on the dataset page while another prompt using the dataset generates: the version sent in the completion never changes (AC 33)
Proof: run ps-queue | ✓ [C64]

### S3 - Favorites and modelsOf in plugins/chat, context-size input, regression

**C65** - `ModelFavoritesService` of `plugins/chat/src/ui` owns the favorites under the key `dcf-harness.chat.model-favorites`: starring a model in Prompt Studio or in the chat shows it as a favorite in both and it persists across reloads (AC 12, AC 36)
Proof: `npm run test:frontend -- '../../../plugins/chat/src/ui/services/model-favorites.service.spec.ts'`

**C66** - `modelsOf` and the favorites service live in `plugins/chat/src/ui` and are used by the chat model selector, Prompt Studio and `plugins/workspaces/src/ui/services/workspace.service.ts`; the workspaces plugin no longer defines either (AC 12)
Proof: `npm run test:frontend -- '../../../plugins/chat/src/ui/services/*.spec.ts'`

**C67** - `ngx-decaf-harness-chat-model-selector` accepts an optional context-window input: with it on, each model row shows its context window size, and a model with no known size shows "unknown", never `0` (AC 13)
Proof: `npm run test:frontend -- '../../../plugins/chat/src/ui/components/model-selector/model-selector.component.spec.ts'`

**C68** - With the optional input absent the chat composer picker is unchanged and the existing chat specs pass (AC 13, regression)
Proof: `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`

**C69** - The existing workspaces service specs pass after the move of favorites and `modelsOf` (regression)
Proof: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/services/workspace.service.spec.ts'`

### S4 - UI: page, guard, menu, components, en and pt texts

**C70** - While the plugin is enabled the side menu shows "Prompt Studio" leading to `studio/prompts`; the route has guard `prompt-studio.guard.ts` and page model `PromptStudioPage` placing the plugin components with `@uislot` (AC 1, door 1)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C71** - While the plugin is disabled the guard redirects `studio/prompts` to `/home` after the first plugin list arrives (AC 2)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/guards/prompt-studio.guard.spec.ts'`

**C72** - `PLUGIN_PATHS` maps `studio/prompts` to `prompt-studio`, so the menu entry hides while the plugin is off, and the plugin-list structure test passes with its contract exception (AC 2, Also part of done)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/guards/prompt-studio.guard.spec.ts'`
Proof: `npx vitest run tests/unit/structure/plugin-list.test.ts`

**C73** - With no project chosen the page opens project `default` (`Default`) and creates prompts and datasets in it (AC 3)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C74** - Picking a project in the Studio side menu lists its prompts and datasets, each with its count of completions or items; the side menu composes the library list, searchbar and core menu (AC 4)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'`

**C75** - Typing in the side menu search keeps only prompts and datasets whose name contains the text, ignoring case (AC 5)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'`

**C76** - Pressing "New Prompt" creates a prompt (generated name, empty system message, user message with one empty text block) and opens it (AC 6)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C77** - Renaming, duplicating and deleting a prompt from its menu do it, delete asks confirmation first, and only the confirmed delete sends `DELETE` (AC 7)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'`

**C78** - The Details tab shows "Created on", "Total completions", "Inference cost" per currency and the editable "Description / Notes" (AC 10)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/details/*.spec.ts'`

**C79** - The editor area composes the library tabs component and switches between the prompt tab and the Details tab (AC 10)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/editor/*.spec.ts'`

**C80** - On a `409` stale revision the page reloads the prompt and keeps the typed text in the field (AC 11)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C81** - The model bar offers the models of `GET /ai/providers` through `ngx-decaf-harness-chat-model-selector`, with the same favorites the chat keeps, and shows no field for a key or an address (AC 12)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`

**C82** - The picker leaves out every provider whose descriptor carries `ownTools: true` (the CLI providers) (AC 37)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`

**C83** - With JSON mode on the model bar shows the notice that some APIs require the word "json" in the prompt (AC 19)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`

**C84** - When the model changes and a stored parameter is not taken by the new model, the model bar keeps the stored value, marks it as not sent, and omits it from the request (AC 18)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`

**C85** - Opening a parameter chip edits that parameter with its range and default: token limit; temperature 0 to 2 (0 to 1 on `anthropic-messages`); top P 0 to 1; frequency and presence penalty -2 to 2; seed; reasoning effort; web search size; JSON mode; up to 4 stop sequences (AC 15)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`

**C86** - While the chosen protocol does not take a parameter the model bar shows no chip for it and sends it not (AC 16)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`

**C87** - Each completion card shows output, model, sent parameters, duration, tokens per second, tokens in/out, cost and relative time (AC 31)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'`

**C88** - When a completion changes state on the update source `PromptStudio` the open page shows the new state without a reload (AC 28)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C89** - Every Prompt Studio text key exists in both `plugins/prompt-studio/src/ui/i18n/en.json` and `pt.json` with a non-empty value (Also part of done: en and pt texts)
Proof: `npx vitest run tests/unit/structure/own-texts.test.ts`

### S5 - Price per 1M and cost estimate

**C90** - The model bar shows the input and output price per 1M tokens of the chosen model from `GET /prompt-studio/models/info`, or "price unknown" when there is no known price, never `0` (AC 14)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`

**C91** - The cost estimate per completion shows a range from input estimate (`estimateContent`, 4 characters per token) plus 1 output token to input estimate plus the token limit (AC 20)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/cost-estimate/*.spec.ts'`

**C92** - With no known price the cost estimate shows nothing; with no token limit it shows only the lower bound (AC 20)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/cost-estimate/*.spec.ts'`

**C93** - Opening the cost estimate shows the context cost (input tokens times input price), the minimum total (plus 1 output token) and the maximum total (plus the token limit), each with its numbers, and says tokens are estimated at 4 characters each and that prices may be out of date (AC 35)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/cost-estimate/*.spec.ts'`

### S6 - Also part of done

**C94** - `npm run build:plugins` exits 0 with `plugins/prompt-studio` in the `build:plugins` script, and `npm run plugin-list` writes the plugin into `src/frontend/src/app/plugins/plugins.generated.ts`
Proof: `npm run build:plugins && grep -q "harness-prompt-studio" src/frontend/src/app/plugins/plugins.generated.ts`

**C95** - Every new component, panel, layout and tag keeps the plugin structure contract: plugin README, `AGENTS.md`, component READMEs, en and pt texts, and the plugin list (Also part of done: structure test)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/tags-held.test.ts`

**C96** - `PARITY.md` records the prompt-studio plugin and its modules, `plugins/prompt-studio/README.md` and `plugins/prompt-studio/AGENTS.md` exist, and `DESIGN.md` records the Prompt Studio menu entry (Also part of done)
Proof: `test -s plugins/prompt-studio/README.md && test -s plugins/prompt-studio/AGENTS.md && grep -q "prompt-studio" PARITY.md && grep -q "Prompt Studio" workdocs/ai/design/DESIGN.md`

**C97** - The application menu text keys for Prompt Studio exist in both `src/frontend/src/assets/i18n/en.json` and `pt.json`, and the own-texts structure test passes (Also part of done: en and pt texts)
Proof: `npx vitest run tests/unit/structure/own-texts.test.ts`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /prompt-studio/projects/:projectId/prompts` statuses (4) | 200 C14 · 401 C12 · 403 C13 · 404 C15 | - |
| `POST /prompt-studio/projects/:projectId/prompts` statuses (6) | 201 C18 · 400 C19 · 401 C12 · 403 C13 · 404 C20 · 409 C21 | - |
| `GET /prompt-studio/projects/:projectId/datasets` statuses (4) | 200 C16 · 401 C12 · 403 C13 · 404 C17 | - |
| `GET /prompt-studio/prompts/:id` statuses (4) | 200 C22 · 401 C12 · 403 C13 · 404 C23 | - |
| `PATCH /prompt-studio/prompts/:id` statuses (7) | 200 C24 · 400 C25 · 401 C12 · 403 C13 · 404 C26 · 409 C27 · 422 C28 | - |
| `POST /prompt-studio/prompts/:id/duplicate` statuses (4) | 201 C29 · 401 C12 · 403 C13 · 404 C30 | - |
| `DELETE /prompt-studio/prompts/:id` statuses (5) | 204 C31 · 401 C12 · 403 C13 · 404 C32 · 409 C33 | - |
| `POST /prompt-studio/prompts/:id/completions` statuses (6) | 202 C34 · 401 C12 · 403 C13 · 404 C35 · 409 C36 · 422 C40 | - |
| `GET /prompt-studio/prompts/:id/completions` statuses (5) | 200 C41 · 400 C42 · 401 C12 · 403 C13 · 404 C43 | - |
| `POST /prompt-studio/completions/:id/cancel` statuses (5) | 200 C44 · 401 C12 · 403 C13 · 404 C45 · 409 C46 | - |
| `GET /prompt-studio/models/info` statuses (4) | 200 C47 · 400 C48 · 401 C12 · 403 C13 | - |
| models/info 200 answers (2) | registered model C47 · unregistered pair unknown C49 | - |
| `POST /prompt-studio/prompts/:id/completions` 409 causes (4) | paused C36 · archived C37 · budget stop C38 · budget ask C39 | - |
| PATCH prompt 409 causes (2) | stale revision C27 · duplicate name C27 | - |
| one-way doors (4) | 1 C70 · 2 C9 · 3 C2 · 4 C7 | - |
| stored tables (7) | projects C9 · prompts C9 · datasets C9 · items C9 · versions C9 · completions C9 · evaluators C9 | - |
| required projectId on rows (3) | prompt C10 · dataset C10 · completion C10 | - |
| protocol x parameter (20) | openai-completions responseFormat C2 · openai-completions webSearch C2 · openai-completions seed C2 · openai-completions frequencyPenalty C2 · openai-completions presencePenalty C2 · openai-responses responseFormat C3 · openai-responses webSearch C3 · openai-responses seed C3 · openai-responses frequencyPenalty C3 · openai-responses presencePenalty C3 · anthropic-messages responseFormat C4 · anthropic-messages webSearch C4 · anthropic-messages seed C4 · anthropic-messages frequencyPenalty C4 · anthropic-messages presencePenalty C4 · google-generative-ai responseFormat C5 · google-generative-ai webSearch C5 · google-generative-ai seed C5 · google-generative-ai frequencyPenalty C5 · google-generative-ai presencePenalty C5 | - |
| supportedParameters per adapter (4) | openai-completions C2 · openai-responses C3 · anthropic-messages C4 · google-generative-ai C5 | - |
| LlmRequest added fields (5) | responseFormat C1 · webSearch C1 · seed C1 · frequencyPenalty C1 · presencePenalty C1 | - |
| completion transitions (7) | queued->running C58 · queued->cancelled C59 · queued->interrupted C61 · running->done C53 · running->failed C54 · running->cancelled C60 · running->interrupted C62 | - |
| running->failed causes (2) | provider error C54 · gate refusal before start C55 | - |
| gate at POST vs before start (6) | POST paused C36 · POST archived C37 · POST budget stop C38 · POST budget ask C39 · before start refusal C55 · check throws C8 | - |
| gate checks registered at server start (2) | paused project C7 · budget C7 | - |
| parameter chips (10) | token limit C85 · temperature C85 · topP C85 · frequencyPenalty C85 · presencePenalty C85 · seed C85 · reasoningEffort C85 · webSearch size C85 · JSON mode C85 · stop sequences C85 | - |
| LLM cost row readers (2) | cost report C56 · budget limits C56 | - |
| queue serialization (2) | save during Generate C63 · dataset item saved during another prompt's Generate C64 | - |
| plugin components (7) | side-menu C74 · model picker C67 · model-bar C81 · editor tabs C79 · details C78 · completion-card C87 · cost-estimate C93 | - |
| estimate edge cases (2) | price unknown C92 · no token limit C92 | - |
| plugin texts languages (2) | en C89 · pt C89 | - |
| Also part of done (8) | plugin-list C94 · build:plugins C94 · PLUGIN_PATHS C72 · en and pt texts C89 · PARITY.md C96 · README.md and AGENTS.md C96 · DESIGN.md C96 · structure test C95 | - |

## Swept

- validation: C19, C25, C28, C42, C48, C85
- failure modes: C54, C55, C8
- idempotency: C21, C27
- authorization: C12, C13
- concurrency: C58, C63, C64
- data lifecycle: C11, C31, C33, C57
- dependency failure: C54, C8
- state transitions: C46, C53, C54, C55, C58, C59, C60, C61, C62
- observability: C8, C50

## Handoff

- **Settled mid-build:** none
- **Dispatched:** Verifier (fresh sub-agent) at 26acfdbe7
- **Boundary:** nothing closed
- **Batch 1 (S1 core):** C1-C8 implemented: `LlmRequest` fields and OpenAI-completions wire fields, `supportedParameters` on core/adapters, protocol mapping for `responseFormat`/`webSearch`/`seed`/penalties (Anthropic JSON via open-object schema), `LlmCallGate` service with paused/archived and budget checks registered in `bootstrap.ts`; proofs core-llm, core-gate, providers-params, anthropic-json pass.
- **Batch 2 (S2 plugin backend):** C9-C64 implemented in `plugins/prompt-studio`: seven closed tables and bundle registration, `prompt-studio` routes, `harness-prompt-studio` service (versions, datasets, evaluators, variables, models info), `harness-prompt-studio-runs` queue/gate/cancel/cost/recovery, per-project save and marking queue, and update source `PromptStudio`; proofs ps-models, ps-api, ps-run, ps-queue, ps-restart, ps-updates pass (57 tests); plugin structure test passes; no edits to `plugins/chat` or `plugins/workspaces`.
- **Abandoned:** none
- **Walked:** walked in the running app on 2026-12-31 (free ports 3099/4210, temporary `HARNESS__HOME`, `mock` provider plus a registered `walk-openai` provider with typed prices `$2/USD` input and `$8/USD` output): menu entry opens `/studio/prompts`; side menu lists prompts/datasets with counts; New Prompt creates and opens a prompt; model picker leaves out no CLI provider here, switches provider tray and lists `priced-model` with its context window; price row shows `Input $2.00 / 1M tokens` and `Output $8.00 / 1M tokens` and the estimate lowers to a range once Token limit 1000 is saved (`$0.000046 – $0.008038`); the breakdown window shows context cost, minimum/maximum totals and the 4-characters/prices notes; Details tab shows created on/completions/cost/notes; dark, light and 390 px checked. Fixes found in the walk: the picker panel now opens downward in the model bar (theme override `panelPopover`), a system message typed on a prompt with no system block is saved as a new block (`workspace.component.ts`), and the workspace stacks the side menu above the editor below `md`.
- **Batch 3 (S3 chat favourites/modelsOf, context-size input):** C65-C69 implemented at 0cec9eb00: `DcfHarnessChatModelFavoritesService` and `modelsOf` moved into `plugins/chat/src/ui/services`, `WorkspaceService` delegates to them, `ngx-decaf-harness-chat-model-selector` takes the optional `showContextWindow` input; proofs C65-C69 pass.
- **Batch 4 (S4 UI):** C70-C89 implemented: `plugins/prompt-studio/src/ui` (plugin class, transport, format helpers, en/pt texts, components workspace/side-menu/row/editor/details/model-bar/completion-card with README and contract specs), `PromptStudioPage` + `promptStudioGuard` + routes/menu/PLUGIN_PATHS, plugin-list contract exception, `PromptStudioModelInfo.protocol/maxTemperature`; proofs C70-C89 pass; plugin structure, plugin-list and settings-layouts tests pass.
- **Batch 5 (S5 price and estimate, S6 also part of done):** C90-C93 implemented: `model-bar` shows the input and output price per 1M tokens or "Price unknown" (never `0`) and hosts `ngx-decaf-harness-prompt-studio-cost-estimate` (`estimateContent`, 4 characters per token; range with 1 output token to token limit; nothing without a known price; lower bound only without a token limit; breakdown modal with context/min/max totals and notes; `formatPromptStudioEstimate`); C94-C97 closed: `build:plugins` includes `plugins/prompt-studio`, `plugin-list` writes it, `PLUGIN_PATHS` maps `studio/prompts`, en/pt texts, `PARITY.md`, plugin README/AGENTS and `DESIGN.md` updated; `@decaf-ts/harness-prompt-studio` added to `DEFAULT_ENABLED_PLUGINS` (plan assumption "default on"); price checks C47/C49/C56 match the merged model-price spec (`priceFor` typed, built-in, catalog, unknown; models/info reads `priceFor` without tier). Structure suite: only the three master failures of BUG-31-12-2026-05 remain, none from this batch.
- **S1 fix2:** verification findings 4 (server half) closed: `validateParams` accepts and keeps an unchanged stored parameter the chosen model does not take (changed or out-of-range still `422`; AC 17/AC 18); side menu rename reads the prompt's current revision before `patchPrompt` (AC 7), editor `409` stale revision unchanged (AC 11). Prompt Studio backend tests, frontend specs, tsc, eslint and plugin build pass; structure suite shows only the three known master failures.
