# Agents plugin checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend/core src/backend/server plugins/studio-agents plugins/agents plugins/chat/src plugins/memory/src --no-error-on-unmatched-pattern`
Run record: `npx vitest run tests/integration/core/studio/agent-runtime.test.ts --reporter=verbose`
Run reserves: `npx vitest run tests/integration/core/studio/agent-reserves.test.ts --reporter=verbose`
Run callers: `npx vitest run tests/integration/core/studio/agent-callers.test.ts --reporter=verbose`
Run folder: `npx vitest run tests/integration/core/studio/run-folder.test.ts --reporter=verbose`
Run instructions: `npx vitest run tests/integration/context/conversation-instructions.test.ts --reporter=verbose`
Run plugin: `npx vitest run tests/integration/server/agents-plugin.test.ts --reporter=verbose`
Run call: `npx vitest run tests/integration/server/agent-call.test.ts --reporter=verbose`
Run teams: `npx vitest run tests/integration/core/studio/hierarchy.test.ts --reporter=verbose`
Run structure: `npx vitest run tests/unit/structure --reporter=verbose`
Run ui: `npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts'`
Run chat: `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/agents-plugin/plan.md`

A test that does not exist yet is written by its slice, in the file and with the title given here. One test may hold several examples. The Angular runner prints one line for each test, with a mark, the project, the file and the title.
`Run plugin` and `Run call` boot the server from the builds on disk: build first each plugin the slice changed (`npm --prefix plugins/<folder> run build`), and `npm run build` when `lib` is older than `src/backend`.
The existing tests of the area stay green in every slice: `npx vitest run tests/integration/core/studio tests/integration/core/workflow tests/unit/core/subagent tests/unit/core/ai tests/unit/core/tools`. One test run of this repository at a time.

69 checks in 12 slices · 7 one-way doors · 0 open, of which 0 block

## Checks

### 1a - the record says what it does

**C1** - `runtimeOf` of an agent with a version answers the version, also with the draft edited; publish, then the new one; with none, the draft; a revision asked by number answers that one (AC 15)
Proof: run record | ✓ agent-runtime.test.ts the published version is what runs

**C2** - `runtimeOf` with neither provider nor model gives the default of the application of that moment: changed between two calls, the second has the new one; one of the pair alone answers `400` and stores nothing (AC 2)
Proof: run record | ✓ agent-runtime.test.ts an empty model follows the default

**C3** - The system text of a full agent is exactly persona, reply style, place, notes, handoff, joined in this order; an empty part leaves no heading; with no reply style the paragraph is absent (AC 5, 6)
Proof: run record | ✓ agent-runtime.test.ts one system text in one order

**C4** - The test sends the draft to provider B of the agent while the application is on A: B receives 1 call, A none, and the cost row says B and its model (AC 1, 41)
Proof: run record | ✓ agent-runtime.test.ts the test goes to the provider of the agent

**C5** - A mode wider than the default, in `POST`, `PATCH` and restore, with a credential configured and none sent, answers `401`, and the row read again is as before; with the check passed it is stored (AC 13)
Proof: run record | ✓ agent-runtime.test.ts a wider mode asks for the check

**C6** - A remote device that sends the mode above its ceiling gets `403` in `POST`, `PATCH` and restore, with nothing stored; its ceiling is stored (AC 50)
Proof: run record | ✓ agent-runtime.test.ts a device never stores a mode over its ceiling

**C7** - Publish with nothing that runs changed answers `409` and makes no version: right after a publish, after an edit of the department, and for a version stored before this change; an empty persona answers `422` (AC 16)
Proof: run record | ✓ agent-runtime.test.ts publish without a change is refused

**C8** - A row stored before this change reads `toolsMode: "only"`, takes the provider of the agent for its two reserves and `settings.maxTokens` for the limit; empty list is no tool, `["fs_read"]` is only it; the row on disk is not rewritten by the read (AC 17)
Proof: run record | ✓ agent-runtime.test.ts an older row is read with its meaning

**C9** - Each field of the table, past its limit by one, with another type, or unknown (`avatar` among them), answers `400` with its name and stores nothing; an older description of 5,000 with an edit of the name answers `200` (AC 18, 49)
Proof: run record | ✓ agent-runtime.test.ts every field has its limit

