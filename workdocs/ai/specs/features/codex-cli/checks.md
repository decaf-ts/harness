# Codex through its installed CLI: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/providers run typecheck`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint plugins/providers/src plugins/usage/src plugins/chat/src`
Run claude: `npx vitest run plugins/providers/tests/unit/cli/claude-interaction.test.ts plugins/providers/tests/unit/cli/environment.test.ts plugins/providers/tests/unit/cli/gate.test.ts plugins/providers/tests/unit/cli/live.test.ts plugins/providers/tests/unit/cli/models.test.ts plugins/providers/tests/unit/cli/processes.test.ts plugins/providers/tests/unit/cli/profiles.test.ts plugins/providers/tests/unit/cli/quota.test.ts plugins/providers/tests/unit/cli/service.test.ts plugins/providers/tests/unit/cli/turn.test.ts --reporter=verbose`
Run contract: `npx vitest run plugins/providers/tests/unit/cli/gate-contract.test.ts plugins/providers/tests/unit/cli/cli-texts.test.ts --reporter=verbose`
Run program: `npx vitest run plugins/providers/tests/unit/cli/codex-program.test.ts --reporter=verbose`
Run turn: `npx vitest run plugins/providers/tests/unit/cli/codex-turn.test.ts --reporter=verbose`
Run permission: `npx vitest run plugins/providers/tests/unit/cli/codex-permission.test.ts --reporter=verbose`
Run server: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/cli-provider.codex.test.ts --reporter=verbose`
Run base: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/cli-provider --exclude '**/cli-provider.codex.test.ts' --reporter=verbose`
Run ui: `npm run test:frontend -- '../../../plugins/providers/src/**/*.spec.ts' '../../../plugins/usage/src/ui/components/account/*.spec.ts'`
Run structure: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/codex-cli/plan.md`

`U/` below is `plugins/providers/tests/unit/cli/`. A test that does not exist yet is written by its slice, in the file and with the title given here; the title starts with the number of its check, as `[C8] tells the program and its login`.
The unit tests and the built server use a fake `codex` that speaks the `app-server` protocol (`tests/integration/server/fixtures/fake-codex.{ts,cjs}`, made in slice 2 as the fake of Claude): no login of the computer, no network, no message paid. Every test sets `CODEX_HOME` and `HOME` to a temporary folder.
`Run server` and `Run base` start the server from the builds on disk: `npm --prefix plugins/providers run build` first (and `plugins/usage` in slice 5), and `npm run build` when `lib` is older than `src/backend`.
What only the real program with a login can show is in the plan, `## For the owner to try`; no check claims it.

56 checks in 5 slices · 4 one-way doors · 5 open, of which 0 block

| Slice | Closes |
| --- | --- |
| `codex-1` | C1 to C7 |
| `codex-2` | C8 to C16 |
| `codex-3` | C17 to C32 |
| `codex-4` | C33 to C48 |
| `codex-5` | C49 to C56 |

A slice is done when its checks pass and so do the ones of the slices before it, `Run claude`, `Run base` and `Run structure`.

## Checks

### S1 - The driver contract and the gate serve any CLI

**C1** - A write of `["<ws>/a", "<data>/b"]` is refused whole, with 0 approvals and the second path in the message, in `ask`, `edits`, `auto` and `full`; so are a relative path, one with `..`, and a link into the data (AC 1)
Proof: run contract | ✓ gate-contract.test.ts [C1] refuses the whole write

**C2** - A write of two files outside the workspace, one through a link, sends 1 approval whose reason has both real paths; a link changed after the answer refuses it (AC 2)
Proof: run contract | ✓ gate-contract.test.ts [C2] asks once for every place

**C3** - A `byMode` write inside the workspace gives 0 approvals in `edits`, `auto` and `full`, and 1 in `ask` and `read-only`; through a link that leads out it gives 1 in `edits` (AC 3)
Proof: run contract | ✓ gate-contract.test.ts [C3] applies the mode

**C4** - A `byMode` command gives 1 approval in `edits` and 0 in `full` (AC 4)
Proof: run contract | ✓ gate-contract.test.ts [C4] still asks for a command

