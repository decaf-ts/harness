# AGENTS.md - providers

`@decaf-ts/harness-providers`: the AI providers of the user (v2 plugin, id `providers`, on by default).

## Boundaries

- `src/shared/` holds the models (`CustomProvider`, `CustomProviderModel`, `ProviderDefault`), the
  contracts and the address rule. One model per thing: the form, the row and the server use the same class.
- `src/backend/` holds `ProvidersService`, `ProvidersController`, the connection test with the model
  listing, and the adapters. `backend/llm/` is the client of the protocols served by the AI SDK
  (`@ai-sdk/openai`, `@ai-sdk/anthropic`, `@ai-sdk/google`): `sdk-client` (the `LlmClient`, one factory per
  protocol, imported on first use), `prompt` (request to SDK prompt) and `replay` (signed reasoning). Each adapter answers
  `supportedParameters(model)` and maps only the request parameters its protocol takes (`responseFormat`, `webSearch`,
  `seed`, `frequencyPenalty`, `presencePenalty`); Anthropic JSON mode sends an open-object schema because the installed SDK
  ignores a format without a schema. Core arrives as `BundleContext.llmCore`; `@decaf-ts/harness/llm` is imported with
  `import type` only, because a value import does not resolve from the built plugin.
- `src/ui/` holds the settings layout: `layout/` (the model of the screen), `handlers/` (the form),
  `components/` (list: the providers as tabs; pane: header and notices of the selected one; models: the models
  and their window; onboarding: the default provider step of the first-run window), `panels.ts`
  (`providers.onboarding`, the first step of the onboarding window), `services/`, `transport/`. It never imports `../backend`.
- The requests about providers live once, in `src/ui/transport`. `src/ui/shell.ts`
  (`@decaf-ts/harness-providers/ui/shell`) is what the application loads at start: no component in it.
  `ProvidersPlugin` (`src/ui/plugin.ts`, a `HarnessPlugin`) declares the settings section and the texts of
  `src/ui/i18n`, and `provideHarnessProviders()` answers the core contract `HARNESS_PROVIDERS_API`; the core
  `src/ui` never imports this plugin. `DcfHarnessProvidersService` is `providedIn: "root"`: the settings page
  draws the section outside the injector of the plugin.
- The list, the header and the models read their state through `PROVIDERS_STATE` (`src/ui/services/state.ts`);
  `src/cli/ui` provides the one of the CLIs with a directive, so both tabs use the same header and models.
- `src/cli/` is the second entry (`cliBundle`): the CLIs installed on this computer, as providers without address or
  key. It may import `src/shared`; `src/shared` and `src/backend` never import it. See "The CLIs" below.
- One adapter by protocol: `openai-completions` is `"*"` and uses the client of core; each provider of another
  protocol gets its own adapter, registered by its id while the protocol stays. No provider address, model or
  key name ships, except in the folder of a CLI driver, `src/cli/backend/<cli>/`. Vendor packages are dependencies of this package only; core gets none.

## Rules

- A screen of `src/cli/ui` adds no part that exists: its components are the collapsible rows of the CLIs and the
  rows of the quota, with everything in settings rows. A list of the form is a text area, one entry for each line (`src/cli/ui/helpers/fields.ts`).
- A provider is listed because it has an enabled row with an enabled model. An adapter lists nothing. A row may have no model:
  it is stored and registers nothing.
- **The database wins.** A stored provider with the address of the environment one (`HARNESS__LLM__*`), on
  or off, replaces it: the environment provider is not listed, and a stored default, last used model or
  session that names it reads as the stored one, with nothing rewritten. The plugin tells the selector each
  address (`setStoredAddress`).
- A model price is `inputPerMillion`, `outputPerMillion`, `currency` of the record: both or none, `0` is a
  price. `ProvidersService` hands typed and catalog prices to `CostService.setModelPrices`; the precedence is
  decided there, never here. The public catalog is matched by address only (`backend/services/price-catalog.ts`).
- The order of `models` is the preference: the server sets `defaultModel` to the first enabled one.
- A save calls the provider only when the address, protocol or key changes.
- Forms are models drawn by the library `ngx-decaf-crud-form`; a `theme.ts` holds only what no component gives. Default values are `DEFAULT_CUSTOM_PROVIDER`.
- There is no save button: every change is a patch of `DcfHarnessProvidersService`, sent through the one save
  queue of the settings (`DcfHarnessSettingsSaveQueueService` of the core plugin).