**C10** - Two `PATCH` of different fields in `Promise.all`, 20 times: both are there each time (AC 19)
Proof: run record | ✓ agent-runtime.test.ts two edits at once are both kept

**C11** - Delete of an agent in two teams answers `409` with the two names; out of them, the agent and its versions are gone (AC 20)
Proof: run record | ✓ agent-runtime.test.ts an agent of a team is not deleted

**C12** - Each route of `/agents` of this slice answers `401` without the token when one is configured, and `200` or `201` to this computer when none is (Surface)
Proof: run record | ✓ agent-runtime.test.ts the routes ask who calls

**C13** - An agent with an empty model, used by the team run and by the workflow block of today, reaches the model with the default of the application, and `GET /agents/:id` still shows it empty (AC 2)
Proof: run record | ✓ agent-runtime.test.ts an empty model still runs everywhere

### 1b - reserves and limits of a turn

**C14** - The first model fails: the first reserve is called once, then the second once; one equal to a model already tried is skipped; each exchange is in the log of the conversation (AC 3)
Proof: run reserves | ✓ agent-reserves.test.ts the reserves are tried in order

**C15** - An abort during the first call tries no reserve; a failure marked as not to be tried again tries none (AC 3)
Proof: run reserves | ✓ agent-reserves.test.ts a stop tries no reserve

**C16** - Conversation X on A in the middle of a turn, an agent goes from C to its reserve B: X ends on A, `GET /ai/providers` says A is active, and the selector was never restarted (AC 4)
Proof: run reserves | ✓ agent-reserves.test.ts a reserve leaves the others alone

**C17** - The effort of the turn is in each request, and absent when none; the limit sent is the smallest of agent, server and run: 3,000 with ceiling 4,096 gives 3,000; 9,000 gives 4,096; 500 of the run gives 500; none gives the one of the settings (AC 7, 8)
Proof: run reserves | ✓ agent-reserves.test.ts effort and output limit reach each request

### B11 - the folder of a run

**C18** - A run with a workspace other than the folder of the server writes its file in that workspace, from the root and from a child; a workspace that does not exist answers `404` and creates no conversation (AC 61)
Proof: run folder | ✓ run-folder.test.ts a team run works in its workspace

**C19** - A conversation opened by `subagent_spawn` has the workspace of the one that called, and its tool writes there; a fork and a rewind keep what they had (AC 61)
Proof: run folder | ✓ run-folder.test.ts a delegated conversation keeps the workspace

### B05 - the instructions of each folder

**C20** - Server started in A, conversation in B: the system text has the rules of B and none of A; with no workspace, those of A; both at the same time do not mix (AC 62)
Proof: run instructions | ✓ conversation-instructions.test.ts each conversation has the instructions of its folder

**C21** - The file changed between two turns gives the new text in the second; a folder with none gives no section; the order of the other sections is as before (AC 62)
Proof: run instructions | ✓ conversation-instructions.test.ts a changed file reaches the next turn

**C22** - `GET /sessions/:id/instructions` lists the files whose text entered that conversation (AC 62)
Proof: run instructions | ✓ conversation-instructions.test.ts the box lists the files that entered

### 1c - the callers

**C23** - A on the application, the orchestrator on A and its child on B: each receives its own call, and its cost row; an `agent` block of a workflow on B sends to B, with the whole system text (AC 1, 5)
Proof: run callers | ✓ agent-callers.test.ts each caller goes to the provider of the agent

**C24** - A run that started goes on with its version after a publish; the next one has the new version, in a team, a workflow and a task (AC 15)
Proof: run callers | ✓ agent-callers.test.ts a run keeps its version

**C25** - `all`, `except` and `only` offer what they say, without the tools of delegation but the one of the run (AC 9)
Proof: run callers | ✓ agent-callers.test.ts three ways to choose the tools

**C26** - A call to a tool that was not offered, by its name and by its alias, gives a failed `tool/result`, runs no body and asks no approval; in an ordinary conversation the same tool runs (AC 10)
Proof: run callers | ✓ agent-callers.test.ts a tool that was not offered is refused

**C27** - With two skills chosen, one of them gone: the catalogue of the conversation has one, `skill` loads it and refuses a third; with none chosen, all (AC 11)
Proof: run callers | ✓ agent-callers.test.ts only the chosen skills

