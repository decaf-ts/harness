# Prompt Studio 1 of 7: foundation

**Approved**: 2026-12-31 - user: "Ajuste isso no plano e tá aprovado."

> **Needs the branch `account-login`:** `ProjectService.ensureDefault()` creates the project `default` at
> server start. A prompt with no project chosen belongs to it.

## Problem

A person who writes prompts in the harness has no place to write one, run it against a chosen model and
read the answer with its tokens, time and cost. The only prompt runner is the eval service, which
sends `prompt\n\ninput` as one user message (`src/backend/core/eval/EvalService.ts:1092`) and has no
screen that is drawn (`workdocs/ai/artifacts/BUG-31-12-2026-02-evals-screens-advertised-but-not-drawn.md`).
The owner decided on a prompt IDE with functional parity with Promptmetheus, delivered as seven specs
that together are v1 (`workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md`).

After this spec a person opens Prompt Studio, creates a prompt in a project, types a system and a user
message, picks a provider and model, presses Generate and reads the stored completion after a reload.

## Shape

This reuses the core `Project`, the provider selector, `CostService`, the update sources and the chat
model selector. The rules (who may run, what is frozen, what it costs) run in the plugin's backend
services, tested from `tests/` with the `mock` provider.

1. Generate click -> `PromptStudioController` (door 1) - validates and hands the prompt id on.
2. `PromptRunService` (door 1) - asks the gate; a refusal answers `409` and stores nothing. Else composes, marks the used versions and stores a `PromptStudioCompletion` as `queued` (door 2).
3. `LlmCallGate` (door 4) - asked at the POST and again just before a queued call starts; a refusal then sets the row `failed` with the reason.
4. `LlmSelector` (exists) - `clientFor(provider, model)` then `stream`, with the typed parameters (door 3).
5. `CostService` (exists) - `record` is called explicitly with the completion id.
6. out: the completion row is finished, and `UpdateSources` (exists, `harness-update-sources`) tells the page, which reads the completions again.

