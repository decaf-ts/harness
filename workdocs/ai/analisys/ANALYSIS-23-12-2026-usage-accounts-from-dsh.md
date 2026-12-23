# Usage accounts: bringing the DSH code into the cost plugin

- Date: 2026-12-23
- Status: analysis. No product code was changed and no spec exists.
- Continues `ANALYSIS-22-12-2026-providers-and-usage.md`.
- Decided by the owner on 2026-12-23: Claude only through its installed CLI; no subscription login, for Claude or Codex;
  no other CLI for now. The whole list is in section 9.
- Scope: backend and API only, by decision of the owner. Section 5.4 only lists what the screens will reuse later.
- Method: source reading. No login file was opened, no provider endpoint was called and the DSH was not run.
- Paths starting with `usage/`, `subscriptions/`, `cli/` and `context/` are inside the DSH `src/`, at
  `tools/usage/`, `providers/subscriptions/`, `providers/cli/` and `tools/context/`. Paths starting with `ao/` are inside
  `backend/internal/` of the agent orchestrator (Go, Apache-2.0). Others are of this repository.

## 1. Conclusion

The logic exists and most of it can be ported. Its shape should not be: in the DSH the same question, "how much is
left in this account", is answered in six places. Here it becomes one flow with two owners.

| Owner | Has | Never has |
|:--|:--|:--|
| `plugins/providers` | keys, the Claude CLI and its quota, and the one cache of what was asked | the balance formats of each vendor by key |
| `plugins/cost` | the readers of the accounts by key, the common answer and the routes | a key, a token or a login file |

`dsh` is the version to port. `ng-harness` has the same usage tool without vault references and without the later
interface fixes (last change 2026-10-14, against 2026-12-14). Their readers are identical.

## 2. Where the DSH is fragmented

| Piece | Where | Effect |
|:--|:--|:--|
| Key readers | `usage/host/accounts/service.ts:156` | cache of 5 minutes, own error mapping |
| Login bridge | `usage/host/accounts/subscriptions.ts:91` | a second path inside the same function, with other rules |
| Login probe | `subscriptions/usage-probe.ts:65` | a second cache, of 1 minute |
| Probe of the CLI profiles | `cli/clis-profiles.ts:483` | a third cache, over a second set of profile folders |
| Quota for the account pool | `subscriptions/providers/pool-usage.ts:82` | a fourth cache, the only one that handles failures well |
| DeepSeek balance | `context/host/balance.ts:153` | a second reader of the same endpoint |

Defects that come from this, not to be ported:

1. **A quota read never renews the login.** The probe reads the file of the profile (`usage-probe.ts:75`) and both
   fetchers use the token as it is (`claude.ts:340`, `codex.ts:349`). Renewal belongs to the chat and saves into
   another file: `accounts.ts:191` writes the store, while the profile file is written only at login
   (`profiles.ts:431`). A profile created by browser login therefore loses its quota once its first token expires.
2. **A failed login looks healthy.** The probe turns every failure into `supported: false` and the account is
   returned with `status: 'ok'` and no windows (`service.ts:603-617`).
3. **Key refused and rate limited are never reported.** The request throws `HTTP <status>` (`service.ts:658`), but
   the mapping reads `providerStatus` (`service.ts:285`), which that error does not have. Every HTTP failure becomes
   `unavailable` with reason `unknown`.
4. **A failure clears the quota windows** (`service.ts:691-702`): only the balance is kept.
5. **The scope of a window is lost.** Claude can report a window for one model (`claude.ts:319`); the bridge drops
   the name (`subscriptions.ts:59-67`), so several weekly bars look the same.
6. **Refresh does not refresh a login**: `force` is not passed on (`service.ts:596`).
7. **The region can be sent as a key.** Without a key, the loop over all `refs` (`service.ts:583`) takes the first
   that has a value, and `region` is one of them (`zai.ts:9`).
