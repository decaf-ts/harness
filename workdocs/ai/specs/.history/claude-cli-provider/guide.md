# Implementation guide: Claude through its installed CLI

Written on 2026-12-23 at `3ecb0ff2`. The plan and the checks bind; this file only saves the reading. Line numbers drift: search
the name. `DSH` is `/home/demerson/development/saaskit/harness/dsh/src/providers/cli` (the owner's code: read, copy from it, never
change it). `ORCH` is `/home/demerson/development/_ai/agent-orchestrator` (Go, Apache-2.0: read for behaviour, copy nothing).

## Before the first line

1. The plan has the owner's approval on its `**Approved**` line. Without it, stop.
2. Read whole, not in excerpts: `DSH/drivers/claude-sdk.ts`, `DSH/claude-home.ts`, `DSH/prompt.ts`, `_runClaude` in
   `DSH/adapter.ts:945`. Then `plugins/providers/AGENTS.md` and `src/backend/core/tools/SandboxPolicy.ts`.
3. Never open `~/.claude/.credentials.json` nor start the real `claude` in a test. The two walks need the owner.
4. The types of the SDK are in `<dsh>/node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`. The harness does not have the package:
   add it as optional peer and dev dependency of `plugins/providers`, and read the `sdk.d.ts` of the version installed.

## What to copy, and where it goes

Everything under `plugins/providers/src/cli/backend/`.

| From the DSH | To | Changes |
| --- | --- | --- |
| `drivers/claude-sdk.ts` `attempt`, `runClaudeTurn` | `claude/ClaudeDriver.ts` | `settingSources` and `strictMcpConfig` follow `isolated`, only in a turn with a session; without one they stay as in the DSH, or a title would run the hooks of the user |
| same, `claudeCanUseTool`, `containedInWorkspace` | `CliGate.ts` | see "The gate" |
| same, `readProjectInstructions` | `claude/instructions.ts` | none; keeps 32 KiB a file and 64 KiB in all |
| same, `createToolSummaryState` and the summary functions | `claude/tool-summary.ts` | none |
| `claude-home.ts` `claudeEnv` and its two lists | `claude/environment.ts` | also drops the harness variables, see below |
| `prompt.ts` `splitTurnInput`, `fencePriorTranscript`, `extractLastUserMessage` | `messages.ts` | our `LlmMessage`: `content` may be text |
| `binary-resolver.ts` `resolveCustomBinary`, `probeVersion`, `validateCliBinary` | `executable.ts` | none by CLI name |
| `clis-profiles.ts` `slugifyCliProfileName` | not copied | the folder has the id of the row, not a name typed by the user |
| `session-registry.ts` | not copied | the table `CliSession` replaces it |

The tests come along: `DSH/drivers/__tests__/claude-sdk.test.ts` (a fake `query`, 40 cases), `DSH/__tests__/claude-home.test.ts`,
`DSH/__tests__/adapter-claude.test.ts`. Its cases are most of S4.

## The seams of the harness

| Need | Where |
| --- | --- |
| Register the adapter | `LlmSelector.registerAdapter("claude-cli", ctor)`, `src/backend/core/llm/LlmSelector.ts:274`; an exact id wins over `"*"` (`:1281`) |
| Offer the models | `register(row)` in `plugins/providers/src/backend/services/ProvidersService.ts:1325`: the same contribution, without address and key, with `vision: false` and `efforts` in `modelSettings` |
| Extend the base class | `createChatCompletionsAdapter`, `plugins/providers/src/backend/adapters.ts`: the class comes from `BundleContext.llmCore`; a value import does not resolve |
| Session id | `LlmRequest.sessionId`, `src/backend/core/llm/LlmService.ts:178` |
| Folder of the session | `sessionWorkspaceRoot`, `src/backend/core/tools/ToolRegistry.ts:701`: `getSession`, then `requireRoot` of `harness-workspace-registry`. It is private: do the same two calls |
| Archive | channel `workspace/session-stop`, `src/backend/core/workspace/WorkspaceRegistry.ts:77` |
| Secrets | `BundleContext.secrets` (`store`, `retrieve`, `exists`, `delete`), `src/backend/core/credentials/secretStore.ts:261` |
| Group of processes, stop during start | `plugins/terminal/src/backend/services/TerminalLiveService.ts` |

`CliLlmService` overrides `stream` whole, because the one of the base is HTTP (`LlmService.ts:1885`). It must keep what the base
does: refuse an aborted signal, wait for `onChunk` on each chunk, dispatch each one on `llm/stream`, and answer an `LlmResponse`.
`LLM_STREAM_CHANNEL` is not in `src/backend/core/llm/public.ts`: export it. `resolveConfig` must not ask for a key or address.

The tools run inside the program. Never emit `tool-call`: the loop would run it again. The DSH shows a line of reasoning for each
tool instead; keep that.

## The gate

> This section describes the first version of the gate (track G); the
> approval mode of the chat goes to the program since track K — read
> [REPORT-K.md](REPORT-K.md) for the current decision by mode.