**C5** - The ten unit test files of the CLIs are the ones of `a119aa2dd`, byte for byte, and pass (AC 5)
Proof: `git diff --exit-code a119aa2dd -- plugins/providers/tests/unit/cli/claude-interaction.test.ts plugins/providers/tests/unit/cli/environment.test.ts plugins/providers/tests/unit/cli/gate.test.ts plugins/providers/tests/unit/cli/live.test.ts plugins/providers/tests/unit/cli/models.test.ts plugins/providers/tests/unit/cli/processes.test.ts plugins/providers/tests/unit/cli/profiles.test.ts plugins/providers/tests/unit/cli/quota.test.ts plugins/providers/tests/unit/cli/service.test.ts plugins/providers/tests/unit/cli/turn.test.ts`
Proof: run claude | ✓ service.test.ts C64 another program needs only its driver
Proof: run claude | ✓ gate.test.ts C70 full access never asks
Proof: run claude | ✓ claude-interaction.test.ts [C5] pauses the time limit
Proof: run claude | ✓ turn.test.ts C27 isolated takes nothing

**C6** - A driver of a test receives `protectedFolders` with the persistence root and each protected folder, links resolved, in `edits`, and only the persistence root in `full` (AC 6)
Proof: run contract | ✓ gate-contract.test.ts [C6] gives the driver the protected folders

**C7** - `drivers.ts` and the first-run window take the names from `src/shared/clis.ts`; a search of `/claude|codex/i` under `plugins/providers/src/cli`, folders of the drivers aside, finds only `drivers.ts` (AC 7)
Proof: run contract | ✓ gate-contract.test.ts [C7] names a CLI in one list
Proof: run ui | ✓ onboarding.service.spec.ts [C7] offers the programs of the shared list

### S2 - Codex: program, login, profiles, models and quota

**C8** - `codex-cli 0.180.0` and a ChatGPT login give version `0.180.0`, account, organization and plan; `account: null` gives `signedIn: false` with `codex login`; an API key gives signed in with no account; no program gives `installed: false` and 0 processes (AC 8)
Proof: run program | ✓ codex-program.test.ts [C8] tells the program and its login

**C9** - A program silent for 30 seconds, and one that refuses `initialize`, give `stale` and `unanswered`, and keep the last known login (AC 9)
Proof: run program | ✓ codex-program.test.ts [C9] did not answer

**C10** - Two pages of `model/list` with 1 hidden model give the others, the default first, the levels of each, and `vision` only where `image` is announced (AC 10)
Proof: run program | ✓ codex-program.test.ts [C10] reads every page of the models

**C11** - Windows of 300, 10080, 43200 and 720 minutes give `5h`, `week`, `30d` and `12h`; 30% used gives 70 left; the reset is an ISO date; a limit of a model carries `model`; a repeated window shows once (AC 11)
Proof: run program | ✓ codex-program.test.ts [C11] names the windows of the quota

**C12** - An API key gives `unsupported`, a refused login `unauthorized`, another failure `unavailable` (AC 12)
Proof: run program | ✓ codex-program.test.ts [C12] tells why there is no quota

**C13** - None of the 8 names of AC 13 set in the server reaches the program; `OPENAI_BASE_URL` set by the user does (AC 13)
Proof: run program | ✓ codex-program.test.ts [C13] cleans the environment

**C14** - A profile runs with `CODEX_HOME` as its folder and its token in `CODEX_ACCESS_TOKEN`; the sign-in command quotes a folder with a space and a `'` in POSIX and in PowerShell; the login of the computer keeps its own `CODEX_HOME` (AC 14)
Proof: run program | ✓ codex-program.test.ts [C14] runs each profile in its home

**C15** - A mark inside the `auth.json` of a home appears in no row, answer or log line after state, models, quota and a message, and no file under `backend/codex` has the text `auth.json` (AC 15)
Proof: run program | ✓ codex-program.test.ts [C15] never reads the login file

**C16** - After state, models and quota, also when one fails, 0 processes of the driver are alive (AC 16)
Proof: run program | ✓ codex-program.test.ts [C16] leaves no process

### S3 - Codex: conversation, resume, images, stop and isolation

**C17** - A message gives the session id, `hm` as reasoning, `Hel` and `lo` as text, then 1 usage, in this order (AC 17)
Proof: run turn | ✓ codex-turn.test.ts [C17] streams the answer

**C18** - Totals of 100/40/10 before and 250/90/30 after give input 100, cache read 50, output 20; a first message with no total before counts from the first one (AC 18)
Proof: run turn | ✓ codex-turn.test.ts [C18] counts only this answer

