# Providers and usage

- Date: 2026-12-22
- Status: analysis. Providers is being built under
  `workdocs/ai/specs/features/providers-plugin-registration/`; usage has no spec yet.
- Method: source reading only, of this repository and of the owner's existing implementation of
  both products ("the reference" below). Neither was run for this analysis.

## 1. The two products

| Product | Answers | Depends on |
|:--|:--|:--|
| Providers | which AI providers exist, how to reach them, with which key and models | nothing |
| Usage | how much is left at each provider, and how many tokens were spent here | the providers and their keys, for the first half only |

Providers has three families, to arrive in this order:

1. **Custom**: an address and an API key. In progress.
2. **Subscriptions**: Claude, Codex, Copilot and Grok by login, with several profiles each.
3. **Local CLIs**: a turn runs in an installed CLI. `plugins/runners` already describes Claude Code,
   Codex and OpenCode, so whether it joins providers has to be decided first.

Size of the reference, without tests: usage about 7,100 lines, CLIs about 9,900, subscriptions
about 23,200.

## 2. Providers: custom

### 2.1 Before this work

- `HarnessProviderSettings` (`plugins/providers/src/models/provider.model.ts`, table
  `harness_provider_settings`) already keeps one row per provider: id, label, address, models as plain
  ids, default model, enabled, order and the credential reference. The key goes to the encrypted store.
- The add and edit form exists (`src/ui/harness/providers/harness-provider-manager`), written by hand
  and switched off in Settings (`providerManagement: false`). A provider cannot be added there.
- The connection test calls `/models` but only counts the entries, and only for a saved provider.
- The providers page carries a hard-coded table of context, price and latency by model name. It is
  not data and must not move with the screen.

### 2.2 What was agreed

| Subject | Decision |
|:--|:--|
| Model | `CustomProvider`, same table, one row per provider, any number of them |
| Protocol | field `protocol`, chosen by the user: OpenAI Chat Completions, OpenAI Responses, Anthropic Messages, Gemini API. It is never guessed: `https://host/v1` does not tell the format |
| Models | a list of `CustomProviderModel` records (`id`, `name`, `contextWindow`, `maxTokens`) inside the row; old rows with plain ids still read |
| Fetch models | from the unsaved form, through the server, with a dialog to choose |
| Add model | an empty row filled by hand |
| Form | drawn from the model by the renderer |
| Place | the plugin exports the finished list and form; `src/frontend` keeps a thin page |
| Address | `https` only |

### 2.3 Points of attention

- The server talks to a custom provider only as OpenAI Chat Completions. The other three protocols
  need one client each before they can be chosen.
- The context window drives the occupancy and the compaction of a conversation.
  `configureContextWindow` (`src/shared/session/projections.ts`) has no caller and is keyed by model id
  alone: two providers with the same model id would share one value.
- Each protocol lists its models in its own way:

| Protocol | Listing | Key |
|:--|:--|:--|
| OpenAI (both) | `{base}/models`, `data[]` | `Authorization: Bearer` |
| Anthropic Messages | `{root}/v1/models`, `data[]` | `x-api-key` plus `anthropic-version` |
| Gemini API | `{base}/models`, `models[]`; ids come as `models/<id>` | `x-goog-api-key` |

## 3. Usage: two halves in one product

### 3.1 Provider account: how much is left

- One reader per provider, all returning the same shape: plan, status, alert, and either a balance or
  quota windows (kind, used and remaining percentage, reset time).
- Twelve readers are connected: Z.ai, DeepSeek, OpenRouter, Moonshot, Kimi, MiniMax, OpenCode Go,
  Ollama, OrcaRouter, New API, Sub2API and a general one.
- Subscriptions report their windows from the login of each profile; the card switches profile.
- A provider without a key or login is never queried. It is listed only if it has history.
- An answer is kept in memory for 5 minutes (1 minute for subscriptions). Nothing is stored.
- Alerts at 20% and 5% left, or by amount when the account is a balance.
- Failures have a closed list of reasons (key refused, rate limited, timed out, unreadable answer), so
  no provider message or key reaches the screen.

### 3.2 Token usage: how much was spent here

- Adds up every session by local day, provider and model: input, output, cache read, cache write and
  the cache hit rate. Reading is incremental and runs again every 5 minutes.
- Shows today, this month and all time; a month heat map; the last 14 days; one day by model. All of it
  for every provider or for one.
- Exports CSV by day, CSV by session and one JSON.

### 3.3 Where it shows

- A side panel opened from any screen.
- A section in Settings with one card per provider.

### 3.4 Defects of the reference, not to be copied

| Defect | Consequence |
|:--|:--|
| The JSON export button points at a path the server does not register | the download fails |
| "Last success" and "data age" are never filled by the server | the fields never show |
| Budget calculation exists but nothing calls it | no budget is shown |
| Prices exist for DeepSeek only, and the panel shows no cost | cost is not usable |
| A failed query drops the quota windows read before it | the card goes blank on a passing error |
| History kept in a JSON file outside the persistence | against our persistence rule |

## 4. Usage: what this repository has

| Part | Situation |
|:--|:--|
| Balance, quota, reset time, profiles | missing |
| Tokens and cost per call | `CostService` (`src/core/cost/CostService.ts`), in memory, up to 10,000 rows: lost on restart |
| Model of that record | `CostRow`, table `harness_cost_rows`, with token, cache and cost fields; nothing saves it |
| Usage screen | `HarnessUsagePage`, contributed by `plugins/cost`; no route of the client opens it |
| Cost by project, task and agent, with CSV | `harness-cost-attribution.page.ts`, same folder |
| Budget and limit per provider | `GET`/`PUT /ai/budget`, with warning and stop thresholds; the providers page has the meter but Settings does not feed it |
| Price per model | small table in `src/core/ai/pricing.ts` |
| Heat map, 14 days, day by model, side panel | missing |

The budget meter is not the provider quota: it compares what the harness measured with a limit the user
set. The quota is what the provider answers.

## 5. Recommendation for usage

Not decided by the owner yet.

1. **A plugin of its own, grown from `plugins/cost`.** Half of the product is token history and works
   without any registered provider. The providers plugin owns registration, key and login; usage reads
   them and shows the result.
2. **Save `CostRow` first.** The calendar, the totals and the exports need a history that survives a
   restart. The session log also carries the usage of each answer, so older days can be rebuilt from it.
3. **Then the accounts, starting with Z.ai**, whose answer gives the 5-hour and weekly windows.
4. **Subscription windows only after subscriptions exist** in the providers plugin.

What it would keep:

| Data | Where |
|:--|:--|
| Tokens and cost per call | `CostRow`, one row per call |
| Balance and quota | memory of the server, short lived |
| Selected provider, profile and month | memory of the page |

## 6. Order

1. Custom providers (in progress).
2. Usage: saved history, screens, and accounts by API key.
3. Subscriptions, with their windows in usage.
4. Local CLIs, after the decision about `plugins/runners`.