```mermaid
sequenceDiagram
    participant C as PromptStudioController
    participant R as PromptRunService
    participant G as LlmCallGate
    participant L as LlmSelector
    participant K as CostService
    participant U as UpdateSources
    C->>R: 1. generate(promptId)
    R->>G: 2. check before storing
    R->>R: 2. store queued completion, mark versions used
    R->>G: 3. check before the call starts
    R->>L: 4. clientFor, stream
    R->>K: 5. record(completionId, usage)
    R->>U: 6. changed()
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `LlmRequest` (`src/backend/core/llm/LlmService.ts:169`) gains `responseFormat`, `webSearch`, `seed`, `frequencyPenalty`, `presencePenalty`; read by `buildOpenAiRequestBody` (`LlmService.ts:868`) and `plugins/providers/src/backend/llm/sdk-client.ts` |
| stored data | nothing to migrate: all tables are new |
| other plugins | `plugins/chat`: the model selector gains one optional input (context size) and owns favorites and `modelsOf`, both moved out of `plugins/workspaces` |
| readers | the cost report and budgets now see rows with no session and no agent, written by `CostService.record` (`src/backend/core/cost/CostService.ts:270`) |

```mermaid
erDiagram
    Project ||--o{ PromptStudioPrompt : "holds"
    Project ||--o| PromptStudioProject : "has variables"
    Project ||--o{ PromptStudioDataset : "holds"
    PromptStudioDataset ||--o{ PromptStudioItem : "holds"
    PromptStudioPrompt ||--o{ PromptStudioVersion : "owns variant text"
    PromptStudioItem ||--o{ PromptStudioVersion : "owns item text"
    PromptStudioEvaluator ||--o{ PromptStudioVersion : "owns config"
    PromptStudioPrompt ||--o{ PromptStudioCompletion : "produced"
    PromptStudioPrompt ||--o{ PromptStudioEvaluator : "checks"
```

New: every `PromptStudio*` entity. `Project` is the existing core record and is not changed. One-way
constraints: `projectId` required on prompt, dataset and completion (door 2); a used version never
changes (door 2).

```mermaid
stateDiagram-v2
    [*] --> queued : Generate
    queued --> running : slot free
    queued --> cancelled : cancel
    running --> done : answer ended
    running --> failed : provider or gate error
    running --> cancelled : cancel
    queued --> interrupted : server restarted
    running --> interrupted : server restarted
```

**Components** (first built here; `new`, `extend` what exists or `compose` from what exists)

| Component | Class | Folder | Base |
| --- | --- | --- | --- |
| Side menu: project, search, prompts, datasets | compose | `plugins/prompt-studio/src/ui/components/side-menu/` | `ngx-decaf-list` `angular-lib/lib/components/list/README.md`, `ngx-decaf-searchbar` `angular-lib/lib/components/searchbar/README.md`, `ngx-decaf-harness-menu` `plugins/core/src/ui/components/menu/menu.component.ts` |
| Model picker (context size) | extend | `plugins/chat/src/ui/components/model-selector/` | `plugins/chat/src/ui/components/model-selector/model-selector.component.ts` |
| Model bar: model, price, parameters | compose | `plugins/prompt-studio/src/ui/components/model-bar/` | `ngx-decaf-button` `angular-lib/lib/components/button/README.md`, `ngx-decaf-badge` `angular-lib/lib/components/badge/README.md`, `ngx-decaf-dropdown` `angular-lib/lib/components/dropdown/README.md` as the panel of a parameter, `ngx-decaf-harness-menu` `plugins/core/src/ui/components/menu/menu.component.ts` for menus |
| Cost estimate breakdown | compose | `plugins/prompt-studio/src/ui/components/cost-estimate/` | `ngx-decaf-card` `angular-lib/lib/components/card/README.md`, `ngx-decaf-harness-modal` `plugins/core/src/ui/components/harness-modal/harness-modal.component.ts` |
| Tabs | compose | `plugins/prompt-studio/src/ui/components/editor/` | `ngx-decaf-tab` `angular-lib/lib/components/tab/README.md` |
| Details tab | compose | `plugins/prompt-studio/src/ui/components/details/` | `ngx-decaf-harness-text-editor` `plugins/core/src/ui/components/text-editor/text-editor.component.ts` |
| Completion card with metrics | new | `plugins/prompt-studio/src/ui/components/completion-card/` | `ngx-decaf-card` `angular-lib/lib/components/card/README.md`, `ngx-decaf-badge` `angular-lib/lib/components/badge/README.md` |

The picker only selects what is registered in the providers plugin; its one addition is the context window size, already on `AgentChatModel` (`plugins/chat/src/shared/types.ts:204`), shown through an optional input. The price per 1M tokens of the model bar and the cost estimate are outside the picker and come from `GET /prompt-studio/models/info` (`CostService.priceFor`, `src/backend/core/cost/CostService.ts:245`). Favorites keep one owner: a `ModelFavoritesService` in `plugins/chat/src/ui` over the same key `dcf-harness.chat.model-favorites`, taken out of `plugins/workspaces/src/ui/services/workspace.service.ts:59`, which then uses it; the provider-to-model mapping (`modelsOf`, same file, `:107`) moves with it.

## Surface

All routes are new. "Signed in" means the caller passes the server's REST guard
(`createRestAuthGuard`, `src/backend/server/bootstrap.ts:1284`); a limited remote device gets `403`
because the device route list is default-deny (`src/shared/remote/device-routes.ts:30`).

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /prompt-studio/projects/:projectId/prompts` | - | prompt list | `200`, `401`, `403`, `404` | signed in; not signed in `401`, limited device `403` |
| `POST /prompt-studio/projects/:projectId/prompts` | `name?` | prompt | `201`, `400`, `401`, `403`, `404`, `409` | signed in; else `401`, `403` |
| `GET /prompt-studio/prompts/:id` | - | prompt with variant texts | `200`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `PATCH /prompt-studio/prompts/:id` | `name?`, `notes?`, `provider?`, `model?`, `params?`, `messages?`, `texts?`, `revision` | prompt | `200`, `400`, `401`, `403`, `404`, `409`, `422` | signed in; else `401`, `403` |
| `POST /prompt-studio/prompts/:id/duplicate` | - | prompt | `201`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `DELETE /prompt-studio/prompts/:id` | - | - | `204`, `401`, `403`, `404`, `409` | signed in; else `401`, `403` |
| `POST /prompt-studio/prompts/:id/completions` | - | queued completion | `202`, `401`, `403`, `404`, `409`, `422` | signed in; else `401`, `403` |
| `GET /prompt-studio/prompts/:id/completions` | `page`, `limit` | rows, total, `costs` (known cost totals per currency of the whole prompt), `unpricedCount` (finished completions of the whole prompt with no known price) | `200`, `400`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `POST /prompt-studio/completions/:id/cancel` | - | completion | `200`, `401`, `403`, `404`, `409` | signed in; else `401`, `403` |
| `GET /prompt-studio/models/info` | `provider`, `model` | price, context window, efforts, supported parameters, `protocol`, `maxTemperature` | `200`, `400`, `401`, `403` | signed in; else `401`, `403` |
| `GET /prompt-studio/projects/:projectId/datasets` | - | dataset list with item count | `200`, `401`, `403`, `404` | signed in; else `401`, `403` |

Update source `PromptStudio`, item = prompt id: `changed()` with no piece; `check` refuses an unknown id.

The dataset list read is the minimal read the side menu needs to list a project's datasets with
their item counts (criterion 4). Creating and editing datasets belongs to spec 3; this spec adds no
other dataset route.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Plugin and page | `plugins/prompt-studio` (`@decaf-ts/harness-prompt-studio`, `shared/`, `backend/`, `ui/`), services `harness-prompt-studio` and `harness-prompt-studio-runs`, controller `@Controller("prompt-studio")`; page model `src/frontend/src/app/pages/prompt-studio/PromptStudioPage.ts` (like `pages/workflows/WorkflowsPage.ts`), routes `studio/prompts` and `studio/prompts/:promptId`, guard `guards/prompt-studio.guard.ts`; the page model places the plugin components with `@uislot(Component)` and `static ngxProviders`, as `WorkflowsPage.ts` does, and `plugins/prompt-studio/src/ui/plugin.ts` lists their selectors in `HarnessPlugin.components` (`plugins/core/src/ui/plugin/plugin.ts:112`) | growing `plugins/evals`: the owner rejected it (analysis, decision 1) |
| 2. Stored shape | tables `harness_prompt_studio_{projects,prompts,datasets,items,versions,completions,evaluators}`, each model in `shared/models/` with the bundle applying `expose("never")`; full field list under "Stored shape" below | one table per kind of version: three copies of the same immutability rule; variant text inside the prompt row: a version used by a completion could be overwritten by an autosave |
| 3. Request parameters | `LlmRequest.responseFormat?: "json"`, `webSearch?: { contextSize?: "low" \| "medium" \| "high" }`, `seed?: number`, `frequencyPenalty?: number`, `presencePenalty?: number`; `BaseLlmService.supportedParameters(model): string[]`, answered by each adapter (table below) and read by `GET /prompt-studio/models/info` from `clientFor` (`LlmProviderDescriptor`, `src/shared/llm/decorators.ts:67`, names no protocol) | `LlmRequest.extra`: it is spread only in `buildOpenAiRequestBody` (`LlmService.ts:947`), and `sdk-client.ts` does not read it, so it would be dropped without a message |
| 4. Admission of a call with no conversation | core `LlmCallGate` service `harness-llm-call-gate`: `use(check)` and `check({ projectId, provider, runId })`; `bootstrap.ts` registers there the paused-project and budget checks | relying on `agent/provider-call`: `BudgetGate` and `projectAdmission` read a session (`src/backend/server/services/BudgetGate.ts:111`), and a completion has none |

**Stored shape** (every row also has `createdAt`; `updatedAt` where it can change)

| Table | Fields |
| --- | --- |
| projects | `id` (= core project id), `variables: { name: value }` |
| prompts | `id`, `projectId`, `name`, `notes`, `revision`, `provider?`, `model?`, `params` (`maxTokens?`, `temperature?`, `topP?`, `frequencyPenalty?`, `presencePenalty?`, `seed?`, `reasoningEffort?`, `webSearch?`, `jsonMode`, `stop[]` up to 4), `variables: { name: value }`, `messages: [{ role: "system"\|"user", blocks: [{ id, name?, kind: "text"\|"data", datasetId?, muted, activeId, variants: [{ id, name? }] }] }]` |
| datasets | `id`, `projectId`, `name`, `prefix`, `suffix` |
| items | `id`, `datasetId`, `name?`, `order` |
| versions | `id`, `ownerId` (variant, item or evaluator id), `number`, `body` (text, or evaluator config as JSON), `usedAt?` |
| completions | `id`, `projectId`, `promptId`, `batchId?`, `status`, `provider`, `model`, `answeredModel?`, `params`, `sent: [{ role, text }]`, `hash`, `fragments: [{ role, blockId, blockName, refId, refName, versionId, versionNumber, text }]`, `variables: [{ name, scope, value }]`, `refs` (the version and ref ids, `\|` separated, for search), `output`, `error?`, `usage?`, `cost?`, `currency?`, `priceKnown`, `startedAt?`, `durationMs?`, `rating?: "great"\|"good"\|"neutral"\|"bad"`, `archivedAt?`, `evaluations: [{ evaluatorId, versionId, status: "running"\|"passed"\|"failed"\|"error", reason? }]` |
| evaluators | `id`, `promptId`, `name`, `description`, `kind`, `enabled`, `order` |

- Nothing else in this change is hard to reverse

**Parameters per protocol** (door 3). `ai/` is `node_modules/@ai-sdk/`; line numbers are of the installed `dist/index.js` unless said.

| Protocol | responseFormat | webSearch | seed | frequency and presence penalty |
| --- | --- | --- | --- | --- |
| `openai-completions` (`LlmService.ts:868`) | add `response_format: { type: "json_object" }` | not taken: the builder has no field for it | add `seed` | add `frequency_penalty`, `presence_penalty` |
| `openai-responses` (`sdk-client.ts:317`) | `responseFormat` (`ai/openai`, 7566) | tool `openai.tools.webSearch`, with `searchContextSize` (`ai/openai/dist/index.d.ts:2205`, `:2188`) | not taken (7420) | not taken (7424-7431) |
| `anthropic-messages` | taken (criterion 38), mechanism to prove: a format without a schema is ignored (`ai/anthropic`, 4337-4343); first try an open object schema | tool `webSearch_20250305` (`ai/anthropic/dist/index.d.ts:1734`), on or off, no size | not taken (4319) | not taken (4309-4317) |
| `google-generative-ai` | `responseMimeType` from `responseFormat` (`ai/google`, 2149) | tool `googleSearch` (`ai/google/dist/index.d.ts:27`), on or off, no size | `seed` (2148) | taken, except models without the penalty capability (2080-2090, 2145) |

What a server behind `openai-completions` does with the three added wire fields is its own; a refusal shows as the completion's error.

## Criteria

### S1: the plugin, its page and a prompt (P1)

A person reaches Prompt Studio and manages prompts inside a project.

**Acceptance Criteria**

1. WHILE the plugin is enabled the system SHALL show the menu entry "Prompt Studio" leading to `studio/prompts`
2. IF the plugin is disabled THEN the guard SHALL redirect `studio/prompts` to `/home` after the first plugin list arrives
3. WHEN a person has chosen no project THEN the system SHALL open the project `default` (`Default`) and create prompts and datasets in it
4. WHEN a person picks a project in the Studio side menu THEN the system SHALL list its prompts and datasets, each with its count of completions or items
5. WHEN a person types in the side menu search THEN the system SHALL keep only prompts and datasets whose name contains the text, ignoring case
6. WHEN a person presses "New Prompt" THEN the system SHALL create a prompt with a generated name, an empty system message and a user message with one empty text block, and open it
7. WHEN a person renames, duplicates or deletes a prompt from its menu THEN the system SHALL do it, asking confirmation for delete; a duplicate copies blocks, variants, latest texts, variables and evaluators, and no completion
8. IF a delete targets a prompt with a queued or running completion THEN the system SHALL answer `409`
9. WHEN a prompt is deleted THEN the system SHALL delete its versions, completions and evaluators, and SHALL keep the cost rows
10. WHEN the tab Details is open THEN the system SHALL show "Created on", "Total completions", "Inference cost" per currency and the editable "Description / Notes", which is never sent to a model
11. IF a `PATCH` carries a `revision` older than the stored one THEN the system SHALL answer `409` and the page SHALL reload the prompt and keep the typed text in the field

### S2: provider, model and parameters (P1)

The person only selects; registration stays in the providers plugin.

**Acceptance Criteria**

12. WHEN the model bar is used THEN the system SHALL offer the models of `GET /ai/providers` through `ngx-decaf-harness-chat-model-selector`, with the same favorites the chat keeps (`dcf-harness.chat.model-favorites`), and no field for a key or an address
13. WHEN the picker is open in Prompt Studio THEN the system SHALL show each model's context window size
    - a size the harness does not know -> "unknown", never 0
    - the chat composer -> unchanged, the column is an optional input
37. The system SHALL leave out of the picker every provider that runs tools of its own (`providerOwnTools`: the CLI providers), as approved with the plan
38. WHEN JSON mode is on with a model of `anthropic-messages` THEN the system SHALL offer the JSON chip and the request SHALL ask the model for JSON output
    - to prove first: the mechanism, since this adapter ignores a JSON format without a schema (table under Landing)
14. WHEN a model is chosen THEN the system SHALL store `provider` and `model` on the prompt and show the input and output price per 1M tokens, or "price unknown"
15. WHEN a parameter chip is opened THEN the system SHALL edit that parameter with its range and default: token limit, temperature 0 to 2 (0 to 1 on `anthropic-messages`, which clamps above 1), top P 0 to 1, frequency and presence penalty -2 to 2, seed, reasoning effort, web search size, JSON mode, up to 4 stop sequences
16. WHILE the chosen protocol does not take a parameter the system SHALL not show its chip and SHALL not send it
17. IF a `PATCH` sets a parameter the chosen model does not take, or a value outside its range THEN the system SHALL answer `422` naming the parameter
18. WHEN the model changes and a stored parameter is not taken by the new one THEN the system SHALL keep the stored value, mark it as not sent, and omit it from the request
19. WHILE JSON mode is on the system SHALL show the notice that some APIs require the word "json" in the prompt
20. The system SHALL show the estimated cost per completion as a range: input estimate (`estimateContent`, `src/shared/session/projections.ts:262`, 4 characters per token) plus 1 output token, to input estimate plus the token limit; with no known price it shows nothing and with no token limit only the lower bound

### S3: one completion end to end (P1)

Generate stores what was sent, what came back and what it cost.

**Acceptance Criteria**

21. WHEN a person presses "Generate" THEN the system SHALL answer `202` with a `queued` completion and show it at the top of the list
22. IF the prompt has no provider, no model, or every block is empty or muted THEN the system SHALL answer `422` and create no completion
23. IF at the POST the project is paused or archived (`ProjectService.stopped`) or a budget limit stops THEN the system SHALL answer `409` with the reason and store no completion; a limit that asks also stops
    - refused only when a queued call is about to start -> that completion becomes `failed` with the reason, no model call
    - the check itself throws -> a warning is logged and the call goes on, as the workflow gate does (`bootstrap.ts:2357`, `useCallGate`)
24. WHEN a run starts THEN the system SHALL call exactly the chosen provider and model through `clientFor`, with no fallback or reserve
    - a prompt on the non-default provider -> that provider receives the call; `clientFor` returns the shared client -> it is not shut down
25. The system SHALL send the system message as the request's system text and the user message as one user message, with no harness system prompt, no tools and no project instructions
26. WHEN the call ends THEN the system SHALL store output, usage, duration, the answering model and cost, and set `done`; on error, set `failed` with the message without the key
27. WHEN usage arrives THEN the system SHALL call `CostService.record` once with `id` = completion id and `projectId`, and store the same cost on the completion
    - cost collection off -> the completion still stores its cost from `priceFor`; no price -> `priceKnown: false` and no amount
28. WHEN a completion changes state THEN the system SHALL announce it on the update source `PromptStudio` and the open page SHALL show it without a reload
29. WHEN a person cancels a queued or running completion THEN the system SHALL abort the call and set `cancelled`; a finished one answers `409`
30. WHEN the server starts THEN the system SHALL set every `queued` or `running` completion to `interrupted`
35. WHEN a person opens the cost estimate THEN the system SHALL show the context cost (input tokens times input price), the minimum total (plus 1 output token) and the maximum total (plus the token limit), each with its numbers, and say that tokens are estimated at 4 characters each and that prices may be out of date
36. WHEN a person stars a model in Prompt Studio or in the chat THEN the system SHALL show it as a favorite in both
31. The system SHALL show each completion with output, model, sent parameters, duration, tokens per second, tokens in/out, cost and relative time
32. WHEN a completion is created THEN the system SHALL freeze `sent`, `hash` (SHA-256 of the JSON of `sent`), `fragments`, `variables` and `params` on it, and no later edit changes them
33. WHEN a version is used by a new completion THEN the system SHALL set its `usedAt` before the call, in one queue per project that serializes every save of a prompt, item or evaluator and every such marking
    - a save that arrives while Generate runs -> it is either in the completion or in a new version
    - an item saved on the dataset page while another prompt that uses the dataset generates -> the sent version never changes
34. The system SHALL page the completion list 20 at a time, newest first

## Out of scope

| Excluded | Why |
| --- | --- |
| registering providers, API keys, custom providers and models, proxy | the providers plugin owns it (owner) |
| organizations, members, shared workspaces, moving a project between workspaces | team features are out (owner) |
| `plugins/evals` screens and `EvalService.comparePrompt` | Prompt Studio runs its own completions, which keep output, tokens and cost; `comparePrompt` returns only scores (`EvalService.ts:936`) |
| tools and function calling, images in prompts | not seen in any capture or frame of the reference |
| deleting or creating-and-configuring projects beyond name and key | the Projects page owns projects; it has no delete for good |
| in the model picker: type and price columns, sort by price, release date, model info link, a shortcut to registration | cut by the owner: the picker only selects what is registered; a shortcut or info may come later |
| blocks, variants, variables, preview | spec 2 |
| dataset creation and editing, and execute for all variants | spec 3; this spec adds only the dataset list read the side menu needs (criterion 4) |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| name | Prompt Studio, `prompt-studio` | proposed in the analysis | y - approved |
| project | the core `Project`; `projectId` always stored, `default` when the person chose none | owner: onboarding already has a default | y - owner 2026-12-31 |
| default on | added to `DEFAULT_ENABLED_PLUGINS`, not locked | approved with the plan | y - approved |
| project variables | stored by this plugin, one row per core project | the core `Project` is not changed for one plugin | n |
| runs at once | 4 per server, the rest stay `queued` | bounds provider rate limits | n |
| answer display | streamed text is not shown; the answer appears when done | the update says "changed"; no capture shows streaming | n |
| retention | completions are kept until the person deletes them | the reference keeps them; files grow | n |

**Open questions:** none - all resolved or logged above. CLI providers stay out of the model list (approved with the plan).

## Differences from the source

None - the captures are functional reference only (AD-206); what is not offered is listed in Out of scope.

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` | new plugin, manifest, bundle, persistence, update source |
| `harness-ui-components` | every component, its folder and names |
| `harness-ui` | choose and bind the shared harness components |
| `decaf-angular` | entry point for page, model and route |
| `decaf-angular-pages` | the application page model and route |
| `decaf-angular-component` | component structure and `theme.ts` |
| `decaf-angular-styling` | tokens and dark mode |
| `decaf-angular-route-access` | the plugin guard |
| `decaf-angular-testing` | component specs |
| `decaf-code-smells` | review of templates |
| `typescript` | shared contracts |

Also part of done: `npm run plugin-list`, the plugin in `build:plugins`, `PLUGIN_PATHS` (`src/frontend/src/app/app.config.ts:63`), en and pt texts, `PARITY.md`, the plugin `README.md` and `AGENTS.md`, `DESIGN.md` for the menu entry, and the structure test.

## Sources

- `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md` - binding - owner decisions
- `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md` - research record; its scope of v1 is superseded
- `workdocs/ai/analisys/assets/promptmetheus/` (`archery/01-details`, `02-messages`, `05` to `11`, `docs/models-03`, `video/024`) - functional reference, not a visual to match (AD-206); third party, never committed
