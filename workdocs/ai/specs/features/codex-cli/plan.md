# Codex through its installed CLI

**Approved**: 2026-12-29 - user: "spec ja ta aprovada"

The owner approved before the plan was written and asked for no stop. What was decided without them is in `## Assumptions` (`n`) and `## Open questions`.

## Problem

Someone who pays for a ChatGPT plan and has `codex` installed cannot use it in the harness. The CLIs tab, the first-run window and the chat know one program, Claude Code; a ChatGPT login is no address and key, so a provider by key does not serve either.
The owner's DSH already runs both. The owner's words: bring Codex "following the same patterns we already have for Claude, without losing functionality".

When this ships, a person with `codex` installed and signed in turns it on in Settings or in the first-run window, chooses its models in the chat, works in the same four approval modes, answers its questions in the same card, keeps more than one account and sees the quota. A third CLI is one driver folder and its registration.

## Skills

The implementer and the reviewer load these before the first file, in this order.

| Skill | Slices | Why |
| --- | --- | --- |
| `harness-plugin` (with `references/decorators.md` and `references/persistence.md`) | all | every change is in a plugin; processes, environment of a child, models |
| `typescript` | 1 to 4 | the driver contract and the protocol types |
| `security-check` | 1, 3, 4 | permission gate, login folders, child environment |
| `vitest` | all | the server tests and the fake program |
| `harness-settings` | 5 | the CLIs tab is a settings layout |
| `harness-ui-components`, `harness-ui` | 5 | rows, texts and which shared component to use |
| `decaf-angular`, `decaf-angular-renderer`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells` | 5 | the layout model, its components and their specs |
| `frontend-design`, `accessibility-audit` | 5 | the quality floor of any screen |
| `skt-code-documenter` | all | JSDoc of what is exported |

## Code map

First query: `codegraph explore "CliDriver CliGate createCliGate CliConversations ClaudeDriver KNOWN_CLIS CliProfiles CliQuota"`

| Read | For |
| --- | --- |
| `plugins/providers/src/cli/backend/CliDriver.ts` | the contract the new driver implements and slice 1 widens |
| `plugins/providers/src/cli/backend/CliGate.ts`, `permission.ts` | the one place that decides a tool |
| `plugins/providers/src/cli/backend/services/CliConversations.ts` | live processes, resume, fallback; it calls `turn` and `open` |
| `plugins/providers/src/cli/backend/services/{CliProfiles,CliQuota,CliModels}.ts`, `processes.ts`, `environment.ts`, `messages.ts` | what a driver receives and must use |
| `plugins/providers/src/cli/backend/claude/` | the pattern to follow, file by file |
| `plugins/providers/src/cli/backend/drivers.ts` | the registration |
| `plugins/providers/tests/unit/cli/support.ts` | `openBench`, `otherDriver`, `fakePermissions` |
| `tests/integration/server/fixtures/fake-claude.{ts,cjs}` | the pattern of the fake program |
| `plugins/providers/src/cli/ui/`, `plugins/providers/src/ui/services/onboarding.service.ts`, `plugins/providers/src/ui/i18n/{en,pt}.json` | slice 5 |
| `plugins/usage/src/backend/UsageAccountsService.ts` | how a CLI becomes an account of the usage page |

The protocol is read from the installed program, never from memory: `codex app-server generate-ts --out <temporary folder>` and `codex app-server generate-json-schema --out <temporary folder>`. This plan was checked against version 0.180.0.

## Parity

"Here" is what Codex gets. `Same` means the behaviour the Claude CLI has today. "Schema" is the generated protocol of 0.180.0; "probe" is the real program started with an empty home, no login and no turn paid.

### What our Claude CLI does

| Capability | Codex here | Proof, or why it differs |
| --- | --- | --- |
| Detection and version | Same | `codex --version` |
| Sign-in state, account, plan | Same; workspace name takes the place of the organization | schema `account/read`: `email`, `planType`, `workspaceName` |
| Sign-in command to copy | Same: `codex login`, with `CODEX_HOME` for a profile | `codex login --help` |
| "The login expired, the next conversation renews it" | **Not possible.** An expired login shows as signed in until Codex refuses it; then the quota says `unauthorized` | the date is only in the login file, which the harness never reads; the protocol has no field for it |
| Profiles, each with its folder | Same: the folder is the `CODEX_HOME` of the profile | probe: an empty home starts and answers signed out |
| Repeated login refused | Same rule, account and workspace | `account/read` |
| Login token of a profile | Same, given as `CODEX_ACCESS_TOKEN` | the variable is in the program and `codex login` has `--with-access-token`; with a real token: owner to try |
| Model list, order, switches | Same | schema `model/list`; probe: it answers signed out |
| Reasoning levels of each model | Same, the ones announced | `supportedReasoningEfforts` |
| Context window | **Not shown** | `model/list` has none; only the `codex debug` command does, a debug output with no contract |
| Model reads images | Same, now by model | `inputModalities` |
| One process for each conversation, or for each message | Same (`auto`, `live`, `turn`) | one `app-server` takes many `turn/start` |
| Resume, rebuild of a lost session, history as text | Same | schema `thread/resume`; probe: a lost one answers `no rollout found` |
| Streaming of text and reasoning | Same; the reasoning is the summary Codex gives | `item/agentMessage/delta`, `item/reasoning/summaryTextDelta` |
| Tokens of each answer, cache included | Same | `thread/tokenUsage/updated` |
| Lines of tool activity | Same format | `item/started`: `commandExecution`, `fileChange`, `mcpToolCall`, `webSearch` |
| Progress of subagents | Same: `[task]` lines | `collabAgentToolCall`, `subAgentActivity` |
| Images of the new message | Same, and the same `502` | `turn/start` takes a data URL |
| The four approval modes and `read-only` | Same decisions, table in S4 | schema; the effect of an accepted action in the real program: owner to try |
| Harness data never written, in every mode | Same for writes of files. In "Accept edits" and "Auto-approve" it also holds for commands, which Claude does not have | gate, and probe: the sandbox of Codex, started alone, let a command write in the workspace and refused it in a protected folder inside it, and the move of that folder |
| A mode narrowed while answering | Same for what asks the harness. **In "Auto-approve"** an action that already began, inside the sandbox, may finish; the next one follows the new mode | Codex does not ask before a confined action, and `turn/settings/update` has no permission field |
| Questions to the person | Same card, for both ways Codex asks | `item/tool/requestUserInput`; `agentMessage` with `questions` and `delivery: "async"` |
| Stop, time limit, pause while a question is open | Same | `turn/interrupt`, then the end of the process group |
| Quota of the plan, reused for five minutes | Same; windows with another length also show | `account/rateLimits/read` |
| Secrets out of the child environment | Same | `inheritedEnvironment`, and the names of S2 |
| Isolated or with the configuration of the computer | Same for a profile of the harness. **With the login of the computer two things cannot be left out:** the global `AGENTS.md` and the command rules (`rules/*.rules`) | probe: `instructionSources` still lists the global file; only `codex exec` has the switches |
| Not isolated, with a profile of the harness | Same, by links to the configuration, as DSH does | Codex reads rules, skills and `AGENTS.md` only from its home |
| MCP servers of the settings | Same | probe: a server given with the thread is started |
| Text of the agent | Same | `developerInstructions` |
| Project instructions switch | Same | probe: `project_doc_max_bytes=0` drops the `AGENTS.md` of the workspace |
| Request without a conversation has no tools | Same | `environments: []`, `ephemeral`, `read-only`, `never` |
| Tools of the harness offered to the program | None, as in Claude | Claude has none either: `CliRequest` carries no tool |
| Settings tab, first-run window, usage page, English and Portuguese | Same | S5 |

### What the Codex of DSH does and our Claude CLI does not

| Capability of DSH | Codex here | Proof, or why it differs |
| --- | --- | --- |
| Plan lines | Taken: `[plan] <status>: <step>` | `turn/plan/updated` |
| Several files, and moves, in one patch | Taken: one question with every place | `fileChange` item: `changes[].path`, `move_path` |
| Full access never asks | Taken for the person. The program still asks the harness, so the data of the harness stays protected, which DSH does not do | binding decision 15; the gate answers alone |
| Configuration of the computer by links | Taken: `config.toml`, `AGENTS.md`, `skills`, `plugins`, `prompts`, `rules`; never the login, the sessions or the history | row above |
| Network and extra writable folders of a profile | Not taken | our Claude CLI has no such setting; the person is asked instead |
| Time limit pauses during an approval | Not taken | our Claude CLI pauses only for a question; one rule for both |
| Questions, service tiers, steer by the person, fork, compaction, goals | Questions taken; the others are not in DSH's Codex nor in our Claude CLI | `## Out of scope` |

## Shape

It reuses the entry, the tables, the profiles, the quota, the processes, the live conversations, the gate and the screens of the CLIs as they are; what is new is one driver folder, over the `app-server` of the installed program, and a contract that no longer supposes one file for each write.
Who may do what is decided only in `CliGate`; how a mode is told to Codex, only in the table of `backend/codex/permission.ts`; both are reached by the plugin's unit tests with no program installed.

1. chat -> `CliLlmService` (exists) - the message, under the provider of door 1
2. `CliConversations` (exists) - picks live or one process, resumes, falls back; it hands the folders of the harness to the driver
3. `CodexDriver` (new) - follows the contract of door 2
4. `CodexServer` (new) - one `codex app-server` over stdio (door 4), started through `CliProcesses` (exists)
5. `CodexThread` (new) - starts or resumes the thread, sends the message, turns what arrives into `CliChunk`
6. `CliGate` (exists, door 2) - each request of approval or question goes there and its answer goes back
7. out: `CliChunk` to the chat, and `CliSession` (exists) keeps the id of the thread for the next message

```mermaid
sequenceDiagram
    participant L as CliLlmService
    participant C as CliConversations
    participant D as CodexDriver
    participant T as CodexThread
    participant S as CodexServer
    participant G as CliGate
    participant R as CliSession
    L->>C: 1. message
    C->>D: 2. CliRequest, with resume and protected folders
    D->>S: 3. app-server through CliProcesses
    D->>T: 4. thread/start or thread/resume, then turn/start
    S->>T: 5. deltas, items, tokens
    T->>G: 6. approval or question
    G-->>T: accept, decline or answers
    T-->>L: 7. CliChunk
    C->>R: 7. id of the thread
```

```
plugins/providers/src/
  shared/clis.ts           id and name of each known CLI: read by drivers.ts and the first-run window
  cli/backend/
    CliDriver.ts CliGate.ts      door 2
    hidden.ts tool-lines.ts time-limit.ts   taken out of claude/, used by both
    codex/
      CodexDriver.ts  server.ts  thread.ts  permission.ts  approvals.ts
      questions.ts  activity.ts  status.ts  models.ts  usage.ts
      environment.ts  computer.ts        home, links, overrides, rules
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a write of a CLI meant one file, now one or more; `CliGate` is the only reader, and `ClaudeDriver` keeps giving one |
| domain | a call may say that the program did not apply the mode (`byMode`); only the Codex driver says it |
| stored data | nothing to migrate: `CliProvider`, `CliProfile` and `CliSession` are keyed by the id of the CLI |
| readers | `GET /cli` lists two programs: Settings, the first-run window and the usage page show the second one |
| readers | the texts that name Claude Code for any CLI take the name of the row |

```mermaid
erDiagram
    CliProvider ||--o{ CliProfile : "has"
    CliProfile ||--o{ CliSession : "answers"
```

New: nothing - one more value of the CLI id in the three tables. One-way constraint: that id is `codex` (door 1).

## Surface

None - nothing consumed outside: `/cli`, `/cli/:id` and what is under it keep their shapes and take the id `codex`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Id of the CLI and of its provider | `codex`, and `codex-cli` for the models; stored in rows and in the conversations | `openai-cli`: the id is the program, as `claude` is, and `providerMark` already knows `codex` |
| 2. Contract of a driver, additions only | `CliToolCall.paths?: string[]` (every file of a write, moves included; `path` stays for one), `CliToolCall.byMode?: true` (the program did not apply the mode, so the gate does), `CliRequest.protectedFolders?: string[]` (folders no write of the program may reach) | a branch by name in the gate or in `CliConversations`: each new CLI would edit the callers |
| 3. Home of a profile | `<harness home>/cli/codex/<profile id>/` is its `CODEX_HOME`; while not isolated it holds links named `config.toml`, `AGENTS.md`, `skills`, `plugins`, `prompts`, `rules` to the home of the computer | copies: they go stale and duplicate what may hold a key. Overrides alone: they carry no rules, skills or `AGENTS.md` |
| 4. How Codex is run | the installed `codex app-server`, JSON lines over stdio, no new dependency | an SDK package over `codex exec`: it has no approvals and no questions, so the modes would be lost |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The driver contract and the gate serve any CLI (P1)

Claude Code works the same, and a write of many files is one decision.

**Acceptance Criteria**

1. IF one of the `paths` of a write is data of the harness, relative, or has `..` THEN the gate SHALL refuse the whole call in every mode, name that path, and ask nothing
   - `["<ws>/a", "<data>/b"]` in full access → refused; the same with the data reached by a link → refused
2. WHEN a write with `paths` has to be asked THEN the gate SHALL send 1 approval whose reason names every real place, and refuse afterwards if a link leads elsewhere
3. WHILE the mode is `edits` or `auto`, WHEN a write with `byMode` has every real target inside the workspace THEN the gate SHALL allow it with 0 questions
   - a link inside the workspace that leads out → 1 question; `ask` and `read-only` → 1 question; `full` → 0 questions
4. WHEN a `command` with `byMode` arrives in `edits` THEN the gate SHALL ask 1 question, as for a call without it
5. WHEN a call has neither field THEN the gate SHALL decide as today: every unit test of the CLIs that exists at `a119aa2dd` passes with its file unchanged
6. The conversation service SHALL give the driver in `protectedFolders` the real path of the persistence root and of every protected folder of the policy, and only the persistence root in full access
7. The name of each CLI SHALL come from one list, `src/shared/clis.ts`, read by `drivers.ts` and by the first-run window; under `plugins/providers/src/cli` only `drivers.ts` and the driver's own folder name a CLI

### S2: Codex: program, login, profiles, models and quota (P1)

The driver answers what the settings ask, with no message spent. It is not registered yet.

**Acceptance Criteria**

8. WHEN the state is asked THEN the driver SHALL answer `installed`, `version` `0.180.0` for `codex-cli 0.180.0`, `signedIn`, `account`, `organization` and `plan` from `account/read` with `refreshToken: false`
   - `account: null` → `signedIn: false` and `signInCommand` `codex login`; an API key login → signed in with no account; no program → `installed: false` and 0 processes
9. IF the program does not answer in 30 seconds, or refuses `initialize`, THEN the state SHALL be `stale` with `reason: "unanswered"` and never signed out
10. WHEN the models are fetched THEN the driver SHALL read every page of `model/list`, leave `hidden` ones out, put the `isDefault` one first, and give each its levels and `vision` true only with `image` in `inputModalities`
11. WHEN the quota is read THEN the windows SHALL have `kind` `5h` for 300 minutes, `week` for 10080, `30d` for 43200 and `<n>h` or `<n>d` for another length, `usedPercent`, `remainingPercent` and `resetsAt` as an ISO date
    - a limit other than the main one carries `model`; the same window twice → once
12. IF the login has no plan THEN the quota SHALL be `unsupported`; IF Codex refuses the login THEN `unauthorized`; IF it fails otherwise THEN `unavailable`
13. The environment of the program SHALL have none of `OPENAI_API_KEY`, `CODEX_API_KEY`, `CODEX_ACCESS_TOKEN`, `OPENAI_BASE_URL`, `OPENAI_ORGANIZATION`, `OPENAI_FEDERATION_RULE_ID`, `OPENAI_IDENTITY_TOKEN_FILE`, `CODEX_THREAD_ID` inherited from the server; the variables of the user come after and win
14. WHEN a profile of the harness is used THEN `CODEX_HOME` SHALL be its folder, `CODEX_ACCESS_TOKEN` its token when it has one, and the sign-in command SHALL set `CODEX_HOME` for the shell of the system
    - POSIX → `CODEX_HOME='<folder>' codex login`; Windows → the PowerShell form; the login of the computer keeps the `CODEX_HOME` it already has
15. The driver SHALL never open, copy or link the login file: its content appears in no row, answer or log
16. WHEN a question about the state, the models or the quota ends THEN its process SHALL be over

### S3: Codex: conversation, resume, images, stop and isolation (P1)

A message is answered with no right to change anything: read only, until S4.

**Acceptance Criteria**

17. WHEN a message is sent THEN the driver SHALL give the id of the thread, the text and the reasoning in the order they arrive, and at the end 1 `usage`
18. The `usage` SHALL be of this answer only: the total less the total at its start, with `inputTokens` without the cached ones
    - total before 100 in, 40 cached, 10 out; after 250, 90, 30 → input 100, cache read 50, output 20
19. WHEN the conversation goes on THEN the driver SHALL send `thread/resume` and only the new message; IF the thread is lost THEN it SHALL start another once, with the history
20. WHILE the way is live, WHEN two messages are sent THEN 1 process SHALL answer both; IF it fails before anything was shown THEN the message SHALL be answered by its own process, and never again after something was shown
21. WHEN a thread is started or resumed THEN the request SHALL carry the sandbox or the permission profile, `approvalPolicy` and `approvalsReviewer: "user"`; with no `permission` or no `gate` they SHALL be `read-only` and `never`
22. WHEN a request has no conversation THEN the thread SHALL be `ephemeral` with `environments: []`, `read-only` and `never`, take `instructions` as `developerInstructions`, and give no session
23. The text of the agent SHALL go in `developerInstructions`; IF `projectInstructions` is `false` THEN the thread SHALL carry `project_doc_max_bytes: 0`
24. WHEN the message has images THEN each SHALL follow the text as a data URL, in order; earlier images are never sent
25. WHEN the person stops THEN the driver SHALL send `turn/interrupt`, end the process group if the turn is not over in 5 seconds, and the message SHALL not be sent again
26. IF the answer passes the time limit THEN the driver SHALL stop it the same way with an error that has `stopped`; the time of an open question does not count, the time of an approval does
27. IF the turn fails THEN the error SHALL have the reason of Codex with each secret value of 8 characters or more masked; an `error` with `willRetry: true` shows nothing
28. WHILE isolated, the thread SHALL carry `model_provider: "openai"`, `notify: []`, the features `hooks`, `plugins` and `apps` off, each MCP server of the home in use disabled by name, and the ones of the settings
29. WHILE not isolated, WHEN a profile of the harness is used THEN its folder SHALL have the links of door 3, only for what exists; WHEN it is isolated again THEN they SHALL be gone and what they led to intact
30. The harness SHALL never change the trust of a folder in the configuration of Codex: the thread carries `trust_level: "untrusted"` for the workspace unless that configuration already trusts it
31. IF the program asks something the driver does not know THEN it SHALL answer the JSON-RPC error `-32601` and go on
32. The log SHALL have the start and the end of each process, and no text of a message, argument or variable

### S4: Codex: approvals, questions and activity, offered by the server (P1)

The four modes of the chat hold, and `codex-cli` is offered.

**Acceptance Criteria**

33. The mode of the conversation SHALL reach Codex by this table, and by no other place

    | Mode | Sandbox | `approvalPolicy` | Who decides |
    | --- | --- | --- | --- |
    | `read-only`, `ask` | `read-only` | `untrusted` | the person, each write, command and tool that is not a read |
    | `edits` | permission profile `harness` | `on-request` | edits and commands inside the workspace pass in the sandbox; leaving the workspace, the network and `.git` reach the person; hooks stay read only |
    | `auto` | permission profile `harness-auto` | `on-request` | the same, and the network and `.git` pass without a question; hooks, `.git/config` and `.git/config.worktree` stay read only and leaving the workspace reaches the person |
    | `full` | `danger-full-access` | `untrusted` | the gate, with no question |

34. The profile `harness` SHALL extend `:workspace` and give each of the `protectedFolders` only `read`
35. WHEN Codex asks for a command THEN the gate SHALL decide it, and the answer SHALL be `accept` or `decline`, never one that lasts for the session or changes a rule
    - a network request → a tool named by its host, not a command; the answer stopped → `cancel`
36. WHEN Codex asks for a patch THEN the call SHALL have every path of its item, `move_path` included, and `byMode`; IF the item is unknown THEN `decline` with no question
37. WHEN Codex asks for more permissions THEN the driver SHALL grant none; an approval of an MCP tool SHALL go to the gate as a tool; another form of an MCP server SHALL be cancelled
38. The driver SHALL give `default_tools_approval_mode: "prompt"` to each MCP server in `read-only` and `ask`, and to the ones of the settings in every mode
39. IF the mode gets narrower while a message is answered THEN the next approval SHALL follow the new mode, and at the next action the turn SHALL be interrupted and go on in the same thread with the new mode, 1 time for each change
40. WHILE the mode is `read-only` or `ask`, IF the home in use has a command rule file THEN the message SHALL be refused before it is sent, with a text that says why and the two ways out: a profile of the harness, or another mode
41. WHEN Codex asks a question and waits THEN the person SHALL see the question card, in every mode, and the answers SHALL go back by the id of each question
42. WHEN Codex asks without waiting THEN the person SHALL see the same card and the answer SHALL enter the running turn; IF the turn is over THEN it SHALL start another in the same answer
43. IF nobody can answer THEN Codex SHALL receive the advice to go on with its best judgement
44. WHEN an action starts THEN the answer SHALL have 1 reasoning line: `[tool] shell`, `[tool] edit <path>`, `[tool] <server>.<tool>`, `[tool] web search`, `[task] <text>`, `[plan] <status>: <step>`, with the limits of the lines of today
45. WHEN something comes from the thread of a subagent THEN it SHALL add no text and no tokens to the answer; its approvals SHALL go to the same gate
46. WHEN the server starts THEN `GET /cli` SHALL list `claude` and `codex`, off and isolated, and with Codex on its models SHALL be offered under `codex-cli` with `ownTools`
47. WHEN the conversation is archived, the CLI or the plugin is turned off, or the server stops THEN the process of Codex SHALL end

### S5: Codex on the screens, texts and documentation (P1)

A person does everything above without a terminal, but for the sign-in.

**Acceptance Criteria**

48. WHEN the person opens Settings > Providers > CLIs THEN the page SHALL show a row for Codex with its mark, state and the same settings as Claude Code, and a change in one row SHALL be saved only to its program
49. IF Codex is not installed THEN its row SHALL show `npm install -g @openai/codex`; IF signed out THEN the sign-in command, with a button that copies it
50. The row of Codex SHALL never name Claude Code: the help of "Isolated", "MCP servers" and "Login token" says the name or the command of its own program, and the one of "Isolated" says what the login of the computer cannot leave out
51. WHEN the quota of Codex is shown THEN each window SHALL have a name: "5 hours", "Week", "Week, <model>", or its length such as `30d`
52. WHEN the first-run window opens THEN it SHALL show both programs; WHEN the person chooses Codex and goes on THEN Codex SHALL be on and one of its models the default
    - both ready and nothing chosen → Claude Code is picked, as today
53. WHEN Codex is on THEN the usage page SHALL list it as `codex-cli` with its windows
54. The new texts SHALL all exist in English and in Portuguese
55. The `README.md` of the providers plugin, the module map of `AGENTS.md`, `PARITY.md` and the skill `harness-plugin` SHALL say how Codex runs, the table of modes, what the login of the computer cannot leave out, and that a new CLI is a folder, a line of `clis.ts` and a line of `drivers.ts`

## Out of scope

| Excluded | Why |
| --- | --- |
| Tools of the harness offered to the program | Claude has none; it would be a new capability for both |
| Service tiers, goals, compaction and fork by command, steer by the person | neither our Claude CLI nor DSH has them |
| `auto_review` of Codex as the person who approves | it would approve what the harness never sees |
| Context window of the models | only a debug command tells it |
| Sign-in inside the harness | the same rule as Claude: a command to paste, and the harness never sees the login |
| Codex in `plugins/runners` and `plugins/modlens` | other features, with their own lists |
| `plugins/providers` renamed or split | not asked |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Which interface of the program | `codex app-server` over stdio | DSH took it; the only one with approvals and questions | n |
| Full access asks the harness | `untrusted`, answered at once by the gate | our Claude keeps the data of the harness safe in full access; `never`, which DSH takes, would not | n |
| "Accept edits" and commands | commands inside the sandbox of the workspace run without a question; leaving the workspace, the network and `.git` ask | decided by the owner, 2026-12-29 | y |
| "Auto-approve" | the sandbox of Codex, with the network and `.git` (hooks read only); leaving it asks | decided by the owner, 2026-12-29 | y |
| `read-only` sandbox in "Use agent permissions" | an action nobody was asked about fails instead of running | fails closed if a version of Codex stops asking | n |
| Tokens | input without the cached ones | how the Claude CLI counts; DSH gives them together | n |
| Login token | `CODEX_ACCESS_TOKEN` | the program has the variable; not tried with a real token | n |
| Approval and time limit | the time of an approval counts | what Claude does here; DSH pauses it | n |
| Codex installed but too old for a method | the state is "did not answer", and a message fails with the reason of Codex | no minimum version is kept in the code, as for Claude | n |
| One existing assertion changes | `C1` of `cli-provider.base.test.ts` lists 1 program and will list 2 | the list itself changes; every other test of Claude stays as it is | n |

**Open questions:** 5, none blocks - in the section below.

## Open questions

Each has a default that is built.

- **open** - Command rules of the computer (`rules/*.rules`, written by Codex when someone answers "always allow") run without asking, and the interface has no switch for them. Default: in `read-only` and "Use agent permissions" the message is refused with the way out (AC 40); in "Accept edits" and "Auto-approve" they hold, as the rules of Claude Code do today only when **not** isolated. Built this way, "Isolated" is weaker for Codex with the login of the computer, and the help text says so.
- **open** - The global `AGENTS.md` of the computer is read also when isolated or with the project instructions off, with the login of the computer. Default: accept and say it in the help; a profile of the harness is clean.
- **open** - In "Auto-approve", when the mode gets narrower, an action already running inside the sandbox may finish. Default: accept; it can write only in the workspace and the temporary folder.
- **decided** (2026-12-29, owner) - In "Auto-approve" the network and `.git` run without asking, as Claude Code does; `.git/hooks` (and the hooks folder `core.hooksPath` names) stays read only in both modes and `.git/config` and `.git/config.worktree` stay read only in "Auto-approve" (a hook written there runs later outside the sandbox), and a commit in a worktree keeps asking because the worktree git folder is outside the workspace. "Accept edits" keeps the sandbox and asks to leave the workspace, for the network and to write in `.git`; both modes stay in the sandbox and a command that must leave it always asks.
- **open** - An expired login is not told apart from a good one. Default: signed in, until Codex refuses it.

## For the owner to try

Each needs a real login and spends a message, or was not proved with the real program. None is reported as proved.

1. In each mode, an accepted command and an accepted patch really run, in and out of the workspace, and a declined one does not.
2. In "Use agent permissions" and "Accept edits", a patch inside the workspace reaches the harness before it is written.
3. In "Accept edits", a command that needs the network or writes `.git` asks; in "Auto-approve" neither does, while `.git/hooks` and leaving the workspace still ask.
4. Whether an accepted command that fails in the sandbox is run again outside it with no second question. The text of the question already says "without isolation".
5. Both kinds of question, with a real model, and the answer used in the same turn.
6. A subagent and a plan show their lines.
7. An image is read; a level such as `ultra` is accepted by the account.
8. The quota of a real plan, and of a second account in a profile.
9. A login token in a profile.
10. An approval of a tool of an MCP server arrives as the driver expects.

## Differences from the source

None - no source of this request draws a screen

## Sources

- The owner's request of 2026-12-29 - what Codex must do, and the limits
- `workdocs/ai/specs/.history/claude-cli-provider/plan.md` - the pattern, and `plugins/providers/README.md` for what came after it
- DSH, read only - its Codex driver, homes and model list
- `codex` 0.180.0 - `generate-ts`, `generate-json-schema`, `debug models`, and starts of `app-server` with an empty home