**C19** - The second message sends `thread/resume` with the stored id and only the new text; `no rollout found` starts 1 new thread with the history, and a second loss is an error (AC 19)
Proof: run turn | ✓ codex-turn.test.ts [C19] resumes and rebuilds once

**C20** - Live answers 2 messages with 1 process and 2 `turn/start`; a process that dies before any output is followed by 1 of its own; after `Hel` it is not (AC 20)
Proof: run turn | ✓ codex-turn.test.ts [C20] keeps one process

**C21** - With no `permission`, and with no `gate`, the thread starts and resumes `read-only`, `never`, `approvalsReviewer` `user` (AC 21)
Proof: run turn | ✓ codex-turn.test.ts [C21] runs read only without a policy

**C22** - A request with no conversation starts an `ephemeral` thread with `environments` `[]`, `read-only`, `never`, its instructions as `developerInstructions` and no MCP server, and gives no session (AC 22)
Proof: run turn | ✓ codex-turn.test.ts [C22] has no tools without a conversation

**C23** - `PERSONA` arrives in `developerInstructions`; `projectInstructions: false` sends `project_doc_max_bytes` 0, and `true` does not send it (AC 23)
Proof: run turn | ✓ codex-turn.test.ts [C23] gives the text of the agent

**C24** - Text and 2 images arrive as 3 inputs in order, each image as `data:image/png;base64,...`; the history has none (AC 24)
Proof: run turn | ✓ codex-turn.test.ts [C24] sends the images

**C25** - A stop sends 1 `turn/interrupt`; a program that ignores it for 5 seconds is ended with its child; the message is sent 1 time (AC 25)
Proof: run turn | ✓ codex-turn.test.ts [C25] stops the answer

**C26** - At the time limit the error has `stopped`; 1 hour with a question open does not reach a limit of 1 minute, and 2 minutes with an approval open do (AC 26)
Proof: run turn | ✓ codex-turn.test.ts [C26] counts the time limit

**C27** - A failed turn gives the reason of Codex, with a token of 8 characters masked; an `error` with `willRetry: true` gives nothing and the answer goes on (AC 27)
Proof: run turn | ✓ codex-turn.test.ts [C27] tells why it failed

**C28** - Isolated on a home with the MCP servers `one` and `two`, the thread has both off, `ours` on, provider `openai`, `notify` empty, and `hooks`, `plugins` and `apps` off; not isolated, it has none of these (AC 28)
Proof: run turn | ✓ codex-turn.test.ts [C28] isolates the program

**C29** - Not isolated, a profile gets links only to what exists among the 6 names and never to the login; isolated again, 0 links stay, the targets keep their content, and removing the profile keeps them too (AC 29)
Proof: run turn | ✓ codex-turn.test.ts [C29] shares the configuration by links

**C30** - The thread carries `untrusted` for a workspace the configuration does not name, and nothing for one it trusts; `config.toml` keeps its bytes (AC 30)
Proof: run turn | ✓ codex-turn.test.ts [C30] trusts no folder

**C31** - An unknown request of the program is answered `-32601` and the answer goes on to its end (AC 31)
Proof: run turn | ✓ codex-turn.test.ts [C31] answers what it does not know

**C32** - The log of 1 message has a start and an end, and none of its text, arguments or variables (AC 32)
Proof: run turn | ✓ codex-turn.test.ts [C32] logs no content

### S4 - Codex: approvals, questions and activity, offered by the server

**C33** - Each of the 5 modes sends the sandbox and `approvalPolicy` of the table of AC 33, on start and on resume, always with `approvalsReviewer` `user` (AC 33)
Proof: run permission | ✓ codex-permission.test.ts [C33] sends the policy of each mode

**C34** - The profile extends `:workspace` and has `read` for each of 2 protected folders, one of them inside the workspace (AC 34)
Proof: run permission | ✓ codex-permission.test.ts [C34] keeps the protected folders

**C35** - An approved command answers `accept`, a refused one `decline`, a stopped one `cancel`, and never `acceptForSession` or an amendment, also when they are the only others offered; a network request is asked as a tool with its host (AC 35)
Proof: run permission | ✓ codex-permission.test.ts [C35] decides a command