**C28** - Orchestrator `edits`, child `full`: the child is `edits`; orchestrator `full`, child `agent`: its write waits for an approval; the mode holds in the first turn (AC 12)
Proof: run callers | ✓ agent-callers.test.ts the mode never widens

**C29** - Memory off: no section of memory in the text and none of its tools offered, with the memory plugin on; on, both (AC 14)
Proof: run callers | ✓ agent-callers.test.ts no memory for who asked for none

**C30** - The conversation of an agent with `only: ["fs_read"]`, continued by a message, a goal, a schedule and a restart, offers and accepts only `fs_read`; after the agent is deleted the turn is refused with its reason (AC 51)
Proof: run callers | ✓ agent-callers.test.ts every later turn keeps the agent

**C31** - An agent with a chosen list of tools or of skills, whose model is of a program of this computer: the turn is refused with its reason and the program is not started; as a reserve it is skipped and the skip is in the log; with every tool and every skill it runs (AC 63)
Proof: run callers | ✓ agent-callers.test.ts a program with its own tools is not given a narrowed agent

### 2 - the plugin and its limits, server

**C32** - The plugin is loaded with its old and its new name in `PLUGINS__DISABLED__0`, with an explicit list without it, and after the disable and remove routes, which refuse; `GET /agents` answers `200` each time (AC 23)
Proof: run plugin | ✓ agents-plugin.test.ts the plugin is never off

**C33** - `GET /agents/settings` answers the settings and not an agent; `GET /agents/tools` the tools without the ones of delegation; `GET /agents/runs/<id>` still answers the run (door 2)
Proof: run plugin | ✓ agents-plugin.test.ts the fixed addresses come before the id

**C34** - Every route of the table answers `401` without the token when one is configured, and `200` to this computer when none is (Surface)
Proof: run plugin | ✓ agents-plugin.test.ts every route asks who calls

**C35** - `maxChildren` 1 saved: the next run refuses the second call with no restart; over the ceiling of the server, `400` and the row as before; it survives a restart (AC 21)
Proof: run plugin | ✓ agents-plugin.test.ts a limit holds in the next run

**C36** - `testCalls` 1 saved: the second test in the minute answers `429` (AC 22)
Proof: run plugin | ✓ agents-plugin.test.ts the limits of the test hold

### 6 - the switch of the instructions

**C37** - Instructions off for the agent: no instruction file in the text of its turns; the conversation beside it keeps them (AC 48)
Proof: run instructions | ✓ conversation-instructions.test.ts an agent without the project instructions

### 7a - an agent called in a conversation, server

**C38** - `@agent:reviewer check this` stores the text as written, adds one mark to the log, and no second one when the turn is tried again, opens one conversation whose parent is the caller, and the answer is the result of the tool in the caller (AC 52)
Proof: run call | ✓ agent-call.test.ts an agent named in a message works and answers

**C39** - Two names give two marks; an unknown name gives none; a message in a delegated conversation gives none; accents, two equal names and an empty slug give the call names of door 7 (AC 52)
Proof: run call | ✓ agent-call.test.ts who is told and who is not

**C40** - The agent called goes to its own provider, tools and limits, in the workspace of the caller; caller `edits` and agent `full` is `edits`; its approval is in `GET /sessions/<caller>/approvals` (AC 53)
Proof: run call | ✓ agent-call.test.ts the agent called runs as registered

**C41** - `subagent_spawn` lists 50 of 51 described agents in order, and never the one with no description; with no agent registered its schema is the one of today (AC 55, 56)
Proof: run call | ✓ agent-call.test.ts the model sees who it may call

**C42** - An unknown `agent` is refused with the names that exist and opens nothing; the agent called gets a refusal when it calls another (AC 56)
Proof: run call | ✓ agent-call.test.ts an unknown agent opens nothing

**C43** - Stop and archive of the caller end the agent; `subagent_message` afterwards runs the same agent and version, with the draft changed meanwhile (AC 57)
Proof: run call | ✓ agent-call.test.ts the agent ends and goes on with who called

### 3 - list, form and limits

**C44** - The list shows initials, name, role and state, opens the first, groups by department with none last, and the search looks at the four fields (AC 24, 25, 26)
Proof: run ui | ✓ list.component.spec.ts groups, orders and searches

**C45** - Arrows, Home and End move in the list with one stop of Tab; after a delete the focus is in the next agent (AC 33, 35)
Proof: run ui | ✓ list.component.spec.ts moves by keyboard