8. **Renewing the Codex login of the terminal may sign the terminal out.** `refreshCodex` (`subscriptions/host.ts:597`) does not
   write back to the file of the CLI. Claude does (`claude-code-creds.ts:187`). Codex rejects a reused refresh token
   (`codex.ts:94`), so the CLI can be left with a spent one. Read from the code, not reproduced.

## 3. Codex and Claude by login in the DSH

Reference only: this path is not ported. The Claude CLI is in section 5.2.

| | Codex | Claude |
|:--|:--|:--|
| Login of the CLI | `$CODEX_HOME/auth.json`, else `~/.codex/auth.json` (`profiles.ts:357`) | `$CLAUDE_CONFIG_DIR/.credentials.json`, else `~/.claude/` (`profiles.ts:361`); on macOS the Keychain first (`claude-code-creds.ts:80`) |
| Fields read | `tokens.access_token`, `refresh_token`, `expires_at`, `account_id`, `id_token` (`profiles.ts:290`) | `claudeAiOauth.accessToken`, `refreshToken`, `expiresAt`, `scopes`, `subscriptionType` (`profiles.ts:304`) |
| Own login | browser OAuth with PKCE and a local callback (`oauth-flow.ts`) | the same |
| Renewal | `POST https://auth.openai.com/oauth/token` (`codex.ts:262`) | `POST https://claude.ai/v1/oauth/token` (`claude.ts:247`) |
| Quota | `GET https://chatgpt.com/backend-api/wham/usage` (`codex.ts:287`) | `GET https://api.anthropic.com/api/oauth/usage` (`claude.ts:277`) |
| Headers | bearer, `chatgpt-account-id`, `originator: codex_cli_rs` (`codex.ts:360`) | bearer, `anthropic-beta`, and a `user-agent` that presents itself as the Claude CLI (`claude.ts:351`) |
| Windows | `rate_limit.primary_window` and `secondary_window` | `limits[]`, or the older `five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet` |
| Kind | by duration: 18000 s is 5 hours, 604800 s is a week; the position is not reliable (`codex.ts:310`) | `session`, `weekly_all`, `weekly_scoped` (`claude.ts:316`) |
| Reset | `reset_at` in seconds, or `reset_after_seconds` | `resets_at`, a date text |
| Plan | `plan_type` in the answer | not in the answer; `subscriptionType` of the login |
| Month or cost | not read | not read |

**The login is not made for the quota.** In the DSH, Codex and Claude are complete providers: the same account lists
models, answers the chat and is asked for its quota. This is what the login code serves:

- **Signing in** first takes the login of the installed CLI, and only opens the browser if there is none
  (`subscriptions/host.ts:383`). A code can also be pasted (`subscriptions/host.ts:502`).
- **Every use except the quota goes through `AccountTokenManager.session()`** (`accounts.ts:214`): it renews 5 minutes
  before the end, and the chat renews and tries again once after a 401 (`codex.ts:851`).
- **A Claude login taken from the CLI is kept in step with it**: before renewing, the file of the CLI is read again;
  after renewing, it is written back (`claude-code-creds.ts:187`), and a timer repeats the check every 5 minutes
  (`subscriptions/host.ts:1051`). Codex has no such step.
- **The quota also chooses the account.** With two or more accounts of one provider, the pool prefers the one whose
  quota would be lost first and leaves out one with a window at 95% or more (`pool-usage.ts:20`).
- The programs `codex` and `claude` used as CLIs have a second, separate set of profiles (`cli/clis-profiles.ts`).

**Profiles.** One folder each, `profiles/<provider>/<slug>/auth.json`, plus an `index.json` with the name and the
active one (`profiles.ts:59`). The `terminal` profile is a link to the file of the CLI (`profiles.ts:343`).

**Concurrency.** Renewals share one promise per account (`common.ts:360`) and a lock file between processes
(`refresh-lock.ts:61`), because each refresh token is good for one use.

## 4. Readers by key

One reader is a URL builder, optional headers and a parser (`service.ts:148`). Every answer has the same shape
(`types.ts:63`): plan, status, alert, and either a balance or windows of `kind`, `usedPercent`, `remainingPercent`
and `resetsAt`. Alerts start at 20% and 5% left (`service.ts:305`).