One call of the program to `canUseTool`, in this order:

1. No session: deny. `AskUserQuestion`: deny with the text of the DSH.
2. `await Service.get("harness-permissions").apply(sessionId)`, then `Service.get("harness-sandbox-policy").resolve({ sessionId,
   workspaceRoot })`. The first re-applies the mode of the conversation, which the program does not know about. An error denies.
3. `danger-full-access`: allow.
4. In the list of tools that only read: allow. **The DSH does the opposite** (it lists what writes and allows the rest), so an MCP
   tool or a new one passes without asking. Start the list with `Read`, `Glob`, `Grep`, `LS`, `TodoWrite`, `WebFetch`, `WebSearch`
   and check the names against the SDK version installed.
5. `Write`, `Edit`, `MultiEdit`, `NotebookEdit` (its key is `notebook_path`): inside `protectedRoots`, deny; in `workspace-write`,
   `assertSandboxWrite` (`src/backend/core/tools/sandboxWrite.ts:77`) decides: passes, allow; refuses, ask. It already resolves
   links. No path: deny.
6. Anything else asks:

```ts
const answer = await Service.get("harness-approval-broker").request({
  call: { id: toolUseID, name: toolName, args: input }, tool: { name, description, parameters: {} }, sessionId, reason });
```

The broker waits for a person and rejects when its time passes. If the program stops first (`signal`), stop waiting. `ToolCall` is
in `src/backend/core/tools/Tool.ts`; use its real fields.

With `isolated` off, the rules of the user decide before `canUseTool`. That is the choice of the owner, and why the help text says it.

**Not isolated with a profile that is not `terminal` (criterion 57).** `CLAUDE_CONFIG_DIR` points at an almost empty folder, so
`settingSources: ["user"]` finds nothing there. Give the settings of the computer in the option `settings` (an object) and its MCP
servers in `mcpServers`, read at each start from `~/.claude/settings.json` and `mcpServers` of `~/.claude.json`, and nothing else of
that file. Remove `apiKeyHelper`, `awsAuthRefresh`, `awsCredentialExport`, `forceLoginMethod`, `forceLoginOrgUUID`, and from `env` the
account variables of `claudeEnv`: the same as `dropLoginKeys` in `ORCH/backend/internal/adapters/agentaccount/claude.go:467`. That
code writes copies into the folder and keeps a ledger; here nothing is written. The option `settings` wins over the settings of the
project, the opposite of a terminal: accepted, and not tested with the real program.

## Environment

Start from `buildTerminalEnvironment` (`plugins/terminal/src/backend/pty/environment.ts`): it drops `X__Y` variables, `HARNESS_*`
and the names that `harness-llm` calls credentials. No import between plugins: copy the two rules that are needed, or move them to
core if the owner agrees. Then `claudeEnv` of the DSH, then the variables of the user, then `CLAUDE_CONFIG_DIR` for a profile that
is not `terminal`. Do not drop what looks like a token of the user: `git` and `npm` inside the program use them.

## Quota

```ts
const q = query({ prompt: neverEndingInput, options: { ...isolatedOptions, cwd: tmpdir() } });
const usage = await q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
```

Same request as `ORCH/backend/internal/adapters/agentaccount/claude.go:225` (`Limits`), which writes it by hand:

```json
{"type":"control_request","request_id":"x","request":{"subtype":"get_usage","skip_behaviors":true}}
```

The SDK method has "experimental" in its name: keep it in one function, and if it is gone, write that line. Fields:
`rate_limits_available`, `rate_limits.five_hour|seven_day|model_scoped[]`, each with `utilization` (0 to 100, may be null) and
`resets_at`. A null `utilization` is a missing window, not 0. `rate_limits_available: true` with `rate_limits: null` is a failure.
Run it in a temporary folder, or the settings of a project come in.

**Expired login (criterion 52).** It holds for every start that is not a turn: `auth status`, models and quota. `--version` reads no
login. `renewalPending`, same file, line 163: any `claude` that finds an expired login tries to renew it;
the renewal token works once, and a check that races a conversation signs the user out. So: when the conversation is live, ask
through its process; else read only the expiry of the login file of the profile, never the token, and start nothing when it passed.
Where the login is not in a file (macOS), the expiry is unknown: ask, one at a time per profile.

Login state: `claude auth status --json` gives `loggedIn`, `authMethod`, `email`, `subscriptionType`, `orgId`. **It exits 1 when
signed out and still prints the answer**: read the output before the exit code. Same account means same `email` and `orgId`, both present: a login token gives no
email, so two of them are never called repeated.

## Live process

> This section describes the first version of the live process (track G);
> the approval mode of the chat goes to the program since track K — read
> [REPORT-K.md](REPORT-K.md) for the current decision by mode.

`prompt` is an `AsyncIterable` that stays open: each message is pushed to it, and one answer ends at the message `result`.
`setModel` and `applyFlagSettings` (level) are methods of the query; if the level cannot change alive, end the process and resume. A stop
by the user ends the process, live or not (criterion 27), and the next message resumes: do not use `interrupt`. The gate reads the mode at each call, so the approval mode needs nothing.