**C46** - New agent with an empty name stays open with the error in the field; with a name it creates one with every tool and the default model, selects it and puts the focus in the persona (AC 27)
Proof: run ui | ✓ create.component.spec.ts creates and goes to the persona

**C47** - A choice saves at once, a text on leaving or Enter, one request each; a failure keeps what was typed and offers Retry; changing agent with a save on its way saves the first one (AC 28, 29)
Proof: run ui | ✓ pane.component.spec.ts saves each change in the agent it was made for

**C48** - A provider chosen leaves the model waiting and saves nothing until the pair is whole; efforts are those of the model; a model that is gone is shown and marked; no provider links to Settings (AC 30, 31)
Proof: run ui | ✓ route.component.spec.ts saves only a whole pair

**C49** - The three texts of the state, and Publish off when there is nothing to publish; an empty persona shows its refusal in the field (AC 32)
Proof: run ui | ✓ pane.component.spec.ts says which version runs

**C50** - Delete names the agent and its versions; one in a team says in which and does not delete (AC 33)
Proof: run ui | ✓ pane.component.spec.ts asks before it deletes

**C51** - Loading, failure with Retry, no agent and no result each have their text; no field `avatar` is drawn (AC 34, 49)
Proof: run ui | ✓ list.component.spec.ts every state has its text

**C52** - The tab Limits reads and saves `AgentsSettings`, with the refusal of the server in the field (AC 21, 22)
Proof: run ui | ✓ AgentsLayoutModel.spec.ts the limits show a refusal in the field

**C53** - The section with an agent selected, at 1440 and 390 px, light and dark, en and pt, by keyboard alone (AC 35)
Proof: walk - The section with an agent selected, at 1440 and 390 px, light and dark, en and pt, by keyboard alone

### 4 - windows

**C54** - Tools: the three ways, search, a tool that is gone marked; "Only these" with none says "No tools" in the row (AC 36)
Proof: run ui | ✓ picker.component.spec.ts chooses tools

**C55** - Skills: the catalogue with descriptions; none chosen says "Every skill" (AC 37)
Proof: run ui | ✓ picker.component.spec.ts chooses skills

**C56** - Two pairs in order; one equal to the main or to the other is refused; both empty is saved (AC 38)
Proof: run ui | ✓ reserves.component.spec.ts two reserves in order

**C57** - The two texts are edited and saved together, each with what it does (AC 39)
Proof: run ui | ✓ notes.component.spec.ts edits notes and handoff

**C58** - Versions newest first, the one in use marked, the difference to the draft; Restore changes the draft only (AC 40)
Proof: run ui | ✓ versions.component.spec.ts restores to the draft

**C59** - Test sends the draft, shows provider, model, tokens and cost, and says when a reserve answered; a failure keeps the message; the button is off while it runs (AC 41, 42)
Proof: run ui | ✓ bench.component.spec.ts tests the draft

**C60** - With changes, Escape, the mask and the button ask; Cancel does not; the focus goes back to the button that opened (AC 43, 44)
Proof: run ui | ✓ picker.component.spec.ts asks before it loses a change

### 5 - teams and their run

**C61** - Add, reorder, remove and edit a place are stored in that team alone; a circle, the depth and the number of places are refused with the reason and nothing stored (AC 45)
Proof: run ui | ✓ tree.component.spec.ts edits one team alone
Proof: run teams | ✓ hierarchy.test.ts refuses a circle, the depth and the number of places

**C62** - R under A in team 1 and under B in team 2, team 1 run: B is not offered R; the depth is the smaller of the team and `maxDepth`; the instructions of the place are in the text (AC 46)
Proof: run callers | ✓ agent-callers.test.ts a team run follows its own tree

**C63** - A run with a root and no team, two teams with that root: the newest is used and the answer names it (AC 47)
Proof: run callers | ✓ agent-callers.test.ts the newest team is used and named

**C64** - "Run this team" goes to `/studio/team-run?team=<id>` with it chosen; the screen runs, stops, shows calls, conversations, tokens, state and an approval that waits (AC 54)
Proof: run ui | ✓ run.component.spec.ts runs the team of the address

**C65** - The application names the plugin only in the route of the team run (OQ-1)
Proof: run structure | ✓ plugin-list.test.ts is the only file of the application that names them

### 7b - an agent called in a conversation, screen

