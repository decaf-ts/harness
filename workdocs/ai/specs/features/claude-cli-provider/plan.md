# Claude through its installed CLI

**Approved**: 2026-12-23 - user: "Eu aprovo as duas specs e você já pode entrar no modo de orquestração"

## Problem

Someone who pays for a Claude plan cannot use it in the harness: a provider needs an address and a key, and the plan has
neither. The harness lists "Claude Code" as a runner (`plugins/runners`), but nothing starts it. The owner's DSH already
runs the CLI, with the choice of the program spread over more than 30 points in five files.

When this ships, a user with `claude` installed and signed in chooses its models in the chat, sees the 5-hour and weekly
quota through the API, and can keep more than one account. Another CLI later is one folder that follows the same contract.

## Skills

- `harness-plugin` (`workdocs/ai/skills`): bundles, models, processes, environment of a child process.
- `harness-settings` and `harness-ui-components` (`workdocs/ai/skills`): S7, the tab and its form.
- `decaf-angular`, `decaf-angular-renderer`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing` (`workdocs/ai/skills`): S7.
- `frontend-design` and `accessibility-audit` (global): S7.
- `typescript` (global): the driver contract.
- `security-check` (global): permission gate, child environment, login folders.
- `skt-code-documenter` (global): JSDoc of the contract.

## Shape

The code comes from the owner's DSH (`providers/cli/`), reorganised: driver, gate, message building, environment and
profiles. The live process is new, over the same Agent SDK. No provider package of a third party is installed.

1. chat -> `CliLlmService` (new) - an adapter registered under the id of door 1
2. `CliService` (new) - the entry: receives which CLI, reads its configuration and profile, picks `live` or `turn`
3. `ClaudeDriver` (new, follows `CliDriver`, door 2) - Agent SDK over the installed `claude`
4. `CliGate` (new) - each tool that changes something asks `harness-sandbox-policy` and `harness-approval-broker` (exist)
5. out: text, reasoning and usage as `LlmStreamChunk`; the session id of the CLI goes to `CliSession` (door 4)

```
plugins/providers/src/
  index.ts               bundles: providersBundle, cliBundle
  cli/
    index.ts             second entry of the plugin
    shared/              contracts, models CliProvider, CliProfile, CliSession
    backend/             CliService, CliDriver, CliGate, CliLlmService, http/, claude/
    ui/                  the tab "CLIs" (S7)