| Reader | Path | Gives |
|:--|:--|:--|
| Z.ai plan | `/api/monitor/usage/quota/limit`, key without `Bearer` | 5 hours, week, plan |
| Z.ai balance | `/api/paas/v4/balance` | balance |
| DeepSeek | `/user/balance` | total, granted, topped up |
| OpenRouter | `/api/v1/credits` | total, used, remaining |
| Moonshot | `/v1/users/me/balance` | available, cash, voucher |
| Kimi coding | `/coding/v1/usages` | windows |
| MiniMax | `/v1/api/openplatform/coding_plan/remains` on `www.minimax.io` | windows |
| OpenCode Go | `/zen/go/v1/usage` | windows |
| Ollama Cloud | `/api/usage` | windows |
| OrcaRouter | `/v1/balance` | paid, free and promotional credit |
| New API | `/api/user/self` | quota and used, divided by 500,000 |
| Sub2API | `/user/balance` | balance |
| General | `/user/balance` | balance, by common field names |
| Declarative | configured JSON pointers | exists, but is not in the table that runs |

Points that need care:

- **Missing data becomes zero** in several balance parsers (`deepseek.ts:27`, `openrouter.ts:26`, `general.ts:20`).
  A changed answer would show "0 left" with a critical alert. Here a missing number is an unreadable answer.
- **OpenRouter prefers a management key** (`openrouter.ts:9`). Whether a normal key reads the credits was not tested.
- **MiniMax asks the quota on its site host.** If the registered address is another host, the rule "only the
  address of that provider" refuses it. It stays out until the owner decides.
- **Matching.** The DSH finds the reader mostly by a fixed route id (`provider-identity.ts:63`). Here the user
  chooses the id, so the match is by host. Only four hosts are in its host rule (`provider-identity.ts:108`); the
  others come from the default hosts of the readers.
- The answers were not checked against the live services.

## 5. The fit

```
GET /cost/accounts  ->  UsageAccountsService  ->  one common answer for every account
                                 |
                                 v
                        ProvidersService (one cache)
                          key account    queryAccount(id, { path, auth })   fixed host, key added here; cost reads the body
                          Claude CLI     cliUsage(id)                       asks the installed CLI; answers plan and windows
```

### 5.1 Contract offered by the providers plugin

In `plugins/providers/src/shared`, types only:

```ts
interface ProviderAccount {
  id: string;                 // provider id
  kind: "key" | "cli";
  label: string;
  origin?: string;            // https://host of a key account, for the reader to match
  signedIn: boolean;
  plan?: string;
}

interface AccountQuery { path: string; auth?: "bearer" | "raw" }

type AccountAnswer<T> =     // T: the body for a key; { plan, windows } for the CLI
  | { ok: true; value: T; at: number; stale?: boolean }
  | { ok: false; reason: AccountFailure; retryAfterMs?: number };
```

`ProvidersService` gains three functions:

- `accounts()` lists the accounts.
- `queryAccount(id, query)` is for accounts by key.
- `cliUsage(id)` is for the Claude CLI (5.2). It answers windows already read, because only the CLI knows its format.

Rules:

- By key, `GET` only. `path` starts with `/`; the final URL must have the origin of the account.
- No redirect, a time limit, a size limit, JSON only.
- One cache for both, ported from `PoolUsageTracker`: shared request, last good answer kept on failure and marked
  `stale`, wait time of the provider respected also on a forced refresh.
- No error, log or answer carries the key, the token or a header.
- `AccountFailure` is a closed list: `unauthorized`, `signed-out`, `renewal-pending`, `not-installed`, `rate-limited`, `timeout`, `blocked`,
  `unreadable`, `unavailable`.

Most of it exists. `requestListing` (`connection-test.ts`) already resolves the key and sends one request through the
egress policy without redirects; the size limit is new. On the branch `feat/provider-api-formats`, `keyOfRow` also refuses a key whose
provider changed address in the meantime. `queryAccount` should reuse both, so **that branch has to be merged first**.

