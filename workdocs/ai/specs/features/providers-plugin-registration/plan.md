# Provider registration lives in the providers plugin

**Approved**: 2026-12-22 - user: "faça o seguinte. Primeiro, faça apenas a parte do modelo dos providers. Deixa essa parte de reorganização do source para quando você entregar. Essa você faz direto na branch." (team mode: plan review waived; verification is the team reviewer's). Updated scope, same day - user: "Pronto, a spec está pronta. Pode mandar alguém aí, um subagent com Opus implementar."

## Problem

The server lists vendors the user never added: an environment variable is enough for one to show in the model selector, and core carries vendor services, vendor addresses, vendor model ids and vendor key variable names. In the owner's shell a vendor-named key variable belongs to a different gateway, so core can send that key to the vendor. The providers screen cannot add, edit or remove anything (`TICKET-22-12-2026-07`).

After this ships the selector lists only providers the user registered (or the operator configured explicitly with `HARNESS__LLM__*`), OpenAI is an ordinary user-added provider, and the providers screen adds, edits, tests and removes providers through a form drawn from the model, with a protocol the user chooses and model records (context window included) read live from each provider.

## Shape

This reuses the providers plugin's rows and tables (`HarnessProviderSettings` renamed `CustomProvider`, `HarnessProviderDefault` renamed `ProviderDefault`) and its egress-checked `/models` call. Rules that change an outcome run in `LlmSelector`, `resolveLlmConfig` and `ProvidersService`, all reached by jest.

1. boot -> `LlmSelector` (exists) - binds the adapter of the configured provider, or an unbound service that fails on stream; never fails the boot (door 2)
2. plugin activation -> `ProvidersPlugin` (exists) - builds its adapter from the host's core module (door 1) and registers them without listing anything, then registers the saved rows
3. `Bootstrap` (exists) - after `activateAll`, rebinds an unbound selector
4. `POST /providers/models` -> `ProvidersService` (exists) - lists the host's `/models` through the egress policy (door 3)
5. out: `GET /ai/providers` -> the composer and the providers screen (door 4) read the registered rows and their chosen models

```mermaid
sequenceDiagram
    participant S as LlmSelector
    participant P as ProvidersPlugin
    participant B as Bootstrap
    participant V as ProvidersService
    B->>S: 1. boot, maybe unbound
    B->>P: 2. activate, register adapters and rows
    B->>S: 3. rebind
    B->>V: 4. POST /providers/models
    V-->>B: 5. GET /ai/providers reads the rows
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "configured provider" meant key or address from anywhere; now means an enabled user row, the provider named by `HARNESS__LLM__*` with `HARNESS__LLM__BASE_URL` and a model, a third-party `@llmProvider` contribution (existing rule), or `mock` when chosen. Readers: `GET /ai/providers`, `SessionsApiService.usableSelection` |
| domain | built-in providers meant `deepseek`, `custom`, `mock` plus the bundle's `openai`; now `custom` (env only) and `mock` |
| stored data | tables `harness_provider_settings` and `harness_provider_defaults` keep their names. Migrate on read: a model stored as a string reads as `{ id }`, a row without `protocol` reads as `openai-completions`; a row is rewritten only when saved. The default row and sessions are not rewritten |
| domain | a provider's `models` meant ids, now means `CustomProviderModel` records; readers of ids (`register`, `pinnedSessions`, default selection, `GET /ai/providers`) take `.id` |
| domain | context window meant one table keyed by model id; a user provider's window now follows provider and model (door 6) |
| readers | composer model selector, providers screen, Git commit-model options, runner auth status, child-process environment scrub |

```mermaid
erDiagram
    ProviderDefault }o--|| CustomProvider : "names"
    CustomProvider ||--o{ CustomProviderModel : "holds inside the row"
    CustomProvider ||--o{ Session : "named by provider"
```

New: the `protocol` field and the `CustomProviderModel` records, stored inside the provider row with no table of their own. No other model. One-way constraints: the stored row shape (door 5).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /providers/models` | `baseUrl`, `protocol?`, `id?`, `apiKey?`, `credentialRef?` | `supported`, `models` (`id`, `name?`, `contextWindow?`, `maxTokens?`), `reason?` | `200`, `400`, `403`, `404` | the caller of the other `/providers` routes (same host guard); `403` egress refused; `404` plugin off |
| `GET /ai/providers` | none | same descriptor shape, fewer entries | `200` | anyone |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Core contract reaches the plugin | export `@decaf-ts/harness/llm` -> `src/core/llm/public.ts` (`BaseLlmService`, `ChatCompletionsClient`, `resolveLlmConfig`, credential-reference helpers, errors). The plugin imports it with `import type` only; at runtime the host passes that same module as `BundleContext.llmCore` (capability `llm`), and the plugin builds its one class with `createChatCompletionsAdapter(llmCore)` | the specifier maps in the plugin tsconfig to the built declaration `lib/types/core/llm/public.d.mts` (a source mapping fails with TS6059), so `build:prod` builds the root before the plugins. Rejected: static value import from the plugin: `@decaf-ts/harness/*` does not resolve from a built plugin (`ERR_MODULE_NOT_FOUND`), and a second copy of core would split the credential resolver and environment state |
| 2. Adapter without listing | `LlmSelector.registerAdapter(id \| "*", ctor): () => void`; the plugin registers one adapter, `ChatCompletionsLlmService` (protocol `openai-completions`), as `"*"`, and none under a vendor id (owner, 2026-12-22); order: contribution `service`, `mock`, adapter for the id, adapter `"*"` (registered row or a configured base URL), unbound service; `LlmSelector.rebind()` | registering built-in contributions from the plugin: a contribution is listed, which is what this removes |
| 3. Draft model listing | `POST /providers/models` as in Surface; a stored credential goes only to the stored base URL of that row | listing by row id only: the user cannot pick models before saving |
| 4. Screen ownership | `@decaf-ts/harness-providers/ui` exports `DcfHarnessProvidersListComponent` (`plugins/providers/src/ui/components/list/list.component.ts`: add, edit, test, remove, set default), `DcfHarnessProvidersFormComponent` (`components/form/form.component.ts`) and the moved cards; transport token `PROVIDERS_TRANSPORT`; `DcfHarnessProvidersPage` in `src/frontend/src/app/pages/settings/` is a thin page assembling them; section `providers` has `plugin: "providers"` | one plugin component that is the whole page: the app cannot assemble it differently |
| 5. Stored provider row | `shared/models/CustomProvider` (`@table("harness_provider_settings")`) with `protocol: 'openai-completions' \| 'openai-responses' \| 'anthropic-messages' \| 'google-generative-ai'` (required, default the first) and `models: CustomProviderModel[]` `{ id (required), name?, contextWindow?, maxTokens? }`; `apiKey` is a `@transient()` form property, the row keeps `credentialRef`; no generated CRUD route (`expose("never")` from the bundle) | a second table or a second model for models or form: the owner asked for one row per provider |
| 6. Context window by route | `LlmProviderContribution.contextWindows?: Record<modelId, number>`; `LlmSelector.contextWindow(provider, model)`; the agent loop appends the existing `request/context` `{ contextWindow }` after `request/header`, falling back to `resolveContextWindow(model)`; compaction uses the session pressure projection's window | `configureContextWindow(model, window)`: global and keyed by model id, so two providers with one id collide |

## Criteria

### S1: Only registered providers are listed (P1)

The selector shows what the user or the operator explicitly configured.

**Acceptance Criteria**

1. WHEN the server boots with no `HARNESS__LLM__*` and no rows THEN `GET /ai/providers` SHALL return `[]` and a message SHALL answer 400 "No AI provider is configured"
2. WHILE only `DEEPSEEK_API_KEY` or `OPENAI_API_KEY` is set THEN the system SHALL list no provider
3. WHEN an enabled row exists THEN the list SHALL carry it with exactly the ids of its saved models; a disabled row SHALL NOT be listed
4. WHERE `HARNESS__LLM__PROVIDER`, `HARNESS__LLM__BASE_URL` and `HARNESS__LLM__MODEL` are set THEN the system SHALL list and run that provider; without `HARNESS__LLM__BASE_URL` it SHALL NOT list it
5. WHEN a user adds a provider with id `openai` or `deepseek` THEN the system SHALL create it (201), since no built-in holds those ids

### S2: Keys go only where they belong (P1)

**Acceptance Criteria**

6. The system SHALL send `HARNESS__LLM__API_KEY` (or `llm.apiKey`) only on a request whose address is `HARNESS__LLM__BASE_URL` (or `llm.baseUrl`), and SHALL NOT read `DEEPSEEK_API_KEY` or `OPENAI_API_KEY` as a credential
   - row without credential, any address -> no authorization from the environment; env key without base URL -> no request; blank resolved credential reference -> error, no environment fallback
7. The system SHALL keep `DEEPSEEK_API_KEY` and `OPENAI_API_KEY` out of child-process environments

### S3: The adapter is the plugin's, and no vendor code is left (P1)

Owner, 2026-12-22: the vendor adapters are removed instead of moved. One adapter per protocol serves every registered provider, whatever its id.

**Acceptance Criteria**

8. WHEN the providers plugin is active THEN the headless runtime (CLI, SDK, ACP bootstrap) SHALL stream through the plugin's adapter with the `HARNESS__LLM__*` configuration
9. IF no adapter exists for the configured provider THEN the boot SHALL succeed and a turn SHALL fail with `LlmServiceError` naming `@decaf-ts/harness-providers`
10. WHEN the built server boots with the built plugin THEN a turn on a saved provider row SHALL reach the row's address with the row's credential
11. The system SHALL enable `@decaf-ts/harness-providers` by default; disabled, `/providers` SHALL answer 404 and no row SHALL be listed
12. The package SHALL export `@decaf-ts/harness/llm`, and `src/` and `plugins/providers/src` SHALL contain no `DeepSeekLlmService`, `OpenAiCompatibleLlmService`, `OpenAiLlmService`, `DeepSeekHttpClient`, `DEFAULT_LLM_BASE_URLS`, `DEFAULT_LLM_MODELS`, `DEFAULT_LLM_API_KEY_ENV` or `DEFAULT_MODEL_FOR`; `LLM_MODEL_CATALOG` stays only as context-window metadata and feeds no provider list

36. A key that is blank or has white space inside SHALL be refused for every provider: with 400 when it is saved, and with no request when it comes from the environment or a reference

25. WHEN the plugin is disabled and enabled again at runtime THEN a turn SHALL fail naming the plugin while disabled and SHALL work after enabling, with no restart: the plugin awaits `rebind()` after registering its adapters and the selector unbinds when the active adapter is disposed

### S4: Models come from the provider (P1)

**Acceptance Criteria**

13. WHEN `POST /providers/models` reaches a host with `/models` THEN the system SHALL return `supported: true` and one record per listed model: `id`, plus `name`, `contextWindow`, `maxTokens` when the listing carries them
14. IF the host answers 404 or 405 THEN the system SHALL return `supported: false`; IF it answers 401 or 403 or times out THEN `supported: true`, `models: []` and a `reason`; IF the body is invalid THEN 400
15. IF `POST /providers/models` names a saved row but a different `baseUrl` THEN the system SHALL NOT send the stored credential
16. WHEN a row is saved with fetched or typed model records THEN a re-read SHALL return the same records and `GET /ai/providers` SHALL offer exactly their ids
26. IF a stored row has string models or no `protocol` THEN the system SHALL read them as `{ id }` and `openai-completions`, through the fs adapter, and keep listing the row
27. IF a create, update or listing request names `openai-responses`, `anthropic-messages`, `google-generative-ai` or an unknown protocol THEN the system SHALL answer 400; the generated CRUD route of the model SHALL answer 404
28. WHEN a row is saved with a typed API key THEN the stored row SHALL hold only the credential reference, and no view SHALL carry the key
29. WHEN two providers declare the same model id with different `contextWindow` values THEN each session SHALL report and compact by its own provider's value; a model without one SHALL use `resolveContextWindow(model)`

### S5: The providers screen (P1)

**Acceptance Criteria**

17. WHEN the user opens Settings, Providers with no rows THEN the list SHALL show an empty state with an add button
18. WHEN the user adds or edits THEN the form SHALL be drawn from `CustomProvider`'s `@uimodel`/`@uielement` metadata: row 1 provider ID (placeholder `acme-gateway`, hint "lowercase identifier starting with a letter") and display name; row 2 API protocol and base URL; row 3 API key, full width; then a "Models" section with "Fetch available models" right of its title and "+ Add model" below the list
19. WHEN the user opens the protocol select THEN it SHALL show "OpenAI Chat Completions", "OpenAI Responses", "Anthropic Messages", "Gemini API" with only the first selectable, and SHALL never set it from the address
20. WHEN the user saves THEN the list SHALL show the new values, and an untouched key field SHALL keep the stored key; the base URL accepts https only
21. WHEN the user removes a row THEN the screen SHALL ask for confirmation naming the pinned sessions, and remove it only on confirm; test and set default SHALL work from the list as before
22. WHILE the plugin is disabled the settings section SHALL open and offer to enable it without calling `/providers`
30. WHILE the base URL is empty "Fetch available models" SHALL be disabled; WHEN pressed otherwise THEN it SHALL send the form's unsaved address, protocol and key and open a dialog with search, checkboxes and select all
31. WHEN the dialog opens THEN every listed model SHALL be checked if the current list is empty, else only those already in it
32. WHEN the user confirms THEN checked models SHALL be in the list, unchecked listed ones SHALL leave, rows the listing does not name SHALL stay, and a row already in the list SHALL keep the user's values
33. WHEN the user presses "+ Add model" THEN an empty row SHALL be added to type by hand; IF the listing is unsupported THEN typed rows SHALL still save
34. WHEN the screen is moved THEN the routing, budget, model-catalog and settings-form cards SHALL still render with the same controls and outputs as before
35. The plugin's `ui/` folders and files SHALL be short (`list/list.component.ts`, `form/form.component.ts`, no `harness` or `providers` in the name) and classes SHALL be `DcfHarness<Name><Type>`; the page `DcfHarnessProvidersPage` SHALL live in the app, not in the plugin

### S6: Saved data survives (P1)

**Acceptance Criteria**

23. IF the saved default or a session names `openai` and no such row exists THEN both SHALL stay unchanged on disk, and a message naming `openai` SHALL answer 400 "is not configured"

### S7: Records (P2)

**Acceptance Criteria**

24. The root `AGENTS.md` decision 2, `src/core/AGENTS.md` and `PARITY.md` SHALL describe the new ownership

## Out of scope

| Excluded | Why |
| --- | --- |
| Reorganizing `src/` into backend/frontend/shared | a later task, owner's order |
| Third-party model catalogs such as models.dev | owner's order |
| Subscription login, subscriptions, local CLIs or their credential reuse | API key only, owner's order |
| Provider quota, balance and token usage | owner's order |
| Clients for `openai-responses`, `anthropic-messages`, `google-generative-ai` | listed in the select, not selectable yet |
| Editing the repository skills | owner's order |
| modlens' own OpenAI settings | its own capability, not a provider registration |
| New wiring for the routing and budget cards | they move as they are; the page does not call those APIs today |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Headless configuration | `HARNESS__LLM__*` keeps working, but now needs `HARNESS__LLM__BASE_URL` and `HARNESS__LLM__MODEL` | an environment key must never go to a vendor default, and no vendor default is left anywhere | n |
| User with only `DEEPSEEK_API_KEY` | the provider disappears; no automatic migration; `PARITY.md` and the empty state say to add it in Settings | a migration would send that key to the vendor. Alternative: seed a disabled DeepSeek row | n |
| Saved `openai` default or session | nothing rewritten; a turn with no named provider still follows the existing fallback (first configured, or the booted one) | no data loss; adding a row with id `openai` restores it. Alternative: refuse the turn | n |
| Old page's routing, budget, catalog and settings-form cards | moved into the plugin's `ui/`, nothing removed, behaviour unchanged (their static metadata table stays display-only) | owner: move the screen, remove nothing | y |
| Names of the moved cards | `components/routing/`, `budget/`, `catalog/`, `settings/` with `DcfHarnessProviders{Routing,Budget,Catalog,Settings}Component`; a card that does not split cleanly stays one component named by the same rule | the owner's naming rule; the split itself was not dictated | n |
| File of the app page | `src/frontend/src/app/pages/settings/providers.page.ts`, replacing `providers-settings.component.*` | the class name was given, the file name was not | n |
| `REASONING_EFFORTS`, pricing, context-window tables keyed by id | stay: metadata, not registration | they never list a provider | n |
| Third-party `@llmProvider` plugins and `mock` | listing rule unchanged | installing the plugin is the registration | n |
| `maxTokens` and `name` of a model record | stored and shown in the form; not sent on requests nor used as selector labels | only `contextWindow` was asked to reach a calculation | n |
| Listing field names | `name`/`display_name`; `context_window`/`context_length`/`contextWindow`; `max_output_tokens`/`max_completion_tokens`/`max_tokens`; anything else is left empty | `/models` has no standard for them | n |
| Operator sets `HARNESS__LLM__BASE_URL` to a vendor address | the env key is sent there | the operator's explicit address, not a default | n |

**Open questions:** none - all resolved or logged above. `src/ui/harness/providers/` ends empty and goes away, because everything in it moves to the plugin; nothing is dropped.

Settled 2026-12-22 by the owner: the list and form pieces are `list/list.component.ts` = `DcfHarnessProvidersListComponent` and `form/form.component.ts` = `DcfHarnessProvidersFormComponent`; the page `DcfHarnessProvidersPage` is thin and lives in `src/frontend/src/app/pages/settings/`; other pieces follow the same naming rule.

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` | the providers plugin's layout, registration and persistence rules |
| `harness-ui-components` | where the moved screen lives and its wiring |
| `decaf-angular`, `decaf-angular-component` | structure of the new and moved components |
| `decaf-angular-styling`, `decaf-code-smells` | classes and markup of the screen |
| `decaf-angular-testing` | the screen specs C17-C22 |
| `typescript`, `angular` | the core seam and the Angular wiring |
| `accessibility-audit`, `frontend-design` | the screen's quality floor |
| `spec-lean` | build and commit discipline |

## Sources

- ai-memory `prompts/providers-plugin-plan.md` (page 01a29f68-7472-7050-a852-228e651a4e7a) - non-binding for layout - the nine agreed items
- `workdocs/ai/artifacts/TICKET-22-12-2026-07-settings-fields-and-built-in-provider-save-api.md` - its built-in providers cease to exist and user rows are edited by the new screen; closed by this feature