- The base URL goes through `providerAddress` (`src/shared/address.ts`) in the form and in the server.
  `http` and `https` are accepted on any host; no scheme means `https`. A row stores `scheme` and the rest
  (`baseUrl`) apart; requests, views and the form carry the whole URL, composed by `composeProviderAddress`.
- The connection test, model listing and model test reach a provider on this machine or the local network.
  Link-local and cloud metadata addresses stay refused (`connection-test.ts`; the shared egress policy is unchanged).
- A key goes to the secret store; the row holds the reference and no view carries the key. The stored key
  is sent only to the stored address.
- A new protocol: its adapter, its factory, listing headers and `providerApiBase` rule, then its entry in
  `PROVIDER_PROTOCOLS`.
- The AI SDK packages read keys and addresses from the environment when given none: always give both. A
  call without the key of the row is refused before the package is loaded. A redirect is refused.
- A request made for a row reads its key through `keyOfRow`: a save that moved the row or changed its key
  reference in between refuses it.
- A request changes the stored address only through `providerApiBase` (`src/shared/address.ts`).
- Signed reasoning goes back only to the same provider, protocol and model, and for Anthropic only while the
  request before it is what it was (`backend/llm/prompt.ts`). It never goes to a screen, export or log line.
- The AI SDK needs Node 22.

## The CLIs (`src/cli`)

- `backend/CliService.ts` (`harness-cli`) is the only entry: every method receives which CLI. Its parts are `models`,
  `quota`, `conversations` and `profiles`, one file each in `backend/services/`, with their routes in `backend/http/`.
- `backend/CliDriver.ts` is the contract. Another CLI is one folder with its driver, one line in `src/shared/clis.ts` and one in
  `backend/drivers.ts`; `clis.ts` is the one list of ids and names, read by `drivers.ts` and the first-run window. No other file of
  `src/cli` has the name of a program: a test reads them, comments included.
- `backend/hidden.ts` masks the secrets of a run in a failure for every driver. `backend/codex/` talks `codex app-server`
  over JSON lines on stdio (`server.ts`): `status.ts` asks `--version` and `account/read`, `models.ts` reads every page of
  `model/list` (the `isDefault` one first, `hidden` left out, levels and images from its own fields) and `usage.ts` reads
  `account/rateLimits/read` (windows named by their length; a limit of a model carries its name). A profile runs with its
  folder as `CODEX_HOME` and its token as `CODEX_ACCESS_TOKEN`; the login file is never read, copied or linked.
- `thread.ts` answers a message through `thread/start` or `thread/resume` and `turn/start`: it streams the text and
  reasoning deltas of the turn's thread only, counts the token usage of that answer (total minus total at its start,
  input without the cached part), sends the newest images as data URLs and never earlier ones, and keeps one process
  open per conversation (`CodexProcess`). A resume the program refuses before anything is shown is retried once on a new
  thread with the history in the message. A stop sends `turn/interrupt` once and ends the process group after 5 seconds;
  the time limit pauses while a question waits. `permission.ts` maps each mode to the thread and turn settings: `ask`
  and `read-only` run `sandbox: "read-only"` with `untrusted`; `edits` uses the permission profile `harness` (extends
  `:workspace`, protected folders read only, hooks folder read only) with `on-request`; `auto` uses the profile
  `harness-auto` (extends `:workspace`, protected folders read only, network enabled, the workspace git folder
  writable and its hooks, `config` and `config.worktree` read only from `git rev-parse`) with `on-request`; `full` runs `danger-full-access` with `untrusted`; every thread
  carries `approvalsReviewer: "user"`, and a message with no permission or no gate runs `read-only` with `never`. A
  thread of `edits` or `auto` carries both profiles, and a narrower mode picks its own through the turn override. A narrower mode is read at the next approval, and at the next
  action the turn is interrupted once and continued in the same thread with the new mode. A home with `rules/*.rules`
  refuses a `read-only` or `ask` message before it is sent, naming a profile of the harness or another mode; in those
  modes each MCP server gets `default_tools_approval_mode: "prompt"`, and the servers of the settings get it in every
  mode. `approvals.ts` sends command and patch approvals to the gate (patch paths include `move_path`; network
  requests ask by host; MCP tool approvals are tools; other MCP elicitations cancel; permissions grants stay empty;
  legacy approvals decline); `questions.ts` serves waiting and non-blocking questions, the latter answered into the
  running turn by `turn/steer` or a new turn in the same thread; `activity.ts` turns action starts, plans and tasks
  into reasoning lines; unsupported server requests are refused with `-32601`.
  A message's subagent thread adds no text or tokens to the answer; its approvals still reach the gate.