Two consequences:

- The provider set by environment variables has no row, so it has no account in the first version.
- `plugins/providers/AGENTS.md` says "no vendor code". The readers respect it, since they live in `cost`. The Claude CLI
  does not: the rule gains the exception `plugins/providers/src/cli/backend/<cli>/`.

### 5.2 Claude CLI

#### Where the quota comes from

The DSH does **not** ask the CLI. Its CLI profiles read the credentials file and call the web address directly
(`cli/clis-profiles.ts:483`), with no other way before or after. Who asks the CLI is the agent orchestrator:

- It starts `claude --output-format stream-json --verbose --input-format stream-json` in a temporary folder and writes one
  `control_request` of subtype `get_usage` (`ao/adapters/agentaccount/claude.go:223`). No prompt is sent.
- The CLI reads the limits with its own login. The program that asks never sees the token.
- The answer has 5 hours, week, week by model and paid use beyond the plan, with percentage and reset.
- Who is signed in, and the plan, come from `claude auth status --json` (same file, `Identity`).
- There is no fallback to the web address. A failure keeps the last reading (`ao/service/agentaccounts/service.go:356`).
- It skips the question while the stored token is expired and renewable, because two processes renewing the same login
  can sign the account out (`claude.go`, `renewalPending`). For that it looks at the stored login.

The same question exists in the Agent SDK that the DSH already uses, in a method marked experimental
(`usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET`). The SDK also declares a `SDKRateLimitEvent`, with type,
percentage and reset, that can update the reading during a conversation at no cost.

#### How each one runs the conversation

| | DSH | Agent orchestrator |
|:--|:--|:--|
| Way | Agent SDK, one `query` per message (`cli/drivers/claude-sdk.ts`) | `claude-agent-acp`, an ACP bridge over Node (`ao/adapters/chatdriver/claudeacp/driver.go`); also a terminal mode |
| Process | starts and ends with each message | stays alive for the whole conversation; survives a restart of the program (ADR 0003) |
| Next message | starts the CLI and resumes its session | goes to the live process |
| When idle | nothing is running | can be stopped after 10 minutes (an option) and resumed later (`ao/service/chat/hibernate.go`) |
| Tools of the CLI | seen as short text lines | seen as tool calls, with diffs, plans and background tasks |
| Approval | `canUseTool`, decided by the sandbox mode and the approval service | permission request of the protocol, or the mode of the CLI |
| Settings of the user | none is loaded (`settingSources: []`). The program lists the MCP servers and skills that Claude Code already has, and the user turns on which ones go; `CLAUDE.md` is read by the program | all: login, settings, MCP servers, hooks and instructions stay those of the user |
| Models | a button fetches them, also by itself the first time the CLI is opened; the user marks which ones the harness offers (`cli/client/tabs/models-tab.tsx`, `section.tsx`). For Claude the answer is a list written in the code (`cli/host.ts`, `CLAUDE_MODELS`) | list of the provider, plus the aliases of the CLI |
| Reasoning | a level per message, among those of the model; Claude has low, medium and high fixed in the code (`cli/reasoning-metadata.ts`) | a level per session, among those the model announces |
| Accounts | folder with a copy of the credentials | folder used as `CLAUDE_CONFIG_DIR`, signed in with `claude auth login` in a terminal; history, skills and commands linked to the folder of the user |

The live process avoids starting the CLI for every message, so it should be the faster one. Nobody measured it here:
the first slice of the conversation must measure both.

#### Proposal

Both ways through the Agent SDK, over the installed `claude`. The SDK accepts messages into an open `query`, and can
change model and interrupt it. That gives the live process of the orchestrator without the ACP bridge, its second
process and its own Node runtime, and keeps the DSH driver as the base.

| Way | Process | When |
|:--|:--|:--|
| `live` | one per conversation | default |
| `turn` | one per message | fallback, or chosen in the configuration |

