# Claude through its installed CLI checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/providers run typecheck`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`
Run cli: `cd plugins/providers && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/cli --verbose`
Run core: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/ai/routing-no-fallback.test.ts --verbose`
Run server: `npm run build && npm --prefix plugins/providers run build && npm --prefix plugins/usage run build && NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/cli-provider --verbose`
Run ui: `npm run test:frontend -- '../../../plugins/providers/src/cli/ui/**/*.spec.ts'`
Plan: `.specs/features/claude-cli-provider/plan.md`

`.specs` is `workdocs/ai/specs` here (see `guide.md`). None of the named test files exists yet: each `it` starts with its check
id. `cli` uses a fake `query` of the Agent SDK; `server` uses a fake `claude`, a script put on `PATH`. Neither starts the real
program nor spends quota. What only the real one shows is in the `walk` proofs, made with the owner present.

72 checks in 7 slices · 6 one-way doors · 1 open, of which 0 block

## Checks

### S1 - The CLI is found and configured

**C1** - With the fake on `PATH`, `GET /cli` gives installed, version, signed in, account and plan; without it, installed `false` and no process started (AC 1)
Proof: run server | ✓ C1 finds the program and its login

**C2** - `PUT /cli/claude` with a folder, a missing path or a file that cannot run answers `400`, and `GET` gives the old command (AC 2)
Proof: run server | ✓ C2 refuses a command that cannot run

**C3** - A new configuration has way `auto`, `isolated` `true` and is off, and every field survives a restart (AC 3)
Proof: run server | ✓ C3 starts off and isolated, and keeps what is saved

**C4** - A secret variable is absent from every answer and from the files of the data folder in clear text, and the program receives it (AC 4)
Proof: run server | ✓ C4 keeps a secret variable in the encrypted store

**C5** - None of `HARNESS__X`, the key variable of a provider, the 12 account, the 8 model variables and `CLAUDECODE` reaches the program; one set by the user does (AC 5)
Proof: run cli | ✓ C5 cleans the environment of the program

**C6** - Turning the CLI off, and the plugin off, ends every process and takes its models out of `GET /ai/providers` (AC 6)
Proof: run server | ✓ C6 off means no process and no model

### S2 - Models and reasoning

**C7** - The first time it is on, the models are fetched and all are offered (AC 7)
Proof: run server | ✓ C7 offers every model the first time

**C8** - With `[b off, a on]` stored and `a, b, c` fetched, the list is `b off, a on, c on` (AC 8)
Proof: run cli | ✓ C8 a new fetch keeps order and switches

**C9** - A model turned off is not in `GET /ai/providers` (AC 9)
Proof: run server | ✓ C9 hides a model that is off

**C10** - A model with `supportedEffortLevels` offers exactly those; one without offers none (AC 10)
Proof: run cli | ✓ C10 offers the levels of each model

**C11** - After a failed fetch the stored list is the same and the answer has the reason (AC 11)
Proof: run cli | ✓ C11 a failed fetch changes nothing

### S3 - Quota

**C12** - The answer has `5h`, `week` and one `week` for each model with its name, with used percentage and reset (AC 12)
Proof: run cli | ✓ C12 reads the windows of the plan

**C13** - The program receives one `get_usage` request with `skip_behaviors: true` and no user message (AC 13)
Proof: run server | ✓ C13 asks the program without a message

**C14** - An answer 4 min 59 s old is reused; at 5 min, or with `refresh=1`, the program is asked again (AC 14)
Proof: run cli | ✓ C14 reuses the quota for five minutes

**C15** - No answer in 30 s gives the last one with `stale: true`; without one, `unavailable`; the process is gone (AC 15)
Proof: run cli | ✓ C15 gives the last quota when the program fails

**C16** - `rate_limits_available: false` gives `unsupported` and no window (AC 16)
Proof: run cli | ✓ C16 a login without a plan has no quota

**C17** - With an expired login that has a renewal token, the state, the models, the profiles and the quota start no process and answer the last known value with `stale: true`; a turn starts one (AC 52)
Proof: run cli | ✓ C17 leaves an expired login to the next conversation

**C18** - The real program gives the quota of the owner, and the number is the one of its `/usage` screen (AC 12)
Proof: walk - with the owner's login, open `GET /cli/claude/usage` and the `/usage` screen of the program, and compare

### S4 - Conversation by message

**C19** - Text and reasoning arrive in parts, and the end has input, output, cache read and cache write apart (AC 17)
Proof: run cli | ✓ C19 streams the answer and its tokens

**C20** - The second message has `resume` with the stored session and only the new text (AC 18)
Proof: run cli | ✓ C20 resumes with only the new message

**C21** - A session that no longer exists, with nothing shown, is asked once more with the fenced earlier conversation; with something shown, it is not (AC 19)
Proof: run cli | ✓ C21 rebuilds a lost session once

**C22** - In `ask`, every write asks, inside the workspace, outside it and through a link; in `workspace-write` and `auto`, every write the program asks about goes to the person; a relative path, `~` and `..` are denied; each preset gives its mode (AC 20, 21) (owner, 2026-12-23)
Proof: run cli | ✓ C22 asks for a write outside the workspace

**C23** - In every mode but `danger-full-access`, every command that reaches the harness asks, and the reason says that it runs without isolation; in `danger-full-access` none asks (AC 21, 53) (owner, 2026-12-23)
Proof: run cli | ✓ C23 asks for every command

**C24** - A policy that fails, an approval that fails and one that expires each deny the tool (AC 22)
Proof: run cli | ✓ C24 denies when nobody can answer

**C25** - In `read-only`, `ask`, `workspace-write` and `auto`, `mcp__x__y`, `Agent` and a tool with an unknown name ask; each name of the list of tools that only read does not (AC 53) (owner, 2026-12-23)
Proof: run cli | ✓ C25 asks for a tool that is not known to only read

**C70** - In `danger-full-access`, a write, a command and an unknown tool pass without asking; a write to the data folder is denied without asking (AC 53, 54) (owner, 2026-12-23)
Proof: run cli | ✓ C70 full access never asks

**C26** - A write to the data folder inside the workspace is denied and no approval is asked (AC 54)
Proof: run cli | ✓ C26 never writes the data of the harness

**C27** - Isolated: `settingSources` is `[]`, `strictMcpConfig` is `true`, only the servers that are on are given, and `CLAUDE.md` is cut at 64 KiB (AC 23)
Proof: run cli | ✓ C27 isolated takes nothing from Claude Code

**C28** - Not isolated: `settingSources` is `["user", "project", "local"]` and `strictMcpConfig` is off; isolated or not, each mode of the chat gives the program its permission mode, also in the built server, and every tool is asked about only in `ask` and `read-only` (AC 21, 24) (owner, 2026-12-23)
Proof: run cli | ✓ C28 not isolated uses the settings of Claude Code

**C71** - Not isolated and with another profile, `settings` has the hooks and permissions of the computer and `mcpServers` its servers, without `apiKeyHelper`, `forceLoginMethod` and the login variables (AC 57)
Proof: run cli | ✓ C71 shares the settings of the computer without its login

**C29** - The request to the program has neither the system message of the harness nor a harness tool (AC 55)
Proof: run cli | ✓ C29 leaves out the prompt and tools of the harness

**C69** - After a turn of another provider, and after a compaction, the next turn has no `resume` and has the fenced conversation (AC 56)
Proof: run cli | ✓ C69 tells the program what it did not see

**C30** - A conversation without a workspace fails with its reason and starts no process (AC 25)
Proof: run cli | ✓ C30 needs a workspace

**C31** - A request without a session has `tools: []`, `settingSources: []` also with `isolated` off, and leaves no `CliSession` (AC 26)
Proof: run cli | ✓ C31 a request without a session has no tools

**C32** - 10 s after a stop, neither the fake nor the child it started exists (AC 27)
Proof: run server | ✓ C32 a stop ends the whole process group

### S5 - Live conversation

**C33** - Two messages in `auto` have one process, and the second answer comes from it (AC 28)
Proof: run server | ✓ C33 answers two messages with one process

**C34** - A live process that dies before output is replaced by `turn`: one answer and one message in the session (AC 29)
Proof: run cli | ✓ C34 falls back to one process for the message

**C35** - One that dies after text, reasoning or a tool shows the error and sends nothing again (AC 30)
Proof: run cli | ✓ C35 never repeats after output

**C36** - With a routing chain of two, an error marked `noFallback` does not call the second provider; an ordinary one does (AC 30)
Proof: run core | ✓ C36 stops the chain at a marked error

**C37** - After 10 idle minutes the process ends, and the next message has `resume` (AC 31)
Proof: run cli | ✓ C37 ends an idle process and resumes

**C38** - Archiving, turning the CLI off, turning the plugin off and closing the server each end the process, also while it is starting (AC 32)
Proof: run server | ✓ C38 ends the process with its owner

**C39** - A new model, level or approval mode is used by the next message (AC 33)
Proof: run cli | ✓ C39 uses the new choice in the next message

**C40** - A sixth conversation ends the one that is idle longest; with five busy ones it is answered by `turn` (Assumption, limit 5)
Proof: run cli | ✓ C40 keeps five processes at most

**C41** - Two messages to the real program share one process, the second starts faster, and a write asks (AC 28)
Proof: walk - with the owner's login, send two messages in one conversation, look at the processes, ask for a file outside the workspace

### S6 - Profiles

**C42** - `terminal` exists from the start, sets no `CLAUDE_CONFIG_DIR` and creates no file, on Linux, macOS and Windows paths (AC 34)
Proof: run cli | ✓ C42 the terminal profile uses the login where it is

**C43** - `POST /cli/claude/profiles` answers `201` with the command, and the folder has mode `0700` (AC 35)
Proof: run server | ✓ C43 creates the folder of a profile

**C44** - `""`, a name of 65 characters and `..` answer `400`; a repeated name answers `409` (Surface)
Proof: run server | ✓ C44 refuses a bad or repeated name

**C45** - After the fake signs in to the folder, `GET /cli/claude/profiles` has its account and plan (AC 36)
Proof: run server | ✓ C45 shows the account of a profile

**C46** - Two profiles with the same account: the second is marked as repeated, and a turn with it fails (AC 37)
Proof: run cli | ✓ C46 refuses a repeated login

**C47** - After the default changes, a new conversation uses the new one and the old one keeps its own (AC 38)
Proof: run cli | ✓ C47 a conversation keeps its profile

**C48** - A turn of a signed-out profile fails with its name and starts no process (AC 39)
Proof: run cli | ✓ C48 never runs on another login

**C49** - Removing a profile removes folder, row and secrets; `terminal`, the default and one with a turn running answer `409`; a second removal answers `404` (AC 40)
Proof: run server | ✓ C49 removes a profile that is free

**C72** - A conversation whose profile was removed is answered by the default one, with the fenced conversation and no `resume` (AC 58)
Proof: run cli | ✓ C72 moves the conversation of a removed profile

**C50** - A login token is in no answer and no file in clear text, and the program gets it as `CLAUDE_CODE_OAUTH_TOKEN` (AC 41)
Proof: run server | ✓ C50 keeps a login token in the encrypted store

### S7 - The settings screen

**C51** - The section has the tabs "Por chave" and "CLIs" in this order, before the ones of other plugins, and the first draws the providers layout unchanged (AC 42)
Proof: run ui | ✓ C51 adds its tab and keeps the first

**C52** - The list shows name, mark and state, choosing one draws it in the right column, and that column has header, form, profiles with quota and models in this order (AC 43, 44)
Proof: run ui | ✓ C52 draws the list and the selected program

**C53** - Every field shows its help from `texts.md`, in Portuguese and in English, and the help of `isolated` says that what is allowed runs without asking (AC 45, 48)
Proof: run ui | ✓ C53 every field says what it is for

**C54** - A change sends one `PUT` with that field; a refusal shows the reason and a retry that sends it again (AC 46)
Proof: run ui | ✓ C54 saves on change and offers a retry

**C55** - Not installed and signed out each show their text, their command and a button that copies it (AC 47)
Proof: run ui | ✓ C55 says what is missing and how to fix it

**C56** - The models can be fetched and turned on and off (reordering removed from both by the settings pages, 12cf0e64, 2026-12-23), and show their levels (AC 50)
Proof: run ui | ✓ C56 the models behave as the ones by key

**C57** - The imports of `cli/ui` are the parts AC 49 names, and the only new component is the rows of the quota (AC 49)
Proof: run ui | ✓ C57 reuses the parts that exist

**C58** - Every control is reached and used with only the keyboard, and all text is readable in light and dark, at 1440 and 390 px, with one column under 640 px (AC 43, 51)
Proof: walk - open Settings, Provedores, CLIs; go through every control with Tab, Space and Enter; repeat in dark and at 390 px

**C59** - `GET /usage/accounts` has the CLI that is on, with `kind: "cli"` and its windows, and no request to a provider is seen (Changes underneath, cost)
Proof: run server | ✓ C59 lists the program with the accounts

### Routes and contract

**C60** - With a token configured, each of the nine routes without it answers `401` (Surface)
Proof: run server | ✓ C60 refuses a caller without the token

**C61** - An unknown CLI answers `404` on the eight routes with an id, and an unknown profile answers `404` on `PUT` (Surface)
Proof: run server | ✓ C61 answers 404 for what does not exist

**C62** - With no program installed, and with one signed out, the fetch of models and the quota answer `409` (Surface)
Proof: run server | ✓ C62 answers 409 when the program cannot be asked

**C63** - `PUT /cli/claude/profiles/:profile` changes the name and the default with `200`, and a bad name answers `400` (Surface)
Proof: run server | ✓ C63 renames a profile and makes it the default

**C64** - `CliService` runs a turn, the models and the quota of a fake driver that is not Claude, and no file outside `cli/backend/claude/` has the word `claude` except the list of drivers (door 2)
Proof: run cli | ✓ C64 another program needs only its driver

**C65** - `pathToClaudeCodeExecutable` is the resolved command in every query; without the SDK installed, the turn fails with a text that names the package and `GET /providers` answers `200` (door 5)
Proof: run cli | ✓ C65 always runs the installed program

**C66** - Two messages at once in one conversation start one process, and two quota checks of one profile start one (AC 14, 28)
Proof: run cli | ✓ C66 two calls at once start one process

**C67** - Start, end, fallback and failure of a process are logged with CLI, conversation and reason, and with no prompt, variable value or token (AC 4)
Proof: run cli | ✓ C67 logs the life of a process without its content

**C68** - In `read-only`, a write inside the workspace asks (AC 20)
Proof: run cli | ✓ C68 asks for every write in read-only

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /cli` statuses (2) | `200` C1 · `401` C60 | - |
| `GET /cli/:id` statuses (3) | `200` C3 · `401` C60 · `404` C61 | - |
| `PUT /cli/:id` statuses (4) | `200` C3 · `400` C2 · `401` C60 · `404` C61 | - |
| `POST /cli/:id/models` statuses (4) | `200` C7 · `401` C60 · `404` C61 · `409` C62 | - |
| `GET /cli/:id/usage` statuses (4) | `200` C13 · `401` C60 · `404` C61 · `409` C62 | - |
| `GET /cli/:id/profiles` statuses (3) | `200` C45 · `401` C60 · `404` C61 | - |
| `POST /cli/:id/profiles` statuses (5) | `201` C43 · `400` C44 · `401` C60 · `404` C61 · `409` C44 | - |
| `PUT /cli/:id/profiles/:profile` statuses (4) | `200` C63 · `400` C63 · `401` C60 · `404` C61 | - |
| `DELETE /cli/:id/profiles/:profile` statuses (4) | `200` C49 · `401` C60 · `404` C49 · `409` C49 | - |
| one-way doors (6) | door 1 C7 · door 2 C64 · door 3 C43 · door 4 C3 · door 5 C65 · door 6 C6 | - |
| stored shape (3) | `CliProvider` C3 · `CliProfile` C45 · `CliSession` C20 | - |
| sandbox mode x tool (9) | read-only: write C68 · command C23 · unknown C25; workspace-write: write C22 · command C23 · unknown C25; full: write C70 · command C70 · unknown C70 | - |
| what ends a process, AC 31 and 32 (5) | idle C37 · archive C38 · CLI off C38 · plugin off C38 · server stop C38 | - |
| failure of a live process (4) | before output C34 · after text C35 · after reasoning C35 · after a tool C35 | - |
| startup config (2 assemblies) | built server C6 · test context C5 | - |

## Swept

- validation: C2, C44
- failure modes: C11, C15, C34, C35
- idempotency: C21, C34
- authorization: C60, C22, C23, C25, C26
- concurrency: C38, C40, C66
- data lifecycle: C3, C49
- dependency failure: C15, C24, C30
- state transitions: C6, C37, C39, C47
- observability: C67

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** nothing built yet
- **Abandoned:** none
- **Walked:** nothing yet; C18, C41 and C58 need the running application