- `computer.ts` keeps the profile folder's links to the owner home (`config.toml`, `AGENTS.md`, `skills`, `plugins`,
  `prompts`, `rules`, only when not isolated; isolated removes only those links), reads `config.toml` for the trusted
  folders without ever writing it, and builds the isolation overrides: disabled home MCP servers, the settings
  servers enabled for a conversation only (a request without a conversation has no MCP server), no hooks, plugins,
  apps or notify, `model_provider: "openai"`, `project_doc_max_bytes: 0` when project instructions are left out,
  and `untrusted` for a folder the config does not trust. The driver is registered in `drivers.ts` and offered as
  `codex-cli` with `ownTools`; with the login of the computer, the global `AGENTS.md` and the command rules
  (`rules/*.rules`) cannot be left out.
- Every process starts through `CliProcesses` (`config.processes`), in a group of its own. It ends with the CLI, the plugin
  and the server, with what it started. Its log never has an argument, a variable or a line of output.
- When a conversation is deleted for good, `CliConversations` ends its processes and removes its `CliSession` link rows on
  `workspace/session-deleted`; never the session file the CLI itself keeps, which belongs to that program.
- A CLI receives the variables of the server without the ones of the harness and the keys of the providers; the
  driver takes out what changes account, address or model; then come the variables of the user.
- A login that expired and can be renewed starts nothing but a conversation: its renewal token works once. A driver
  answers `stale`, and `CliService` completes it with the last known login.
- `permission.ts` is the one place where the mode of a conversation becomes what the CLI may do (`CliPermission`), by the
  rule of the preset; the driver gives each the mode of its program. The permissions of the agent of the harness go there.
- `CliGate` decides every tool that reaches it: a write to the data of the server (`isSandboxData`) is denied in every
  mode, full access allows the rest, and otherwise a read passes and anything else asks; a doubt denies or asks. A write
  names one file (`path`) or several (`paths`, moves included): one path that is data of the server or that may land
  elsewhere refuses the whole call without asking and names that path, and one approval names the real place of every
  target and refuses the write if a link leads elsewhere after the answer. A call marked `byMode` is decided by the gate
  under the mode: a write whose real targets are all inside the workspace passes in `edits` and `auto` without a question,
  a command is still asked about, and any other write asks once. The conversation gives the driver in `protectedFolders`
  the real path of the persistence root and of every protected folder of the policy, only the persistence root in full
  access. It also
  owns the questions of the CLI: `askUser` calls `harness-interactions` `askQuestions` and encodes the answers as the
  program reads them (labels, then custom text, joined by `", "`); a delegated session or one with no surface answers
  `undefined`. A driver
  names what each tool does (`CliToolCall.access`), asks `forbids` before the rules of its program, has the harness decide
  each tool in `ask` and `read-only`, and never stays in a wider mode than `currentPermission` answers. The system prompt and tools of the harness never reach a CLI, nor the harness-only marks (`skill-catalog-*`, `skill-invoke-*`, `agent-call-*`): the person's newest message wins, the agent's own text travels apart as `agentInstructions` and the driver appends it, and `projectInstructions: false` sets `claudeMdExcludes` so the user, project and local instruction files (`CLAUDE.md`, `AGENTS.md`, their `.claude` copies and the rules) stay out while the `project` setting source, permission rules and hooks stay loaded (a driver that does not declare `honorsProjectInstructions` is refused with a message instead of loading them). The newest message's images travel as base64 `image` blocks (earlier ones stay out of history; a part that is not a base64 data URL fails 502 before anything is sent); `AskUserQuestion` reaches the person in every approval mode with the time limit paused while a question is open; task messages become reasoning lines unless marked hidden. After something was
  shown or a question was asked about, an error has `noFallback`.
- `CliConversations` keeps the processes that stay (`CliDriver.open`): one for each conversation, at most 5. What a
  process is started with is its `signature`: a message that needs something else takes a new one. The `gate`, `forbids`
  and signal are the ones of each message. Whatever removes something a process uses ends it first
  (`closeProfile`, `end`).