- **Fallback** only when `live` fails before any text, reasoning or tool: the message is sent once more by `turn`. After
  any output the error is shown, because repeating would run the tools twice. The DSH has the same rule for a lost
  session (`runClaudeTurn`).
- **End of a live process**: after 10 idle minutes, when the conversation is archived, when the plugin is turned off and
  when the server stops. The next message resumes the session of the CLI. The whole process group is ended, as in the
  DSH (`scheduleTeardown`).
- **The session id of the CLI** is a record (`@table`), one row per conversation. The DSH keeps it inside the settings.
- **No separate process that survives the server**: that is most of the orchestrator's code and is not needed now.

**Quota**, in this order, never through the web address, which would need the token:

1. The CLI (`get_usage`), through a live process if there is one, or a short one. Kept 5 minutes.
2. The last reading, with its time, marked `stale`.

**One entry class and one contract** (decided on 2026-12-23). The code of the DSH is copied and organised; no provider
package of a third party is installed. In the DSH the choice of the CLI is spread over more than 30 points in five files
(`adapter.ts`, `host.ts`, `provisioning.ts`, `binary-resolver.ts`, `reasoning-metadata.ts`), and its contract,
`FamilyDriver` (`cli/drivers/types.ts`), is no longer used by any CLI. Here:

```
plugins/providers/src/
  index.ts                 bundles: providersBundle and cliBundle
  backend/ shared/ ui/     the providers by key, as today
  cli/                     its own structure and its own entry
    index.ts               exports cliBundle
    shared/                contracts and models, used by the server and the screens
    backend/               CliService (the entry), CliDriver (the contract), CliGate, claude/
    ui/                    the tab "CLIs" of the providers screen
```

It is one plugin with two entries, so both go on and off together; each CLI has its own switch. `src/cli` may import
`src/shared`, never the other way. The folder `src/backend/cli` at the root of the repository is another thing, the
`harness` command line, and is not touched.

**Profiles.** In the DSH, `terminal` is a link to the login of the computer, or a copy on Windows when the link is
refused (`terminal-credential.ts`), and the conversation runs on the login of the computer itself (`claudeConfigDirFor`
returns nothing for it). The others are folders in the home of the harness with a copy of an existing login
(`duplicateCliProfile`). Here: `terminal` uses the login where it is, with no link or copy; the others are folders too,
signed in by `claude auth login`, because a copy shares a renewal token that works once. Name, account, plan and default
go to the database. Secrets the user types go to the encrypted store of the harness.

```ts
interface CliDriver {
  readonly id: string;                                   // "claude"
  readonly command: string;                              // name searched on PATH
  status(config: CliConfig): Promise<CliStatus>;         // installed, version, signed in, plan
  models(config: CliConfig): Promise<ProviderModelRecord[]>;
  usage(config: CliConfig): Promise<CliUsage>;           // plan and windows
  turn(request: CliTurn): AsyncIterable<CliChunk>;       // one process per message
  open?(request: CliOpen): Promise<CliConversation>;     // live process, for the CLI that has one
}
```

| `CliService`, the same for every CLI | the driver, only what is its own |
|:--|:--|
| configuration, session ids, choice between `live` and `turn`, fallback | how the program is started and its options |
| gate: sandbox mode and approval | how the program asks for permission |
| end of the process, idle time, limits | reading its output into `CliChunk` |
| cache of the quota | asking for quota, models and login |

A new CLI is one folder and one line in the registry, with no `if` by name outside its driver. A test runs the same cases
against every registered driver. `CliChunk` is `DriverChunk` of the DSH.

`ai-sdk-provider-claude-code` (MIT) and `subagent-claude-code` of the upstream are references for what the DSH does not
have, such as the live process. What is copied from them keeps its notice. The official Agent SDK stays, because the
driver of the DSH is written over it.

**Models and reasoning**, as in the DSH, with what the providers plugin already has:

- The user fetches the models, turns on the ones to use in the harness, orders them and chooses the reasoning level in
  the chat. A new fetch adds what is missing and keeps what was chosen.