**C36** - A patch that adds one file and moves another gives the gate 3 paths and `byMode`; in `edits` inside the workspace 0 questions and `accept`; in `ask` 1 question; in `full` on the data of the harness `decline`; an unknown item `decline` with 0 questions (AC 36)
Proof: run permission | ✓ codex-permission.test.ts [C36] decides a patch

**C37** - A request of more permissions gets an empty grant for the turn; an approval of an MCP tool goes to the gate and its answer back; another form gets `cancel`; the two old kinds of approval get `denied` (AC 37)
Proof: run permission | ✓ codex-permission.test.ts [C37] grants nothing more

**C38** - In `ask` a server of the computer and one of the settings have `prompt`; in `edits` only the one of the settings (AC 38)
Proof: run permission | ✓ codex-permission.test.ts [C38] asks for the tools of a server

**C39** - `full` narrowed to `ask` makes the next approval ask; `auto` narrowed to `ask` interrupts at the next action and goes on in the same thread with `read-only`, 1 time (AC 39)
Proof: run permission | ✓ codex-permission.test.ts [C39] follows a narrower mode

**C40** - With `rules/default.rules` in the home, `ask` and `read-only` refuse with 0 threads started and both ways out in the text; `edits` goes on; with no file `ask` goes on (AC 40)
Proof: run permission | ✓ codex-permission.test.ts [C40] refuses when rules would skip the question

**C41** - A question that waits shows 1 card in each of the 5 modes, and labels and own text go back under the id of each question (AC 41)
Proof: run permission | ✓ codex-permission.test.ts [C41] asks and waits

**C42** - A question that does not wait shows 1 card and its answer goes by `turn/steer` to the running turn; with the turn over, by 1 new `turn/start` before the answer ends (AC 42)
Proof: run permission | ✓ codex-permission.test.ts [C42] asks without waiting

**C43** - With nobody to answer, both kinds send the advice to use its best judgement and 0 cards stay open (AC 43)
Proof: run permission | ✓ codex-permission.test.ts [C43] nobody can answer

**C44** - Each of the 6 kinds of action gives its line of AC 44; 25 actions give 20 lines; a path of 300 characters is cut at 160 for the line (AC 44)
Proof: run permission | ✓ codex-permission.test.ts [C44] shows the activity

**C45** - Text and tokens of another thread are left out; its approval is asked 1 time (AC 45)
Proof: run permission | ✓ codex-permission.test.ts [C45] keeps a subagent apart

**C46** - The built server lists `claude` and `codex`, both off and isolated; Codex on gives the provider `codex-cli` with `ownTools` and its models; a message is answered through the fake program and the second one resumes (AC 46)
Proof: run server | ✓ cli-provider.codex.test.ts [C46] offers Codex
Proof: run base | ✓ cli-provider.base.test.ts C1 finds the program and its login

**C47** - The process of a conversation ends by each of 4 ends: archive, CLI off, plugin off, server stopped (AC 47)
Proof: run server | ✓ cli-provider.codex.test.ts [C47] ends the process with its owner

**C48** - The keys `OPENAI_API_KEY` and `HARNESS__LLM__API_KEY` of the server are not in the environment the fake program saw; a secret variable of the CLI is, and is in no answer of `/cli` (AC 13)
Proof: run server | ✓ cli-provider.codex.test.ts [C48] keeps the keys of the server

### S5 - Codex on the screens, texts and documentation

**C49** - The page draws the rows `claude` and `codex`, each with its mark and state; opening Codex shows the same fields as Claude; a change of its time limit sends 1 `PUT` to `codex` and 0 to `claude` (AC 48)
Proof: run ui | ✓ CliLayoutModel.codex.spec.ts [C49] draws and saves the row of Codex

**C50** - Not installed shows `npm install -g @openai/codex`; signed out shows `codex login`, and the button copies it (AC 49)
Proof: run ui | ✓ CliLayoutModel.codex.spec.ts [C50] says how to install and sign in

**C51** - With the row of Codex open, no text of it matches `/claude/i`, in both languages; the help of Isolated names `AGENTS.md` and the command rules; the row of Claude keeps `claude setup-token` (AC 50)
Proof: run ui | ✓ CliLayoutModel.codex.spec.ts [C51] names its own program

**C52** - The 4 kinds `5h`, `week`, `week` with a model and `30d` show "5 hours", "Week", "Week, <model>" and `30d`, on the row and on the usage page (AC 51)
Proof: run ui | ✓ quota.component.spec.ts [C52] names each window
Proof: run ui | ✓ account.component.spec.ts [C52] names each window