- Models and quota are control requests to a process that receives no message. `CliQuota` keeps the last answer of each
  profile in memory for 5 minutes, asks a running conversation of the profile first, gives the last one as `stale` when
  the CLI cannot be asked, and starts nothing while the CLI is off.
- `CliProvider` is the one settings model of this part. The default profile is its field `profile`. Secrets are in the encrypted
  store, by `cliSecretName`; no answer has their value.
- Tools of a team reach the program only when the conversation offers them: `CliConversations` turns the `task_*` tools of the
  turn and `skill` (while `TaskFlowService.skillsOf` has some) into `request.hostTools`; the Claude driver mounts them as an
  in-process server `harness_team`, always loaded, and allows only the tools of the message being answered (its `hostTools`). The
  name `harness_team` is reserved (the settings refuse it and a stored row with it is left out) and `CLAUDE_AGENT_SDK_MCP_NO_PREFIX`
  is dropped from the program's environment. A kept process is replaced when the tools of the turn change. A reviewer
  conversation is decided by `TaskFlowService.reviewDenial` in `CliGate`: reads pass, `shell` only with a reading command and no
  shell metacharacter, everything else is refused, nobody is asked.
- The provider id is `<cli>-cli` (`cliProviderId`, `src/cli/shared/provider-id.ts`, shared by the server and the screen). Its contribution carries the service class: the selector binds a registered
  adapter only to a provider with an address.
- The program is asked for its version and login also while the CLI is off, as the settings show both; each question ends
  before the answer.

## The onboarding step

- `ProvidersOnboardingPanel` (`src/ui/panels.ts`) gives the slot `onboarding.step` the step `providers.onboarding`
  (order 10, `required`): its content is `components/onboarding`, its hooks run
  `DcfHarnessProvidersOnboardingService` (`src/ui/services/onboarding.service.ts`) in the injector of the plugin.
  Every rule of the step lives in that service; the component only draws it and moves the focus.
- The step tests one message on the chosen model with the values of the form (`POST /providers/test-model`,
  saving nothing) before storing anything: a refused model stores nothing and no second provider is created. It
  then stores the key provider turned off (`POST /providers`, or `PUT` when the row exists), turns it on
  (`PUT { enabled: true }`) and sets it as the default. For a new provider the chosen model goes first and on,
  the others off; for a provider that exists its records keep their names, limits and switches, the chosen one
  turns on and newly listed ones are added off (`mergeProviderModels` and `withChosenModel` in shared, the rule
  of Settings). A slow list never overwrites a field the person typed; a failed list is told and no provider is
  created until it lists again. A CLI is chosen from `GET /cli`, turned on with `PUT /cli/:id { on: true }` to
  read its models, and turned off on the way out when a key is chosen instead and this window turned it on (the
  intention is noted before the call; an answer after the opening ended turns it off); nothing starts the
  program while its login waits for renewal. Next waits while a CLI reads its models, and the key card stays
  reachable by keyboard meanwhile. The step service is held by `OnboardingStepScope` of the providers plugin
  injector: its panel hooks load the module with the component and ask the scope for the one instance, created
  in that injector's context and disposed when the plugin is turned off (no request, no key, no state). It reads
  the stored state at every opening (opening number of `DcfHarnessOnboardingService`) and notes the CLI off
  intention before the call so it is turned off once.
- The typed key stays in the memory of the service alone (never a signal), goes only in the body of the test and
  of the save with `apiKeyOrigin`, and is dropped after Next finishes and when the window closes.
- `ProviderModelsResult` carries `status` and `timedOut` so the screen says the reason of a refused listing in
  the language of the person.

## Tests

`tests/unit/**/*.test.ts` here (`formats.test.ts` runs each AI SDK protocol against the local server
of `formats-server.ts`), the CLIs in `tests/unit/cli/`, the built server in
`tests/integration/server/providers-registration.test.ts` of the repository, and the screen in
`src/ui/layout/ProvidersLayoutModel.spec.ts`, with a spec beside each of `components/{list,pane,models}` and
`src/cli/ui/components/{accordion,quota}`. The built server with
a fake `claude` is `tests/integration/server/cli-provider.*.test.ts`; its tests give their own `PATH`, as the real program may be
on the one of the computer. No test reaches a real provider or starts a real CLI.