- The list is the same `CustomProviderModel` of the providers by key: it already has `enabled`, order,
  `reasoningEfforts` and context window. The fetch button, the switch of each model and the edit window also exist
  (`plugins/providers/src/ui/components/models`). No new model and no new component.
- The answer comes from the CLI and not from a list in the code: `supportedModels()` of the SDK gives id, name,
  description and the reasoning levels of each model, up to `xhigh` and `max`. A model released later appears without a
  new version of the harness. If the CLI does not answer, the stored list stays.
- As in the DSH, the first fetch is automatic and its models come turned on. By key they come turned off, because those
  lists can have hundreds.

**Configuration.** The login is always the one of the CLI.

| Field | Content |
|:--|:--|
| command | path of `claude`; empty means found on `PATH` or in the usual folders |
| models | the list above; the first one turned on is the default |
| way | automatic, `live` or `turn` |
| MCP servers | which ones go to the CLI: those of the harness, and those found in Claude Code that the user turns on |
| environment, time limit | variables of the CLI, with secrets in the encrypted store; limit of one message |
| isolated | on by default; see below |
| folder | `CLAUDE_CONFIG_DIR`; empty is the user's own. Several accounts later are several folders |

**Isolated** is a choice of the owner of the harness (decided on 2026-12-23):

| | What the CLI follows | Reference |
|:--|:--|:--|
| on | only what the harness gives: its instructions and what was turned on in the fields above. Nothing of Claude Code is loaded by itself (`settingSources: []`) | DSH |
| off | the configuration of Claude Code, inherited as in the terminal, with no source left out | orchestrator |

With it off, what the Claude configuration already allows runs without the harness asking. The field says so.

The permission is **not** a field. In this harness it belongs to the conversation (binding decision 15), so every tool of
the CLI passes one gate, ported from `claudeCanUseTool`: it asks `harness-sandbox-policy` for the mode and
`harness-approval-broker` for the answer. The CLI never receives `bypassPermissions`.

Points that the spec must settle:

1. **What reaches an isolated CLI.** In the DSH the MCP servers go through the SDK and work. The skills turned on do not
   seem to reach Claude: they are written as a `skills` key in `.mcp.json` (`cli/provisioning.ts`), and the driver never
   passes them. That file is also written inside the project of the user, which the SDK makes unnecessary: not ported.
   How skills are given to an isolated CLI has to be tested.
2. **Commands of the CLI run outside our sandbox.** In a confined mode every command asks, and the prompt says that it
   runs without isolation.
3. **Environment.** The CLI must not receive the variables of the harness nor the keys of the providers. The lists of
   `claude-home.ts` also remove what would change its account or model.
4. **Tools of the harness** are not seen by the CLI: it uses its own. Offering ours through MCP is a later step.
5. **Calls that are not a conversation** (workflow, evaluation) run in `turn`, without tools.
6. **The adapter has no address.** `BaseLlmService` was made for a web provider; the CLI needs its own `stream` and a
   provider without `baseUrl`. It should be a new adapter class, with no change to the others.
7. **Expired token.** Whether to read only the expiry of the stored login, as the orchestrator does, or to ask only
   through a live process.
8. **`plugins/runners` already lists "Claude Code"** as a runner, but `RunnerService` starts no process. The CLI is a
   provider here; that entry must not become a second way.

### 5.3 Cost plugin

`plugins/cost` today is only `src/index.ts` and `src/contracts.ts`. It takes `src/shared` and `src/backend`, copied from
`plugins/dummy`; `src/ui` comes with the screens.

| Part | Content |
|:--|:--|
| `shared/` | the types of `types.ts`, with `scope` in the window |
| `backend/readers/` | one table for the accounts by key: hosts, path, `auth` and parser |
| `UsageAccountsService` | joins accounts by key and the CLI in one answer and gives the alert; no cache of its own |
| Routes | `GET /cost/accounts`, `GET /cost/accounts/:id?refresh=1`. The history is a route of core: `GET /ai/cost/days?from=&to=&provider=`, beside `/ai/cost` and `/ai/cost/totals`, so it works with the plugin off |
| Settings model | only when there is an option to keep, for example the alert limits. The first version needs none |

