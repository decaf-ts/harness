[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-providers

The AI providers of the user for the decaf harness: saved providers with their models, the adapters of the four API formats that run them, and the settings screen

![Licence](https://img.shields.io/github/license/decaf-ts/harness.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/harness?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/harness?style=plastic)

[![Build & Test](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/harness.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/harness.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/harness.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/harness.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/harness.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/harness.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fharness%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-providers.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


### Description

The harness lists only the AI providers the user registered. This plugin keeps
them, runs the messages on them and gives the settings screen:

- a provider is one `CustomProvider` row: id, name, API protocol, base URL, key
  reference and models. The harness ships no vendor;
- four API formats. `ChatCompletionsLlmService` is the adapter of
  `openai-completions` and serves every id. `openai-responses`,
  `anthropic-messages` and `google-generative-ai` run on the AI SDK packages
  (they need Node 22), loaded when a provider of that format is first used;
- the models are read live from the provider or typed by hand. Their context
  window is the one the session uses;
- a key is stored in the encrypted secret store; the row holds the reference;
- the first-run onboarding window gets its default provider step here (`providers.onboarding`): Claude Code
  when it is installed and signed in, or a provider with a key, tested and set as the default.

The plugin is on by default. Off, its routes answer `404`, no saved provider is
listed, and a message fails naming this package.

## Activation

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest (`./lib/esm/index.js`, manifest id `providers`), in
`DEFAULT_ENABLED_PLUGINS`; `PLUGINS__DISABLED__N` turns it off. The default `source` loading mode reads the built package from
`plugins/providers` in place, so no npm-workspace symlink is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server; this plugin is on by default
node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md).

While enabled the plugin contributes the `providers` capabilities (`models`,
`services`, `controllers`, `events`, `llm`).

## What the plugin contributes

### Settings screen (`./ui`)

`ProvidersLayoutModel` (`src/ui/layout`) draws title, text, "Refresh providers" and "Add provider" with library
components (`top`), then one framed section of two columns (`main`), a quarter and three quarters with a line
between them, side by side from a window of 640px. Inside `main`, every part is named after a position:

| Position | What it is |
|:--|:--|
| `left` | `DcfHarnessProvidersListComponent`: the providers as tabs, each with a dot: ready, needs setup or turned off |
| `main`, `top` | `DcfHarnessProvidersPaneComponent`: name (renamed in place), switch, "Test connection", "Cancel" on a new provider, menu with Rename and Delete |
| `main`, `main` | the model `CustomProvider` (base URL, API format, key) drawn by the renderer (`ngx-decaf-crud-form`), with `ProvidersFormHandler` |
| `main`, `bottom` | `DcfHarnessProvidersModelsComponent`; its window is the model `CustomProviderModel` |
| `main`, `footer` | the pane: save notice, failed save |

There is no save button: a field saves when it is left or on Enter, a switch, a select and a model
at once, one request per provider at a time (the save queue of the settings,
`DcfHarnessSettingsSaveQueueService`). A new provider is a draft until its address is valid, then it is created by itself;
leaving before that discards it, and so does "Cancel", which is off while the creation runs.
When a creation passed the time limit, a provider the server stores for it after "Cancel" is removed. A stored key does
not follow the address to another host: the address waits until the key is typed. A typed key is sent with the
address it was typed for (`apiKeyOrigin`), and dropped when the address moves to another host; the server
refuses one that does not match.

The section has the tabs "Por chave" (this screen), "CLIs" and the ones of other plugins.

The tab "CLIs" (`CliLayoutModel`, `src/cli/ui/layout`) has the same shape and the same list, header and models.
The header says what is known of the CLI, with the command to run and a copy button when it is not installed or
not signed in, and the switch with its help. The form is the model `CliProvider`: a field saves when it changes,
with a retry when the server refuses it; "MCP servers" is one line for each (`name command arguments` or
`name address`, `#` before one that is off) and "Environment" one for each variable (`NAME=value`, `!` before a
secret one, whose value is not shown again). Under it, the profiles and the quota
(`DcfHarnessProvidersQuotaComponent`), then the models, which are only fetched and switched.

### What the application uses (`./ui/shell`)

`PROVIDERS_TRANSPORT`, `ProvidersTransport` and `ProvidersClient`, with no component. The chat, the
preferences and the Git and Workspace sections ask the available providers (`GET /ai/providers`) and the
default one through it. With the plugin off the list still answers and there is no default.

### Backend

The backend module is imported dynamically only when the context exposes the
server registration surface, so a host without it never loads Nest or the
service.

### API formats

| Format | Chat | Listing | Key header |
|:--|:--|:--|:--|
| `openai-completions` | `{base}/chat/completions` | `{base}/models` | `authorization` |
| `openai-responses` | `{base}/responses`, `store: false` with encrypted reasoning | `{base}/models` | `authorization` |
| `anthropic-messages` | `{root}/v1/messages` | `{root}/v1/models?limit=1000` | `x-api-key`; also `authorization` on a host other than `api.anthropic.com` |
| `google-generative-ai` | `{base}/models/{model}:streamGenerateContent` | `{base}/models?pageSize=1000`, models that generate content | `x-goog-api-key` |

`{base}` is the stored address. An Anthropic address may be typed with or without `/v1`; on the public
Gemini host `/v1beta` is added when the address names no version. The three AI SDK formats have no
fill-in-the-middle, and a level or request parameter a format does not take sends nothing. Signed thinking, thought
signatures and encrypted reasoning items are kept with the answer and sent back only to the same
provider, format and model.

`BaseLlmService.supportedParameters(model)` answers the request parameters a protocol takes:
`openai-completions` takes `responseFormat` (`response_format: { type: "json_object" }`), `seed`,
`frequencyPenalty` and `presencePenalty`, never `webSearch`; `openai-responses` and
`anthropic-messages` take `responseFormat` and `webSearch` (the OpenAI Responses search tool carries
`searchContextSize`; Anthropic `webSearch_20250305` and Google `googleSearch` take no size) and omit
seed and both penalties; `google-generative-ai` takes all five, except a Gemini 2.5 model, whose
capability lacks penalties, omits both penalties from the list and the request. Anthropic JSON mode
passes an open-object schema because the installed SDK ignores a `responseFormat` without one, which
makes it force the `json` tool.

| Surface | Description |
|:--|:--|
| `CustomProvider` | Persisted `harness_provider_settings` row: one custom provider. |
| `ProviderDefault` | Persisted `harness_provider_defaults` singleton row: the default provider/model. |
| `ProvidersController` | REST controller mounted at `/providers` while the plugin is enabled. |
| `ProvidersService` (`harness-providers`) | Decaf service that owns persistence, registration/unregistration, default-selection persistence, and the connection test. |
| Lifecycle events | `provider/added`, `provider/updated`, `provider/removed`, `provider/default-changed`, `provider/tested`, `provider/catalog-changed`. |
| LLM descriptors | Every enabled custom provider is registered with the selector and the contribution catalog; disabled rows are not registered. |

`GET /ai/providers` is not owned by this plugin: it is the core list of the
enabled rows registered here, plus the provider the environment configures.

## API contract

All routes are mounted at `/providers` only while the plugin is enabled.
Handlers pass the decaf request context and never return resolved key material.

| Method | Path | Body | Response |
|:--|:--|:--|:--|
| `GET` | `/providers` | - | `ProviderSettingsView[]`, sorted by `order` then `id`. |
| `POST` | `/providers` | `ProviderWriteRequest` | The created `ProviderSettingsView`. |
| `GET` | `/providers/:id` | - | One `ProviderSettingsView`; unknown ids are `404`. |
| `PUT` | `/providers/:id` | `ProviderUpdateRequest` | The updated `ProviderSettingsView`. |
| `DELETE` | `/providers/:id` | - | `ProviderRemovalResult` (deleted flag and sessions pinned to removed models). |
| `PUT` | `/providers/:id/settings` | `{ values: Record<string, unknown> }` | The updated `ProviderSettingsView`. |
| `POST` | `/providers/models` | `{ baseUrl, protocol?, id?, apiKey?, credentialRef? }` | `{ supported, models, reason? }`: the live listing of an address, saved or not. The stored key goes only to the stored address of the row `id`. |
| `POST` | `/providers/:id/test` | - | Secret-safe `ProviderConnectionTestResult`. |
| `POST` | `/providers/:id/test-model` | `{ model }` | Secret-safe `ProviderModelTestResult`: one minimal message to that model. |
| `GET` | `/providers/default` | - | The persisted `ProviderDefaultView`, or an empty response when unset. |
| `PUT` | `/providers/default` | `{ provider: string; model?: string }` | The persisted `ProviderDefaultView`. |

`ProviderSettingsView` carries `id`, `label`, `protocol`, `baseUrl`, `models`
(records `{ id, name?, contextWindow?, maxTokens?, enabled?, vision?,
reasoningEfforts?, reasoningParameters? }`; `enabled` appears only when `false`),
`defaultModel`, `enabled`, optional `order`, optional `credentialRef`, and
`hasCredential` plus timestamps. `credentialRef` is the stored reference token,
never a resolved secret. The connection-test result carries `ok`, `providerId`,
`url`, optional `status`, `latencyMs`, optional `models` count, optional
`reason`, and optional `timedOut`.

Validation failures are `400` (`ProviderValidationError`), an unknown
user-managed provider is `404` (`ProviderNotFoundError`), a duplicate or
reserved id is `409` (`ProviderConflictError`), and an egress refusal is `403`
(`ProviderEgressError`). Only the id `mock` is reserved. A provider id must start with a letter and contain only lowercase
letters, digits, dots, hyphens, or underscores (2-63 characters).

One rule settles the base URL in the form and in the server
(`src/shared/address.ts`): `http` and `https` are accepted on any host; without a scheme it gets
`https://`. Another scheme, a user, a query or a fragment is refused; a pasted full endpoint
(`.../chat/completions`) is cut to its base. A row stores `scheme` and the rest of the address apart;
requests and views carry the whole URL.

A stored provider with the address of the environment one (`HARNESS__LLM__*`), turned on or off, replaces
it: the environment provider leaves every list, and a saved default or a conversation that names it goes to
the stored provider. Delete the row, or change its address, and the environment provider is listed again.

## The CLIs of this computer

`src/cli` offers a program installed on this computer, which uses its own login, as a provider of the chat. It knows
Claude Code (`claude`, provider id `claude-cli`) and Codex (`codex`, provider id `codex-cli`). Claude Code runs over its
agent SDK; Codex runs the installed `codex app-server` over stdio (JSON lines), one process for each conversation or
message. A CLI starts off and
isolated. The ids and names shown come from one list, `src/shared/clis.ts`, read by `drivers.ts` and the first-run
window; a new CLI is a driver folder under `src/cli/backend/`, a line of `clis.ts` and a line of `drivers.ts`. With the
login of the computer, two things cannot be left out even when isolated or with project instructions off: the global
`AGENTS.md` and the command rules (`<CODEX_HOME>/rules/*.rules`) of Codex.

| Method | Path | Body | Response |
|:--|:--|:--|:--|
| `GET` | `/cli` | - | `CliSummary[]`: installed, version, signed in, account, plan, on. |
| `GET` | `/cli/:id` | - | `CliView`: the same, with the settings and the models. |
| `PUT` | `/cli/:id` | `CliUpdateRequest` | The `CliView` after it. Only the given fields change. |
| `POST` | `/cli/:id/models` | - | The `CliView` with the models the CLI announces. |
| `GET` | `/cli/:id/usage` | `?profile=&refresh=1` | `CliUsage`: the quota of the plan. |
| `GET`, `POST` | `/cli/:id/profiles` | `{ name }` | The logins of the CLI; a new one. |
| `PUT`, `DELETE` | `/cli/:id/profiles/:profile` | `CliProfileUpdateRequest` | The login after it; `{}`. |

An unknown CLI is `404`, a bad value `400`, and a CLI that is not installed or not signed in `409` where it has to be
asked. While a CLI is off, its models are not fetched (`409`) and its quota is the last known one, `stale`: nothing is
started.

A profile is a login of the user. `terminal` is the one of this computer; each other has a folder
`<harness home>/cli/<cli>/<id>/`, mode `0700`, where the user signs in with the command answered. A name has 1 to 64
characters and is not repeated. Two profiles on one account: the later one is `repeated` and answers no conversation.
The default one, `terminal` and one that is answering are not removed.

### Conversations

A conversation runs in the folder of its workspace, on the profile it started with, and resumes the session the program
keeps for it. The person's newest message reaches the program whole; the harness-only marks of skills and agent calls stay
out, an agent's own text is appended to the program's prompt, and with the project-instructions switch off
`claudeMdExcludes` leaves the instruction files (`CLAUDE.md`, `AGENTS.md`, their `.claude` copies and the rules) out while the project settings, permission rules and hooks stay
loaded (a program that cannot leave them out refuses the turn). The
program runs in the approval mode of the conversation, and a write to the data of the harness is refused in every one. A
write may name one file (`path`) or several (`paths`, moves included); one forbidden target refuses the whole write
without a question, and the approval names the real place of every target. A call marked `byMode` is decided by the gate
under the mode (a write inside the workspace passes in `edits` and `auto`; a command still asks), and the conversation
gives the driver in `protectedFolders` the real path of the persistence root and the protected folders, only the
persistence root in full access. The mode table of each program:

| Mode of the chat | Preset | Program | Who decides |
|:--|:--|:--|:--|
| Use agent permissions | `ask` | `default` | The harness, each action: a tool that only reads passes, anything else asks, also with `isolated` off. |
| Accept edits | `workspace-write` | `acceptEdits` | The program; what it asks goes to the person. |
| Auto-approve | `auto` | `auto` (`default` where it is not offered) | The program; what it asks goes to the person. |
| Bypass permissions (YOLO mode) | `danger-full-access` | `bypassPermissions` | Nobody. |
| - | `read-only` | `default` | As `ask`. |

Codex receives the mode only through its thread settings:

| Mode of the chat | Sandbox | `approvalPolicy` | Who decides |
|:--|:--|:--|:--|
| Use agent permissions, read-only | `read-only` | `untrusted` | The person, each write, command and tool that is not a read. |
| Accept edits | permission profile `harness` | `on-request` | Edits and commands inside the workspace run in the sandbox without a question; leaving the workspace, the network and `.git` ask the person; the hooks folder stays read only. |
| Auto-approve | permission profile `harness-auto` | `on-request` | The same, and the network and `.git` run without a question too; the hooks folder, `.git/config` and `.git/config.worktree` stay read only, leaving the workspace asks, and a commit in a worktree asks. |
| Bypass permissions (YOLO mode) | `danger-full-access` | `untrusted` | The gate, with no question. |

Both profiles extend `:workspace`, stay in the sandbox and give each protected folder only `read`; both keep the
hooks folder (`core.hooksPath` included) read only, so a hook written there cannot run later outside the sandbox.
`harness-auto` also enables the network, opens the git folder of a plain checkout inside the workspace for writing
(found by `git rev-parse`, never an outside or worktree git folder), and keeps `.git/config` and
`.git/config.worktree` read only so `core.hooksPath` cannot be redirected. A thread of `edits` or `auto` carries
both profiles, so a narrower mode picks its own through the turn override (Auto-approve to Accept edits included).
Every thread carries `approvalsReviewer: "user"`. A command approval goes to the gate with host-only network
requests asked as a tool; a question says "without isolation" only for a command that runs without it (a sandbox
retry in `edits` and `auto`), while `read-only` and `ask` ask for a command without that claim; a patch approval
names every path of its item, `move_path` included, and is decided `byMode` (inside the workspace in `edits` and
`auto`, except `.git` in `edits`, `.git/hooks` in both, `.git/config` and `.git/config.worktree` in `auto`, and a
worktree git folder; when git does not answer and the workspace has a `.git` entry, every `byMode` write asks); a
request for more permissions is answered with an empty grant; an MCP tool approval is a tool, another form of an
MCP server is cancelled; the legacy command and patch approvals are declined; an unknown request is `-32601`.
Decisions are `accept` or `decline`, or `cancel` when stopped. In `read-only` and `ask` each MCP server gets
`default_tools_approval_mode: "prompt"`, and the servers of the settings get it in every mode. In `read-only` or
`ask`, a home with a command rule file (`rules/*.rules`) refuses the message before it is sent, naming the two ways
out: a profile of the harness, or another mode. If the mode narrows while a message is answered, the next approval
follows the new mode; at the next action the turn is interrupted once and goes on in the same thread with the new
mode. Action lines are `[tool] shell`, `[tool] edit <path>`, `[tool] <server>.<tool>`, `[tool] web search`,
`[task] <text>` and `[plan] <status>: <step>`, with the same limits as the tool lines of the other CLI. A subagent
thread adds no text or tokens to the answer; its approvals go to the same gate, and a subagent already running
inside Codex keeps its sandbox until its turn ends.

A preset of a deployment is judged by its rule, not by its name, and a default that nobody chose skips no question. The
program loads its `defaultMode` in none. A mode that gets narrower while a message is answered holds for the next tool.

`AskUserQuestion` reaches the person through the harness question card in every approval mode, with no separate approval
for the tool itself. While a question is open it does not count against `timeLimit`; the answers go back to the program as
`updatedInput` keyed by question text (labels, then custom text, joined by `", "`), and stopping the answer cancels the
question. A delegated session, a request with no conversation or one where no surface can answer is refused with the
message that says to proceed with best judgment, and a question that ends without an answer while the turn is alive is
refused with the same advice. A failure after a question reached the person is not sent again (the error has
`noFallback`), nor retried on another process or session.

The newest message of the person reaches the program with its images as base64 `image` blocks after the text; one that is
not a base64 data URL fails the answer with `502` naming it before anything is sent. Earlier images are never resent:
history goes as text only. The models of Claude Code are declared `vision: true`; Codex declares it only where
`model/list` announces `image` in `inputModalities`; the models of the other CLIs stay `vision: false`.

Subagent progress (`task_started`, `task_progress`, `task_notification`) appears as reasoning lines (`[task] ...`);
hidden tasks (`skip_transcript`, `ambient`) stay out, and the stream events of a subagent add no text or reasoning.
Codex adds the action lines of the table above; a question that waits (`item/tool/requestUserInput`) and a
non-blocking one (`agentMessage.questions`) use the same card. The wait answers by the id of each question; the
non-blocking answer enters the running turn through `turn/steer`, or starts another turn in the same thread when the
turn of the answer is over. If nobody can answer, the program receives the advice to go on with its best judgement.

The setting `way` says how it is answered:

- `auto` (default): one process stays open for each conversation. When it fails before anything was shown, the message is
  answered by a process of its own.
- `live`: the same, without that replacement, except to rebuild a session the program lost.
- `turn`: one process for each message.

A kept process ends after 10 idle minutes, when the conversation is archived, when the CLI, the plugin or the server
stops and when its profile is removed. No more than 5 are kept: a new one ends the one idle longest, and with all busy
the message is answered by a process of its own. A new model, reasoning level, approval mode or setting takes a new
process, which resumes the session. With `isolated` off, a change to the files of Claude Code is read
by the next process.

- `command` is an absolute path or a name on `PATH`; empty, the installed one. `timeLimit` is in minutes, from 1 to 1440.
- `environment` is a list of `{ name, value, secret }`. The value of a secret one is stored encrypted and never answered; sent without a
  value, it keeps the stored one.
- `mcpServers` is a list of `{ name, command | url, enabled }`, given to the CLI while it is `isolated`.
- `models` gives the order and the switches of the models the CLI announced; it adds and removes none.
- `stale: true` marks a last known state. Its `reason` is `unanswered`, when the program was asked and did not tell, or `renewal`: the
  login expired and can be renewed, so only a conversation starts the program.

### Tools of a team

In a conversation of a team, the `task_*` tools that the team listener chose for the turn and `skill` while the conversation has
the skills of its phases reach the program as a server in the same process, named `harness_team` (`mcp__harness_team__<tool>`), always
loaded. A call runs through the tool registry of the harness with the conversation as its session; nothing is given in an ordinary
conversation, and no port, file or socket is opened. `harness_team` is refused for a server of the person, and a row stored before
with that name is left out. A kept process starts again when the tools of the turn change (an agent added under the lead is in the
description and the enum of `task_plan`). In a reviewer conversation nobody is asked: the reading tools pass, `shell` only with a
command of the reading list and no shell metacharacter, and every other tool is refused with the review text. The Agent SDK and
`zod` are loaded when the server is built, so a computer without them keeps every other part of the plugin.

## Models

- A provider may have no model: it is stored, its connection test and its model
  listing work, and it is offered nowhere until one is turned on.
- Only enabled models are offered, in the order of the row, and `defaultModel` is
  the first of them: the server sets it, and a row without models has none. A
  submitted one is only checked to be in the list. With every model off the
  provider is not offered.
- `maxTokens` is sent as `max_tokens`; a smaller value of the caller wins. An
  `anthropic-messages` model whose id has no `claude-` and no `maxTokens` gets 32000, or half its
  context window when that is less; lower `maxTokens` if the gateway refuses it.
- `reasoningEfforts` are free-text levels, low to high. A request sends the level
  as `reasoning_effort` (or the option of the API format), or the parameters `reasoningParameters`
  maps it to, merged into the body. The mapping cannot set what the server builds (`model`,
  `messages`, `input`, `contents`, `system`, `instructions`, `systemInstruction`, `store`, `stream`,
  `stream_options`, `tools`, `tool_choice`, `max_tokens`, `max_output_tokens`) and has at most 4000
  characters. A provider whose models bring no level keeps the table of
  `REASONING_EFFORTS`.
- `vision` is published only; the server blocks nothing.
- `GET /ai/providers` publishes levels and vision in `modelCapabilities`, by model.
- A create without `id` makes one from `label`; it never changes.
- The model listing of the host is requested on create and when the address,
  protocol or key changes, not on other saves.

## Persistence

The plugin owns five decaf models and persists them through the existing
`ModelService`/adapter stack; there is no separate migration or serialization
format:

| Model | Table | Contents |
|:--|:--|:--|
| `CustomProvider` | `harness_provider_settings` | One row per custom provider, keyed by provider id. |
| `ProviderDefault` | `harness_provider_defaults` | The singleton default selection, keyed by id `default`. |
| `CliProvider` | `harness_cli_providers` | The settings of one CLI, keyed by its id. |
| `CliProfile` | `harness_cli_profiles` | One login of a CLI: its name and the last known account and plan, never the login. |
| `CliSession` | `harness_cli_sessions` | The session a CLI keeps for one conversation. |

- `models` is a list of records inside the row. A row of an older version, with
  models as text or without `protocol`, is read as `{ id }` and
  `openai-completions`, and is rewritten only when saved. One without
  `enabled` stays off, and missing timestamps are filled in the same way.
- The default values of a new provider are `DEFAULT_CUSTOM_PROVIDER` (`protocol`, `enabled`).
- Rows survive a restart. On `attach` the service replays every enabled row and
  re-registers it, then loads the persisted default through
  `LlmSelector.loadDefaultSelection()`.
- `PUT /providers/default` validates the requested provider/model against the
  registered catalog before saving, so a persisted default can never point at
  an unavailable provider or model. An invalid persisted default is left unset
  on boot rather than failing startup.
- Removing or disabling a provider that is the current default clears the
  default; turning off or removing the default model does the same, and a
  selector bound to that model moves to the provider's first enabled one.
- The default selection is stored once; per-session provider overrides never
  write this row.

## Model prices

A model of a provider has three optional fields, `inputPerMillion`, `outputPerMillion` and `currency`
(a 3-letter code, `USD` when none is given). Both prices or none: one alone is refused with `400`. An empty
price means unknown, never `0`; a typed `0` is a free model.

`CostService.priceFor` answers, in this order: the typed price, the built-in table of the harness, the
public catalog, else nothing (the call records `priceKnown: false`). Clearing a typed price falls back.
No typed or catalog price applies to a fast or priority call. While the provider or the plugin is off, neither
is answered. A price with no cache rate prices cached tokens at the input rate. A call that had no price
now counts toward the money limits of budgets.

### The public catalog

`https://models.dev/api.json` (MIT), read by `backend/services/price-catalog.ts`.

- A provider is matched by its registered **address** (the catalog `api`, or the official hosts listed in
  that file), host and path without a trailing `/v1` or `/v1beta`, `https` only. Never by the provider id or
  by the model id alone. No match means unknown.
- Model ids match exactly. When catalog entries share an address (a pay-as-you-go and a plan), a model is
  priced only if every entry that lists it gives the same rates.
- A row with input and output both `0`, or a bad rate, is unknown. The catalog `reasoning` rate is not
  used: recorded output tokens already include reasoning tokens. Long-context tiers are not read, so very
  long calls are under-estimated.
- Downloaded in the background through the egress policy, only once a provider has an address that could
  match, then every 24 hours (1 hour after a failure), at most 32 MiB. Kept in memory: a failure keeps the
  last good copy, and with none the price is unknown.
- `HARNESS__PROVIDERS__PRICE_CATALOG=false` (or `0`, `off`) makes no request at all.

## Secret policy

Only credential references are persisted:

- `${credential:NAME}` tokens are stored as-is.
- `secretRef:NAME` input is normalized to `${credential:NAME}` before storage.
- A key typed in `apiKey` goes to the encrypted secret store and the row keeps
  its reference; a key with white space inside is refused with `400`. Key
  material is never written to a row, event, view, transcript, or log.
- An update without `apiKey` keeps the stored key, except when the address moves to
  another host: then the key has to be given again, and an update without it is
  refused with `400`. A key never follows a provider to a host it was not typed for.

Resolution happens at call time through the scoped credentials surface (the
harness effective bindings / LLM credential resolver), and the resolved value
is confined to the outbound LLM or connection-test request. At chat time the
provider's own credential binding is preserved and enforced: a binding that
names a provider may only be resolved by that provider, and a mismatch fails
closed (`BINDING_INVALID`) instead of borrowing another provider's key, while a
binding without a provider stays usable across providers. The catalog, API
views, events, and logs expose only the reference token and a
`hasCredential` boolean.

## Connection-test egress policy

`POST /providers/:id/test` calls only the stored provider base URL plus the
models path of its format; a caller can never supply an arbitrary URL.
`POST /providers/:id/test-model` calls only the chat path under the stored URL,
with `POST`, one output token (16 for `openai-responses`, its minimum) and the same rules below.

- `http` or `https`; embedded credentials, query strings, and fragments are rejected
  before any request.
- Redirects are refused (`maxRedirects: 0`), so no other host is reached.
- The timeout is bounded to 8 seconds (`PROVIDER_TEST_TIMEOUT_MS`), with a
  1-second floor for an explicit `timeoutMs`.
- A provider on this machine or on the local network (loopback, RFC1918, IPv6 unique local) is
  reached: its host is allowed for that request, pinned to the addresses it resolved to.
- Link-local, cloud metadata and other reserved targets are blocked by the central
  `@decaf-ts/integrations/web` egress policy, which is unchanged for other callers.
- Any other host can be allowed by name with the comma-separated operator setting
  `HARNESS__PROVIDERS__ALLOWED_HOSTS`.
- The chat request itself does not pass this policy: it is a plain `fetch` to the registered
  address.
- The request uses `GET`, sends `accept: application/json`, and adds the key
  header of the format only when a credential reference is configured.
- The result names status, latency, and a bounded reason; it never returns the
  key value or a raw provider response body.

## Disabled behavior

Disabling or uninstalling the plugin unwinds every registered effect:

- the `/providers` controller is unmounted, so its routes answer `404`;
- the service detaches, every custom provider descriptor and override is
  removed from `LlmSelector` and the catalog, and the default-selection store
  is detached;
- persisted rows are retained.

Re-enabling the plugin re-registers the controller, replays the
persisted provider rows, and reloads the persisted default. Because the rows
were never deleted, the custom providers and the default selection come back
unchanged.

## Examples

Add a provider with a credential reference:

```bash
curl -sS -X POST http://localhost:3000/providers \
  -H 'content-type: application/json' \
  -d '{
    "id": "my-openai",
    "label": "My OpenAI-compatible provider",
    "baseUrl": "https://api.example.com/v1",
    "protocol": "openai-completions",
    "models": [{ "id": "gpt-4o-mini" }, { "id": "gpt-4o", "contextWindow": 128000 }],
    "defaultModel": "gpt-4o-mini",
    "credentialRef": "${credential:MY_OPENAI_KEY}"
  }'
```

Edit a provider (only the supplied fields change):

```bash
curl -sS -X PUT http://localhost:3000/providers/my-openai \
  -H 'content-type: application/json' \
  -d '{
    "label": "Primary OpenAI-compatible provider",
    "models": [{ "id": "gpt-4o-mini" }, { "id": "o4-mini" }],
    "defaultModel": "gpt-4o-mini",
    "enabled": true
  }'
```

Save the settings form (the path id wins over any `providerId` in the body):

```bash
curl -sS -X PUT http://localhost:3000/providers/my-openai/settings \
  -H 'content-type: application/json' \
  -d '{
    "values": {
      "model": "gpt-4o",
      "apiKey": "${credential:MY_OPENAI_KEY}"
    }
  }'
```

Run the SSRF-guarded connection test:

```bash
curl -sS -X POST http://localhost:3000/providers/my-openai/test
```

Set the persisted default (omit `model` to use the provider default):

```bash
curl -sS -X PUT http://localhost:3000/providers/default \
  -H 'content-type: application/json' \
  -d '{ "provider": "my-openai", "model": "gpt-4o-mini" }'
```

Read the default and the combined catalog:

```bash
curl -sS http://localhost:3000/providers/default
curl -sS http://localhost:3000/ai/providers
```

Remove the provider:

```bash
curl -sS -X DELETE http://localhost:3000/providers/my-openai
```

To test a localhost development endpoint, start the server with the host
allowlisted:

```bash
HARNESS__PROVIDERS__ALLOWED_HOSTS=localhost,127.0.0.1 node bin/harness.cjs web
```

## Verification

```bash
cd plugins/providers
npx tsc -p tsconfig.json --noEmit
npx eslint .

cd ../..
npm run lint
```


### How to Use

`@decaf-ts/harness-providers` is a `plugins/*` npm-workspace package. Build it,
then allowlist it when booting the harness. The default `source` loading mode
reads the built package from its own folder in place, so no npm-workspace
symlink is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server; this plugin is on by default
node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md) for what every first-party
plugin contributes.

See the [harness usage guide](../../workdocs/5-HowToUse.md) for configuration,
HTTP surface, and the full plugin lifecycle.


### Related

[![Readme Card](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=harness)](https://github.com/decaf-ts/harness)


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/TiagoVenceslau/)



#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![ShellScript](https://img.shields.io/badge/Shell_Script-121011?style=for-the-badge&logo=gnu-bash&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions, please [create a new issue](https://github.com/decaf-ts/harness/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](../../workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](../../workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE.md).

By developers, for developers...

## In the application

The plugin declares itself from `@decaf-ts/harness-providers/ui/shell`: `ProvidersPlugin`, a `HarnessPlugin`
whose `@panel` gives the title of the settings section and whose `layout` is imported when the section opens, with
the texts of `src/ui/i18n`. `provideHarnessProviders()` only answers `HARNESS_PROVIDERS_API`, which the chat and
the other sections ask. A key the catalogue of `@decaf-ts/for-angular` already has would win over the plugin's,
so none is reused.