**C66** - `@` shows Agents above the files, filtered; click, Enter and Tab write `@agent:reviewer`; with no agent or a failed list the menu is the one of today; with files off the agents show (AC 58)
Proof: run chat | ✓ at-file.controller.spec.ts offers the agents above the files

**C67** - A known name is marked in the draft and in the message, with the name of the agent; an unknown one is text; the row of the delegated conversation has the name of the agent (AC 59)
Proof: run chat | ✓ reference-text.component.spec.ts marks a known agent

**C68** - In a conversation of a program of this computer the group is not there (AC 60)
Proof: run chat | ✓ at-file.controller.spec.ts no agents for a program with its own tools

**C69** - The menu with agents and files, at 1440 and 390 px, light and dark; a call and its answer in a conversation (AC 58, 59)
Proof: walk - The menu with agents and files, at 1440 and 390 px, light and dark; a call and its answer in a conversation

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| who asks `runtimeOf` (5) | team run C23 · workflow block C23 · task C24 · test C4 · call from a conversation C40 | - |
| fields that run (17) | name C44 · role C44 · description C41 · persona C3 · reply style C3 · notes C3 · handoff C3 · provider and model C2 · effort C17 · output limit C17 · two reserves C14 · tools with their way C25 · skills C27 · mode C28 · memory C29 · project instructions C37 · place in a team C62 | - |
| who starts a later turn (4) | message C30 · goal C30 · schedule C30 · restart C30 | - |
| door 1, limits of each stored field (2) | fields C9, table-driven over all of them; pairs C2 | - |
| door 2, name and addresses (2) | name C32 · C33 | - |
| door 3, `runtimeOf` (2) | version C1 · C2 | - |
| door 4, ways of the tools (4) | `all` C25 · `except` C25 · `only` C25 · row with none C8 | - |
| door 5, modes (5) | `agent` C28 · `edits` C28 · `auto` C6 · `full` C5 · none C1 | - |
| door 6, whose conversation it is (2) | later turn C30 · C43 | - |
| door 7, call names (4) | accents C39 · two equal C39 · empty C39 · unknown C39 | - |
| `GET /agents` statuses (2) | 200 C32 · 401 C34 | - |
| `POST /agents` statuses (4) | 201 C46 · 400 C9 · 401 C5 · 403 C6 | - |
| `GET /agents/:id` statuses (3) | 200 C8 · 401 C34 · 404 C11 | - |
| `PATCH /agents/:id` statuses (5) | 200 C10 · 400 C9 · 401 C5 · 403 C6 · 404 C11 | - |
| `DELETE /agents/:id` statuses (4) | 200 C11 · 401 C34 · 404 C11 · 409 C11 | - |
| `POST /agents/:id/publish` statuses (5) | 201 C7 · 401 C34 · 404 C11 · 409 C7 · 422 C7 | - |
| `GET /agents/:id/versions` and `GET /agents/:id/versions/:revision` statuses (3) | 200 C1 · 401 C34 · 404 C11 | - |
| `POST /agents/:id/versions/:revision/restore` statuses (4) | 201 C5 · 401 C5 · 403 C6 · 404 C11 | - |
| `POST /agents/:id/test` statuses (6) | 201 C4 · 400 C9 · 401 C34 · 404 C11 · 429 C36 · 502 C59 | - |
| `GET /agents/tools` statuses (2) | 200 C33 · 401 C34 | - |
| `GET /agents/settings` and `PUT /agents/settings` statuses (3) | 200 C33 · 400 C35 · 401 C34 | - |
| windows (8) | new C46 · reserves C56 · notes C57 · tools C54 · skills C55 · versions C58 · test C59 · delete C50 | - |
| stored data: `AgentProfile` and `AgentProfileVersion`, older rows (2) | agent C8 · C7 | - |

`404` of an agent that does not exist is asserted once for each route by the test of C11, over a table of the routes; the `502` of the test is asserted by the server test of C4 too.

## Swept

- validation: C9, C2, C35
- failure modes: C14, C15, C47
- idempotency: C7; the mark of a call is written once for each message, C38
- authorization: C5, C6, C34, C26, C31
- concurrency: C10, C16, C20
- data lifecycle: C8, C11, C30
- dependency failure: C14, C66
- state transitions: C1, C7, C58
- observability: C14 (each exchange in the log), C23 (cost under who answered)

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none