**C53** - The first-run window shows 2 programs; choosing Codex and Next turns `codex` on and stores `codex-cli` with one of its models as default; with both ready and nothing chosen, `claude` is picked (AC 52)
Proof: run ui | ✓ onboarding.service.spec.ts [C53] finishes with Codex

**C54** - `GET /usage/accounts` has `codex-cli`, `kind` `cli`, with its windows while Codex is on, and not while it is off (AC 53)
Proof: run server | ✓ cli-provider.codex.test.ts [C54] lists the account

**C55** - `en.json` and `pt.json` of the plugin have the same keys, and none of the values is empty (AC 54)
Proof: run contract | ✓ cli-texts.test.ts [C55] has the same texts

**C56** - The 4 files of AC 55 name `codex-cli`, and the structure tests of the plugins pass (AC 55)
Proof: `for f in plugins/providers/README.md AGENTS.md PARITY.md workdocs/ai/skills/harness-plugin/SKILL.md; do grep -q codex-cli "$f" || exit 1; done`
Proof: run structure | ✓ plugin-structure.test.ts has a proof for every rule

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| one-way doors (4) | id and provider C46 · contract C1, C2, C3, C6 · home of a profile C14, C29 · `app-server` over stdio C16, C17 | - |
| modes told to Codex (5) | `read-only` C33 · `ask` C33 · `edits` C33 · `auto` C33 · `full` C33 | - |
| requests of the program (9) | command C35 · patch C36 · permissions C37 · MCP approval C37 · MCP form C37 · old command approval C37 · old patch approval C37 · question that waits C41 · unknown C31 | - |
| answers to an approval (3) | `accept` C35 · `decline` C35 · `cancel` C35 | - |
| ends of a turn (4) | completed C17 · interrupted C25 · failed C27 · time limit C26 | - |
| lines of activity (6) | shell C44 · edit C44 · server tool C44 · web search C44 · task C44 · plan C44 | - |
| state of the program (5) | not installed C8 · signed in by plan C8 · by API key C8 · signed out C8 · did not answer C9 | - |
| quota (4) | `ok` C11 · `unsupported` C12 · `unauthorized` C12 · `unavailable` C12 | - |
| windows of the quota (4) | `5h` C11, C52 · `week` C11, C52 · `week` of a model C11, C52 · other length C11, C52 | - |
| variables taken out (8) | `OPENAI_API_KEY` C13 · `CODEX_API_KEY` C13 · `CODEX_ACCESS_TOKEN` C13 · `OPENAI_BASE_URL` C13 · `OPENAI_ORGANIZATION` C13 · `OPENAI_FEDERATION_RULE_ID` C13 · `OPENAI_IDENTITY_TOKEN_FILE` C13 · `CODEX_THREAD_ID` C13 | - |
| links of a profile (6) | `config.toml` C29 · `AGENTS.md` C29 · `skills` C29 · `plugins` C29 · `prompts` C29 · `rules` C29 | - |
| ends of a process (4) | archive C47 · CLI off C47 · plugin off C47 · server stopped C47 | - |
| screens (3) | Settings C49, C50, C51 · first-run window C7, C53 · usage page C52, C54 | - |
| stored shape (3) | `CliProvider` C46, C49 · `CliProfile` C14, C29 · `CliSession` C19, C46 | - |
| languages (2) | English C51, C55 · Portuguese C51, C55 | - |

## Swept

- validation: C1, C24, C36
- failure modes: C9, C12, C19, C20, C27
- idempotency: C20, C25
- authorization: C1, C3, C21, C33, C35, C36, C37, C40; existing - the guards of `/cli` do not change (`cli-provider.base.test.ts`, "refuses a caller without the token")
- concurrency: C39, C42, C47; existing - one message at a time for each conversation, in `CliConversations` (`live.test.ts`, "two calls at once start one process")
- data lifecycle: C19, C29, C30, C47
- dependency failure: C8, C9, C31
- state transitions: C20, C25, C39
- observability: C32

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** while planning, a run of the real program against a local model that would answer its approvals by itself was refused by the permission check of the session and not repeated; what it would have shown is in the plan, `## For the owner to try`, 1 to 4
- **Walked:** none