- The plugin enters `DEFAULT_ENABLED_PLUGINS` (`src/backend/core/config.ts:286`).
- Balances and windows stay in memory. They are not history.
- The service finds `harness-providers` when it is called and imports only its types. No `dependsOn`: with providers
  off there are no accounts, and the history still works.
- An account without a reader is listed as "no quota information". The general reader is not a silent fallback: it
  would send the key to a guessed path.

### 5.4 Later: what the screens reuse

Out of this plan. Listed so that no component is created twice:

| Need | Already exists |
|:--|:--|
| Spending of today and of the month, by day, month or quarter, by model and project, cache hit, CSV and JSON export | `HarnessCostAttributionPage`, in `src/ui/harness/usage`; no route opens it |
| Bar per provider with colour by level | the limits card of that page (`providerLimits`), from 75% and 95% |
| Quota bar, state, no data | `ngx-decaf-progress`, `badge` and `empty-state` of the library |
| Card and page of the settings | components of `plugins/core/src/ui/components/settings` and a `HarnessLayoutModel` |
| Month by day | library `charts` or `calendar`; whether one can colour each day was not checked |

At most one new component is expected: the rows of one account, inside the existing card.

### 5.5 History

`CostService` stays in core: it also serves the budget and the workflows, and measuring must not stop when the
plugin is off. It starts saving `CostRow`. Before that:

1. **Cached tokens are counted twice** (`updateUsage`, `src/backend/core/llm/LlmService.ts:863`): `prompt_tokens`
   includes the cached ones and `computeCost` charges both. Saving first would store wrong costs for good. There is a
   ticket for it on the `feat/provider-api-formats` branch, which also changes that file: expect a small conflict.
2. **The row takes the id of the session event**, so replaying the log does not duplicate. Today it is random
   (`CostService.ts:237`).
3. **The budget is not touched**, by decision of the owner: it is a feature of the harness, outside this work.
   `BudgetService` reads `rows()` and `totals()`, so both keep answering only what is in memory. The saved history is
   read by a new function, used only by `GET /ai/cost/days`.
4. Old days can be rebuilt from the session log, but its `openai-completions` answers carry the double count too. The
   rebuild has to correct them, or leave the old days out.

An unknown price is shown as unknown, never as zero (`priceKnown` exists for it).

## 6. What to port

Lines are of the DSH source, without tests.

| Part | Lines | Verdict |
|:--|--:|:--|
| Parsers of the readers | 700 | almost as is; missing numbers become `unreadable` |
| Account types and alerts | 130 | almost as is, plus `scope` |
| Claude driver of the DSH (`claude-sdk.ts`) | 688 | base of `turn` and of the gate: almost as is |
| Live conversation over the same driver | about 300 new | the idea of the orchestrator, not its code (Go) |
| `_runClaude`, sessions and environment (`adapter.ts`, `session-registry.ts`, `claude-home.ts`) | 350 | rewrite over `BaseLlmService` and a model |
| `get_usage` and its windows (orchestrator, Go) | 200 | rewrite in TypeScript, about 100 lines |
| `PoolUsageTracker`, cache part | 150 | adapt: drop the scoring |
| Token helpers (`dayKey`, buckets, cache hit) | 60 | almost as is |
| Calendar data (`buildMonthHeatmap`) | 40 | later, with the screens |
| Price periods (`pricing.ts`) | 496 | later: DeepSeek only, but it knows peak hours, which our table does not |
| `accounts/service.ts` | 706 | rewrite, about 200 lines: the providers plugin replaces keys, vault and listing |
| Screens and CSS | 3,100 | out of this plan (5.4) |
| Login, renewal and quota of the subscriptions | 2,700 | do not bring, by decision of the owner |
| `cache.ts`, `collect.ts`, `scheduler.ts`, fold | 1,500 | do not bring: saved `CostRow` replaces them |
| CLI profiles by copied credentials (`clis-profiles.ts`) | 888 | do not bring: a profile is a folder of the CLI |
| `context/host/balance.ts` | 190 | do not bring: duplicate |
| `routes.ts` | 383 | do not bring: Nest controllers |