```

```mermaid
flowchart LR
    C["1. chat"] --> L["CliLlmService"]
    L --> S["2. CliService"]
    S --> D["3. ClaudeDriver"]
    D --> P["claude process"]
    D --> G["4. CliGate"]
    G --> A["sandbox policy and approval broker"]
    S --> R["5. CliSession"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | new term: `CliDriver` - what one installed program can do, lives in `plugins/providers/src/cli` |
| domain | new term: `CliProfile` - one login of a CLI: the one of the computer, or a folder of the harness |
| providers | `src/cli` may import `src/shared`; `src/shared` and `src/backend` never import `src/cli` |
| providers screen | `list`, `pane` and `models` read `DcfHarnessProvidersService` directly today; they receive their state through a token, so that both tabs use them |
| rules | `plugins/providers/AGENTS.md`: "no vendor code" gains the exception `src/cli/backend/<cli>/` |
| core | `LlmRoutingService.executeWithFallback` stops at an error marked `noFallback`; today it goes to the next provider after any error, and the tools the program ran would run twice |
| cost | `GET /usage/accounts` also lists a CLI that is on, with `kind: "cli"` |
| stored data | three new tables; nothing to migrate |

```mermaid
erDiagram
    CliProvider ||--|{ CliProfile : "has"
    CliProvider ||--o{ CliSession : "answers"
    CliProfile ||--o{ CliSession : "signed in as"
```

New: the three entities. One-way constraints: one `CliSession` per conversation and CLI, one default `CliProfile` per CLI.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /cli` | - | the known CLIs: installed, version, signed in, on | `200`, `401` | same guard as `/providers` |
| `GET /cli/:id` | - | configuration, status and models | `200`, `401`, `404` | same guard as `/providers` |
| `PUT /cli/:id` | the fields to change | the same as `GET` | `200`, `401`, `400`, `404` | same guard as `/providers` |
| `POST /cli/:id/models` | - | the models after the fetch | `200`, `401`, `404`, `409` | same guard as `/providers` |
| `GET /cli/:id/usage` | `profile`, `refresh=1` optional | plan, windows, `fetchedAt`, `stale` | `200`, `401`, `404`, `409` | same guard as `/providers` |
| `GET /cli/:id/profiles` | - | name, account, plan, signed in, default | `200`, `401`, `404` | same guard as `/providers` |
| `POST /cli/:id/profiles` | `{ name }` | the profile and the sign-in command | `201`, `400`, `401`, `404`, `409` | same guard as `/providers` |
| `PUT /cli/:id/profiles/:profile` | `{ name?, isDefault?, token? }`; `token` is never answered | the profile | `200`, `401`, `400`, `404` | same guard as `/providers` |
| `DELETE /cli/:id/profiles/:profile` | - | `{}` | `200`, `401`, `404`, `409` | same guard as `/providers` |

`GET /cli/:id/usage` answers `{ status, plan?, windows, fetchedAt?, stale }`, with the windows of `UsageAccount` in the spec
`usage-accounts` and the statuses `ok`, `unsupported`, `unauthorized` and `unavailable`.

`409`: the CLI is not installed or not signed in, the name is taken, or the profile is `terminal`, the default or has a turn running.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Provider id in sessions and history | `claude-cli` | `claude`: reads as the provider by key |
| 2. Contract of a CLI | `interface CliDriver { id; command; status(config); models(config); usage(config); turn(request): AsyncIterable<CliChunk>; open?(request): Promise<CliConversation> }` | one adapter with a branch by name, as in the DSH |
| 3. Folder of a profile | `<harness home>/cli/<cli>/<profile id>/`, mode `0700`, given to the program as `CLAUDE_CONFIG_DIR` | a copy of the login of the computer, as in the DSH: two folders with one renewal token, which works once |
| 4. Tables | `harness_cli_providers`, `harness_cli_profiles`, `harness_cli_sessions` | session ids inside the settings, as in the DSH |
| 5. Package of the program | `@anthropic-ai/claude-agent-sdk` as optional peer, with `pathToClaudeCodeExecutable` always set | its bundled program: a second Claude Code to update |
| 6. Second entry of the plugin | `bundles = [providersBundle, cliBundle]` | a plugin of its own: owner, "tem que ficar lá" |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The CLI is found and configured (P1)

**Acceptance Criteria**

1. WHEN `claude` is on `PATH` THEN `GET /cli` SHALL say it is installed, with its version, and whether it is signed in, with account and plan
   - not on `PATH` → installed `false` and no process started
2. WHEN the command is changed to a path that is not an executable file THEN `PUT /cli/claude` SHALL answer `400` and keep the old one
3. The configuration SHALL have command, way (`auto`, `live`, `turn`), isolated, MCP servers, environment, time limit and on; a new one SHALL have way `auto`, isolated `true` and be off
4. WHEN a variable is marked secret THEN its value SHALL go to the encrypted store and no answer SHALL contain it
5. The program SHALL NOT receive a variable of the harness, a key of a provider, or an inherited variable that changes its account, address or model
6. WHILE the plugin or the CLI is off, no `claude` process SHALL exist and its models SHALL not be offered

### S2: Models and reasoning (P1)

**Acceptance Criteria**

7. WHEN the CLI is turned on for the first time THEN the system SHALL fetch its models and offer all of them
8. WHEN the models are fetched again THEN new ones SHALL be added at the end and each stored one SHALL keep its place and whether it is on
9. WHEN a model is turned off THEN `GET /ai/providers` SHALL not list it
10. Each model SHALL offer the reasoning levels the CLI announces for it, and none when it announces none
11. IF the fetch fails THEN the stored list SHALL stay the same and the answer SHALL say why

### S3: Quota (P1)

**Acceptance Criteria**

12. WHEN `GET /cli/claude/usage` is called THEN the answer SHALL have the 5-hour and weekly windows, and the weekly ones by model with the name of the model, each with used percentage and reset
13. The system SHALL ask the program and SHALL NOT send a message to a model, read the login file for the token, or call the address of the provider
14. WHEN an answer is less than 5 minutes old THEN it SHALL be reused, unless `refresh=1`
15. IF the program does not answer in 30 s, or fails, THEN the last answer SHALL be given with `stale: true`; without one, status `unavailable`
16. IF the login has no plan limits THEN the answer SHALL say `unsupported`, never 0%
52. IF the login of a profile is expired and can still be renewed THEN only a conversation SHALL start the program with it; the state, the models, the profiles and the quota SHALL give the last known answer with `stale: true`

### S4: Conversation by message (P1)

**Acceptance Criteria**

17. WHEN the user sends a message with a model of `claude-cli` THEN text and reasoning SHALL arrive in parts and the turn SHALL end with its tokens, separated in input, output, cache read and cache write
18. WHEN the second message is sent THEN the program SHALL resume its own session and receive only that message
19. IF the stored session no longer exists and nothing was shown yet THEN the message SHALL be sent once more with the earlier conversation as fenced text
20. WHILE the mode of the chat is "Accept edits" (`workspace-write`) or "Auto-approve" (`auto`), the program SHALL run in `acceptEdits` or `auto`, and what it asks SHALL go to the person (owner, 2026-12-23)
    - `auto` not offered to the model or the account → the program asks
21. WHILE the mode of the chat is "Use agent permissions" (`ask`) or `read-only`, the program SHALL run in `default` and every tool that does more than read SHALL ask, also with `isolated` off; the request of a command SHALL say that it runs without isolation (owner, 2026-12-23)
22. IF the mode, the sandbox policy or the approval cannot answer THEN the tool SHALL be denied, and a mode that gets narrower while a message is answered SHALL hold for the next tool (owner, 2026-12-23)
23. WHILE `isolated` is on, no settings, hook, MCP server or skill of Claude Code SHALL be loaded; the turned-on MCP servers and the `CLAUDE.md` of the workspace, up to 64 KiB, SHALL be given
24. WHILE `isolated` is off, the program SHALL load its user, project and local settings as in a terminal, and their `defaultMode` SHALL never win over the mode of the chat (owner, 2026-12-23)
57. WHILE `isolated` is off and the profile is not `terminal`, the program SHALL receive the settings and MCP servers of the computer without the keys that choose a login
25. IF the conversation has no workspace THEN the turn SHALL fail and no process SHALL start
26. WHEN a request comes without a session THEN it SHALL run without tools and store no session
27. WHEN the user stops the turn THEN the program and everything it started SHALL be gone within 10 s
53. WHILE the mode of the chat is `danger-full-access`, chosen by somebody, the program SHALL run in `bypassPermissions` and nobody SHALL be asked; in any other, a tool not in the list of tools that only read SHALL ask when it reaches the harness, one of an MCP server included (owner, 2026-12-23)
54. A write to the data folder of the harness SHALL be denied without asking in every mode, full access included, also when it is inside the workspace (owner, 2026-12-23)
55. The program SHALL NOT receive the system prompt or the tool list of the harness
56. WHEN the last answer in the conversation is not the last one the program gave, because of another provider or a compaction, THEN the next turn SHALL give it the whole earlier conversation as fenced text

### S5: Live conversation (P1)

**Acceptance Criteria**

28. WHEN the way is `auto` THEN the second message of a conversation SHALL be answered by the same process as the first
29. IF the live process fails before any text, reasoning or tool THEN the same message SHALL be answered by `turn`, and the user SHALL see one answer
30. IF it fails after that THEN the error SHALL be shown and the message SHALL not be sent again, to this program or to the next provider of the routing chain
31. WHEN 10 minutes pass without a message THEN the process SHALL end, and the next message SHALL resume the session
32. WHEN the conversation is archived, the CLI is turned off, the plugin is turned off or the server stops THEN its process SHALL end
33. WHEN the model, the reasoning level or the approval mode changes between messages THEN the next message SHALL use the new one

### S6: Profiles (P2)

**Acceptance Criteria**

34. The profile `terminal` SHALL always exist and use the login of the computer where it is, with no link and no copy, on Linux, macOS and Windows
35. WHEN a profile is created THEN the system SHALL make its folder, readable only by the user, and answer the command that signs in to it
36. WHEN the user signs in with that command THEN `GET /cli/claude/profiles` SHALL show its account and plan
37. IF the login is already the one of another profile THEN the list SHALL say it is repeated and the profile SHALL not be used
38. WHEN another profile becomes the default THEN new conversations SHALL use it, and an existing one SHALL keep the profile it started with
39. IF the profile of a conversation is signed out THEN the turn SHALL fail with its name, and never run on another login
40. WHEN a profile is removed THEN its folder, its row and its secrets SHALL be gone; `terminal`, the default one and one with a turn running SHALL not be removable
58. WHEN a conversation continues after its profile was removed THEN it SHALL use the default one, with the earlier conversation as fenced text
41. WHERE a login token is given to the profile by the user, it SHALL be in the encrypted store and reach only the program

### S7: The settings screen (P2, after the API works)

The CLIs in the same screen as the providers: the CLI on the left, its settings on the right.

**Acceptance Criteria**

42. The providers section of Settings SHALL have the tab "CLIs" right after "Por chave", which SHALL stay as it is; the tabs of other plugins come after
43. WHEN the tab "CLIs" is open THEN the CLIs SHALL be listed on the left, with name, mark and state, and the selected one shown on the right; below 640 px, one over the other
44. The right side SHALL have, from top to bottom: the header with name, installation, login and the on switch; the form of the settings; the profiles and the quota; the models
45. WHEN the settings are shown THEN every field SHALL have under its label what it is for, with the texts of `texts.md`, in Portuguese and English
46. WHEN a field changes THEN it SHALL be saved without a save button, and a failure SHALL show the reason and a retry
47. WHILE the CLI is not installed or not signed in, the screen SHALL say which one and show the command to run, with a copy button
48. WHEN the switch "isolated" is turned off THEN its help SHALL say that what Claude Code already allows runs without asking
49. The screen SHALL be made of the parts that exist: the layout, list, header and models of the providers plugin, the settings item and tabs of the core plugin, and the progress bar of the library; the only new part SHALL be the rows of the quota
50. The model list SHALL behave as the one of the providers by key: fetch, on or off, and reasoning levels (reordering removed from both by the settings pages, 12cf0e64, 2026-12-23)
51. The screen SHALL be usable with the keyboard, and readable in the light and dark themes and at 390 px

## Out of scope

| Excluded | Why |
| --- | --- |
| Codex, OpenCode and other CLIs | owner: only Claude now, to see whether it works |
| Sign in with a subscription inside the harness | owner: not ported |
| Quota from the web address or from the status line | owner: the last reading is enough |
| Tools of the harness inside the CLI | needs an MCP server of ours; later |
| Choosing the account by its remaining quota | the DSH has it for subscriptions; later |
| A process that survives the restart of the server | most of the code of the agent orchestrator, no request for it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Where the login of a new profile is | in its folder, written by `claude`; the row has only name, account and plan | the program reads and renews it only there; a copy in the encrypted store would go stale, and the renewal token works once | n |
| Login token of criterion 41 | the one of `claude setup-token`, valid for a year | it is the only login the program takes from outside a folder; it may not give the quota | n |
| Live process | Agent SDK with an open input | the ACP bridge of the agent orchestrator is the other way if the first check of S5 fails | n |
| Limit of live processes | 5, the oldest idle one ends first | each is a whole Claude Code in memory | n |
| Images in a message | the models are offered with `vision: false` | the DSH does not send them to a CLI either | n |
| Mode of a child conversation | `harness-permissions` decides its mode, as for our own tools | same rule for every tool | n |
| Skills in an isolated CLI | not given | the DSH does not deliver them to Claude either | n |

**Open questions:**

1. Is distributing this covered by the terms of Anthropic? The [Agent SDK page](https://code.claude.com/docs/en/agent-sdk/overview) asks for approval to offer the login or the limits of a plan. (blocks go-live outside the owner's machine)

## Differences from the source

None - the screens named as reference give the pattern, not a drawing

## Sources

- `workdocs/ai/analisys/ANALYSIS-23-12-2026-usage-accounts-from-dsh.md` - section 5.2 and the decisions of section 9
- owner's DSH, `providers/cli/` - `drivers/claude-sdk.ts`, `adapter.ts`, `claude-home.ts`, `prompt.ts`, `clis-profiles.ts`
- agent orchestrator, `backend/internal/adapters/agentaccount/claude.go` - quota asked to the program, one folder per account
- `guide.md`, in this folder - where each piece goes, what to copy and the traps; it adds no obligation
- `texts.md`, in this folder - binding - the help text of each field
- `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts` - binding - list on the left, selected item on the right
- owner, 2026-12-23: one entry class and one contract; its own folder and second entry in the providers plugin; `isolated` on by default; profiles as in the DSH, with persistence