Try this first, before the rest of S5: two messages in one real process (check C41, with the owner). If it does not hold, the other
way is ACP, as `ORCH/backend/internal/adapters/chatdriver/claudeacp/driver.go`: tell the owner before changing.

States: starting, idle, busy, ending. Reserve the place in the limit before the start. The end of the idle time and a new message can
meet: the message wins, or waits for the end and resumes. `ORCH/backend/internal/service/chat/hibernate.go` is about this; most of
it is for restarts of the server, which are out of scope.

Fallback to `turn`: only when nothing came out. A tool that asked counts as output, also before any text.

## Routing (core)

`executeWithFallback`, `src/backend/core/ai/routing/LlmRoutingService.ts:363`, catches every error and calls the next provider:

```ts
} catch (error) {
  previous = selection;
  lastError = error;
}
```

Add before it: `if ((error as { noFallback?: boolean })?.noFallback) throw error;`. The CLI marks the error only after output.

## Conversation

- `resume` keeps the history in the program. When the harness compacts, rewinds or forks, the two differ: a fork and a rewind make
  a new session here, so there is no `CliSession` and the history goes fenced.
- `messages` has `system` messages of the harness, one of them (`src/backend/core/context/latest-reminder.ts:296`) after the message of the user:
  drop every `system`, and take the last `user`.
- Criterion 56: `CliSession` keeps a hash of the text of the last answer the program gave. Compare it with the last `assistant` message
  before the newest `user` one; when they differ, rebuild fenced. It covers another provider and a compaction, and needs no id: the
  adapter does not know the id the log gives to a message.
- The summary of a compaction must not be lost when `system` messages are dropped: check its role in
  `src/backend/core/session/compaction.ts` and keep it in the fenced text.

## Profiles

`plugins/providers/src/cli/shared/models/`: `CliProvider` (one row for each CLI, the one settings model of this part), `CliProfile`,
`CliSession`, all with `@expose("never")`. Secrets are named by CLI, row and variable, and removed with the row.

The sign-in command of a profile is `CLAUDE_CONFIG_DIR=<folder> claude auth login`; on Windows, `set` or `$env:` first. The harness
shows it and does not run it. Remove a folder only after its real path is checked to be under `<harness home>/cli/<cli>/`.

## Screen (S7)

Read `harness-settings` and `harness-ui-components` whole first. Texts: `texts.md`.

- Outer tabs: the spec `usage-accounts` puts them in the section (its story S0); add "CLIs" there. If it is not built yet, build the tabs as
  its guide says. They are `DcfHarnessSettingsTabsComponent`, `plugins/core/src/ui/components/settings/tabs`. Tabs go outside the cards and never
  inside one, which is why the right side has no tabs.
- Copy the shape of `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts`: `top`, `main` framed with `cols: 4`, `left` with
  `{ layout: 1 }`, detail with `col: 3`, inside it `top` header, `main` form, `bottom` models. `tests/unit/structure/settings-layouts.test.ts`
  refuses other names, and checks the folder `plugins/<id>/src/ui/layout/`: make it read `src/cli/ui/layout/` too.
- `list`, `pane` and `models` inject `DcfHarnessProvidersService` (and `models` also `PROVIDERS_TRANSPORT`). First give them their
  state through a token whose default is that service, with the present specs green, then provide the one of the CLIs.
- Help: `helperText: "harness.ai.cli.help.<field>"` in `@uielement`, as in `plugins/core/src/shared/models/GeneralSettings.ts`.
- Save on change: `DcfHarnessSettingsSaveQueueService`, as `providers.service.ts` does.
- Quota: `ngx-decaf-progress` of the library, with the number in text beside it and the reset in local time.
- `src/ui` is the only folder the application compiles in a plugin. Add `src/cli/ui` and `src/cli/shared` in
  `src/frontend/src/app/plugins/tsconfig.browser-app.json` (include, and specs in exclude), `src/cli/ui` in
  `src/frontend/src/tailwind.css`, in the spec globs of `src/frontend/angular.json:177` and `src/frontend/tsconfig.spec.json:52`, and in the
  `exclude` of `plugins/providers/tsconfig.json`. `public-api.ts` and `ui/shell` stay the ones of the plugin.

## Tests

The fake `claude` of the `server` group is one Node script that answers `--version`, `auth status --json`, `get_usage`, the start of the
SDK and messages, and starts a child to prove that the group ends. Put it in `tests/integration/server/fixtures/`. The SDK starts a real
process with it, so the whole path is tested.

## Order

S1, S2, S3, S4, then S5, S6, S7. S1 to S3 already show models and quota. `GET /usage/accounts` with the CLI (C59) needs the spec
`usage-accounts` built; the rest does not. Each story is one commit or more under `DECAF-895`, with `PARITY.md` and
`plugins/providers/AGENTS.md` updated in the commit that changes the rule.