**Licence.** The cache comes from an MIT project by another author (`subscriptions/NOTICE.md`): its notice goes with the
ported part. From the orchestrator only behaviour is taken; copying code would need its Apache-2.0 notice. The Agent SDK
has terms of its own, and this repository is AGPL: it should be an optional peer of the plugin, not bundled. Not reviewed
by a lawyer.

## 7. Risks

| Subject | Known | Not known |
|:--|:--|:--|
| Terms of the Claude CLI | Anthropic's [legal page](https://code.claude.com/docs/en/legal-and-compliance) does not let a third-party program offer the login of the plan or keep its tokens. Here the user signs in on the CLI itself, and the harness never holds the token | the [Agent SDK page](https://code.claude.com/docs/en/agent-sdk/overview) also does not allow a product to offer the login or the limits of the plan without approval. Whether this use is covered is a doubt, mostly if the harness is distributed |
| Quota question | declared by the SDK as experimental | when it changes; the fields read by the orchestrator (`spend`) differ from the types of the SDK (`extra_usage`) |
| Two processes and one login | the orchestrator records accounts signed out by a renewal at the same time | how often it happens |
| Cost of the quota question | no prompt is sent | not run here: time and side effects were not measured |
| Balance answers by key | read from the code | not checked against the live services |

## 8. Order

Backend and API only. Each slice is tested through its route.

| # | Slice | Useful because | Needs |
|--:|:--|:--|:--|
| 1 | Count cached tokens once; save `CostRow`; `GET /ai/cost/days` | the history survives a restart | nothing |
| 2 | `accounts()` and `queryAccount`; backend of `cost`, on by default; Z.ai, DeepSeek and OpenRouter; `GET /cost/accounts` | balance and quota of the registered providers | the branch `feat/provider-api-formats` merged |
| 3 | `CliService`, the contract and the Claude driver: CLI found, configured and signed in or not; models fetched and turned on; `cliUsage` | models, 5 hours and week of Claude | 2 |
| 4 | Conversation through the CLI by `turn`, with the gate | Claude answers in the chat with the user's own login | 3 |
| 5 | `live` as default, with `turn` as fallback; both measured | faster messages | 4 |
| 6 | The other readers by key | one row and one test each | 2 |

`turn` comes before `live` because it is ready in the DSH and is the fallback of the other. Codex and the other CLIs enter
only after Claude proves the way: the entry and the contract exist from slice 3, with one driver.

Two specs: usage (slices 1, 2 and 6) and Claude CLI (3, 4 and 5).

The specs: `workdocs/ai/specs/features/usage-accounts/` and `workdocs/ai/specs/features/claude-cli-provider/`. Where this
analysis and a spec differ, the spec wins.

After this analysis the owner decided that `plugins/cost` becomes `plugins/usage` in the first round, and that the present usage
screens move into it with nothing new: read `plugins/cost` and `/cost/accounts` below and above as `plugins/usage` and
`/usage/accounts`.

## 9. Decisions of the owner

Taken on 2026-12-23:

- Claude only through its CLI; no subscription login; no other CLI now.
- A live process as default and one process per message as fallback.
- `isolated` is a setting, on by default. Off inherits the whole configuration of Claude Code.
- One entry class for the CLIs and one contract for all. The code comes from the DSH; packages of others are only a
  reference.
- Models fetched from the CLI by a button; the user turns on the ones to use, with their reasoning levels, as in the DSH.
- Quota from the CLI, then the last reading. Neither the web address nor the status line is used.
- `cost` on by default. The budget is not touched.

Recommended and not refused: the Agent SDK for both ways. The first step of slice 4 tests the live process; if it does
not work, the ACP bridge of the orchestrator is the other way.
