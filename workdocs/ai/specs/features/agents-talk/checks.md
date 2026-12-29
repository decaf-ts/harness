# Agents that talk checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend plugins/agents/src plugins/board/src plugins/chat/src plugins/workspaces/src --no-error-on-unmatched-pattern`
Run main: `npx vitest run tests/integration/server/agent-conversations.test.ts --reporter=verbose`
Run pages: `npx vitest run tests/integration/server/session-pages.test.ts --reporter=verbose`
Run model: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/components/**/*.spec.ts'`
Run composer: `npm run test:frontend -- '../../../plugins/chat/src/ui/components/chat/*.spec.ts'`
Run pause: `npx vitest run tests/integration/core/task/task-paused.test.ts --reporter=verbose`
Run pauseroutes: `npx vitest run tests/integration/server/agent-pause.test.ts --reporter=verbose`
Run pane: `npm run test:frontend -- '../../../plugins/agents/src/ui/components/pane/*.spec.ts'`
Run talk: `npx vitest run tests/integration/core/task/task-talk.test.ts --reporter=verbose`
Run who: `npx vitest run tests/unit/core/task/talk.test.ts --reporter=verbose`
Run tool: `npx vitest run tests/integration/core/task/task-talk-tool.test.ts --reporter=verbose`
Run cli: `npx vitest run tests/integration/server/cli-team-tools.test.ts --reporter=verbose`
Run codeask: `npx vitest run tests/integration/core/task/task-code-ask.test.ts --reporter=verbose`
Run open: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/components/chat/*.spec.ts'`
Run chain: `npx vitest run tests/unit/core/task/chain.test.ts --reporter=verbose`
Run chainflow: `npx vitest run tests/integration/core/task/task-chain.test.ts --reporter=verbose`
Run settings: `npx vitest run tests/integration/server/agents-plugin.test.ts --reporter=verbose`
Run seen: `npx vitest run tests/integration/server/agent-talk.test.ts --reporter=verbose`
Run toolrow: `npm run test:frontend -- '../../../plugins/chat/src/ui/components/tool/*.spec.ts'`
Run room: `npx vitest run tests/integration/core/task/task-room.test.ts --reporter=verbose`
Run roomroutes: `npx vitest run tests/integration/server/rooms.test.ts --reporter=verbose`
Run feed: `npx vitest run tests/unit/core/task/room.test.ts --reporter=verbose`
Run roomlist: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'`
Run roomchat: `npm run test:frontend -- '../../../plugins/chat/src/ui/components/**/*.spec.ts'`
Run suite: `npm run test:unit && npm run test:integration && npm run test:frontend`
Plan: `workdocs/ai/specs/features/agents-talk/plan.md`

The number of a check is the number of its criterion in the plan. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests of a slice are named in its prompt and hold too.
The runs that boot the server read the builds on disk: build first each plugin the slice changed (`npm --prefix plugins/<folder> run build`), and `npm run build` when `lib` is older than `src/backend`. One test run of this repository at a time.
No check opens a browser: by the owner's decision of 2026-12-28 the look is his one round.

82 checks in 12 slices · 10 one-way doors · 0 open, of which 0 block

## Checks

### S1 - the main conversation of an agent

**C1** - Two `POST /agent-conversations` in `Promise.all` give 1 session id and 1 stored row; another workspace gives another id (AC 1)
Proof: run main | ✓ agent-conversations.test.ts two openings at once make one conversation

**C2** - After a publish the next turn has the new persona in its request, and the stored preset is byte-equal (AC 2)
Proof: run main | ✓ agent-conversations.test.ts the next message runs on the agent as it is now and keeps the mode

**C3** - An agent with mode `full` and no credential gives `401` and 0 new sessions (AC 3)
Proof: run main | ✓ agent-conversations.test.ts a wide agent asks the credential and makes nothing

**C4** - Archived by the route of the person, with `status` still `active`: the same id, and `isSessionArchived` false; deleted: another id; the rewind has the mark and the fork has none (AC 4)
Proof: run main | ✓ agent-conversations.test.ts archived comes back, deleted gives another

**C5** - Unknown agent and unknown workspace give `404`, an empty body `400` (AC 5)
Proof: run main | ✓ agent-conversations.test.ts refuses what does not exist

**C6** - `DELETE /agents/:id` with 1 open task gives `409` with its title; after the deletion a message ends in `turn/end` `failed` with the name of the error (AC 6)
Proof: run main | ✓ agent-conversations.test.ts an agent with open work is not deleted

**C7** - 300 agents are answered by name with 1 call of `TaskService.list` and 1 of `listSessions` (AC 7)
Proof: run main | ✓ agent-conversations.test.ts three hundred agents take one reading of each

**C8** - A page that follows `AgentConversations` receives 1 notice for the start and 1 for the end of a turn, and 0 with nothing done (AC 8)
Proof: run main | ✓ agent-conversations.test.ts a page that follows the workspace is told

**C9** - A limited device gets `200` for the list, 1 notice of `AgentConversations` at a change, and `403` for the opening (AC 9)
Proof: run main | ✓ agent-conversations.test.ts a limited device reads and does not open

**C10** - A server closed in the middle of the turn and opened again: the plugin has 1 resume for that conversation (AC 10)
Proof: run main | ✓ agent-conversations.test.ts a cut turn is continued as any conversation

**C79** - With 30 newer conversations the main one is in `agents` of page 1, in no `rows`, and `total` is 30 (AC 79)
Proof: run pages | ✓ session-pages.test.ts a main conversation older than the first page is in its own list

### S2 - the agents in the side menu

**C11** - The order of the groups is pinned, agents, orchestrations, conversations; with 0 agents the section is absent (AC 11)
Proof: run model | ✓ list.component.spec.ts the agents are between the pinned and the orchestrations

**C12** - Typing part of a name leaves its rows; choosing one sends 1 `POST /agent-conversations` and emits its session (AC 12)
Proof: run model | ✓ chooses an agent and opens its conversation

**C13** - A main conversation is only in `agentRows`, also the open one that no page has; pinned, only in `pinnedRows`; its fork in `unpinnedRows` (AC 13)
Proof: run model | ✓ harness-session-list.model.spec.ts a main conversation is only in its section

**C14** - Each of the 4 states draws its text for a screen reader, and a change of the item draws the new one (AC 14)
Proof: run model | ✓ row.component.spec.ts says what the agent does

**C15** - With `modelSeat` `agent` the selector has the model of the agent and is disabled (AC 15)
Proof: run composer | ✓ chat.component.spec.ts the model of an agent cannot be changed

**C16** - With 7 rows, 5 are drawn and Show more draws 7 (AC 16)
Proof: run model | ✓ shows five and then the rest

**C17** - Talk in the menu of an agent sends 1 request and navigates to `/workspace/<id>?sessionId=<id>`; with 0 workspaces it is disabled (AC 17)
Proof: run pane | ✓ pane.component.spec.ts talk opens the main conversation

**C18** - A failed reading draws the alert with Try again and keeps the 2 rows that were there (AC 18)
Proof: run model | ✓ a failure keeps the rows and offers to try again

### S3 - an agent active or paused

**C19** - The stored value has `reason` and `since`, and the head of the agent says them (AC 19)
Proof: run pane | ✓ pane.component.spec.ts pauses and says since when

**C20** - Table of 9 starts with the agent paused (ready task, retry, continuation, wake of an agent, wake of a lead, review, call from a conversation, finding told to a lead, cut lead): 0 calls of `runs.start`, `continueRun`, `consults.spawn` and `runTurn` in each, and `waiting.on` `paused` where there is a task; Start answers `409` (AC 20)
Proof: run pause | ✓ task-paused.test.ts starts nothing while paused

**C21** - The report of the turn in progress is stored, and 0 turns come after it (AC 21)
Proof: run pause | ✓ task-paused.test.ts the present turn ends and nothing follows

**C22** - After 2 resumes each waiting task, the wake and a lead that was cut have 1 start, and the main task of that lead is `in_progress` (AC 22)
Proof: run pause | ✓ task-paused.test.ts resumed twice starts each thing once

**C23** - A message of the person to a paused agent has 1 call of the model; one of a goal, a schedule or a webhook has 0 and stays; a workflow with it answers `409` (AC 23)
Proof: run pauseroutes | ✓ agent-pause.test.ts the person is answered by a paused agent | ✓ agent-pause.test.ts a goal, a schedule and a webhook call no model while paused, and the message stays | ✓ agent-pause.test.ts a workflow with a paused agent is refused with 409, and one that began goes on

**C24** - Before and after a pause, `state` and the number of versions are equal (AC 24)
Proof: run pauseroutes | ✓ agent-pause.test.ts a pause is no change of the agent

**C25** - Paused twice: the second reason and the first `since`; a number or 501 characters give `400` and the row is byte-equal (AC 25)
Proof: run pauseroutes | ✓ agent-pause.test.ts paused again keeps the hour and takes the reason

### S4 - one agent asks another

**C26** - 2 talks under a lead, one with `answerOnly`: 0 cards, 0 nodes, the same number of subtasks, and their cost in the total (AC 26)
Proof: run talk | ✓ task-talk.test.ts is on no board and its cost counts

**C27** - Second request: the same run id, turn 2; while it is busy another run id; after a publish another run id (AC 27)
Proof: run talk | ✓ task-talk.test.ts the same pair goes on in the same conversation

**C28** - 2 equal requests give 1 task id and 1 start (AC 28)
Proof: run talk | ✓ task-talk.test.ts the same request twice is one

**C29** - 2 agents asked: 1 wake with 2 answers, also for an agent on a task, with 0 status lines asked; an answer of 5,000 characters is cut at 4,000 and names `task_read` (AC 29)
Proof: run talk | ✓ task-talk.test.ts one wake with every answer

**C30** - With `answerOnly` and an agent that tries to write, the folder is byte-equal and a request from it is refused (AC 30)
Proof: run talk | ✓ task-talk.test.ts with answerOnly it changes nothing and asks nobody

**C31** - Table of 6 ends: 3 failures, no start, cap, 2 cuts, paused, empty answer: status `done`, `endedBy` `failed`, the reason in the wake, 0 rows `blocked` (AC 31)
Proof: run talk | ✓ task-talk.test.ts never waits for a person

**C32** - Stop, archive and delete of the conversation that asked: 0 open talks and 0 wakes (AC 32)
Proof: run talk | ✓ task-talk.test.ts who asked is gone

**C33** - Cut once: 1 continue; `recover` twice: 0 more; a delivered answer: 0 more messages (AC 33)
Proof: run talk | ✓ task-talk.test.ts goes on once after a restart

**C34** - No provider: the reason is in the wake; no price: `done` with `priceKnown` false (AC 34)
Proof: run talk | ✓ task-talk.test.ts without a provider and without a price

**C81** - After a rewind: 0 open talks and 0 wakes by them, and the open card has the new conversation as its requester; an archived lead has 1 wake (AC 81)
Proof: run talk | ✓ task-talk.test.ts a rewind cancels what the source asked, and moves its cards | ✓ task-talk.test.ts an archived lead is woken with the end of a task, and its open talks are cancelled

### S5 - whom an agent may ask

**C35** - Table of 7 conversations: offered in 4, absent in 3, and absent with nobody to ask (AC 35)
Proof: run tool | ✓ task-talk-tool.test.ts is offered only where somebody may be asked

**C36** - Table: under, team, any (3 cases), two teams, on a task, no team, named by the person: the exact list of ids of each (AC 36)
Proof: run who | ✓ talk.test.ts whom an agent may ask

**C37** - A-A, A-B-A and A-B-C-A are refused with the literal text; two crossed conversations are both answered (AC 37)
Proof: run tool | ✓ task-talk-tool.test.ts never back to one that waits

**C38** - The first request of the turn has `task_talk` with the named agent, and the mark names it in a main conversation and in the one of a lead, and `subagent_spawn` in an ordinary one (AC 38)
Proof: run tool | ✓ task-talk-tool.test.ts a name in the message of the person

**C39** - Deleted, paused and out of the team: an answer with `isError`, 0 rows, and the turn goes on (AC 39)
Proof: run tool | ✓ task-talk-tool.test.ts an agent that is not there any more

**C40** - The fake program lists `task_talk` in a main conversation, and its call stores 1 row (AC 40)
Proof: run cli | ✓ cli-team-tools.test.ts the program asks another agent

### S5B - an agent asks for code

**C70** - `task_code` from a main conversation and from a talk: 1 card of kind `code` with a folder, checks and a review, and 0 turns of who asked until it ends (AC 70)
Proof: run codeask | ✓ task-code-ask.test.ts a talk asks for code and rests until the merge

**C71** - Table of 5 agents: root, middle, leaf, no team, and a root with it off: 3 refused with 0 rows, and `plan` of the last one refuses `code` (AC 71)
Proof: run codeask | ✓ task-code-ask.test.ts who may ask for code

**C72** - Under a card: `parentId` is the nearest task that is no talk, merged into its branch; with none: no `parentId`, 0 merges before the person approves (AC 72)
Proof: run codeask | ✓ task-code-ask.test.ts a subtask under a card, else a main task that waits for the person

**C73** - Merged, cancelled and blocked: 1 wake each with its line; with who asked deleted: the card ends and 0 wakes; stopped, and merged after it: 0 wakes, and 1 when the person wrote before the merge (AC 73)
Proof: run codeask | ✓ task-code-ask.test.ts who asked is woken once, or nobody | ✓ task-code-ask.test.ts after a Stop a card that ends later wakes nobody, until the person writes again

**C74** - The same title twice gives 1 task id; paused, limited device and a limit of the chain give 0 rows (AC 74)
Proof: run codeask | ✓ task-code-ask.test.ts the same title is one, and what refuses a talk refuses it

### S6 - a chain ends

**C41** - With the limit 4, depth 4 passes and 5 is refused with "4" in the text (AC 41)
Proof: run chain | ✓ chain.test.ts the depth

**C42** - 24 requests pass and the 25th is refused; 48 turns the same; a finished task of code puts both at 0, and its later `updatedAt` with the same `doneAt` puts nothing at 0 (AC 42)
Proof: run chain | ✓ chain.test.ts requests and turns since the last finished task

**C43** - 300 turns refuse a request and a plan, with a task finished in between (AC 43)
Proof: run chain | ✓ chain.test.ts the turns in all

**C44** - 5 failures in a row refuse; 4, an answer and 1 do not (AC 44)
Proof: run chain | ✓ chain.test.ts failures in a row

**C45** - A message of the person and one of a schedule give another chain; a wake, a round of a goal and a continuation after a restart give the same (AC 45)
Proof: run chainflow | ✓ task-chain.test.ts who begins a chain

**C46** - The 5 numbers are answered back, hold in the next request, and 0 and 11 for the depth give `400` with `chainDepth` (AC 46)
Proof: run settings | ✓ agents-plugin.test.ts the limits of a chain

**C47** - A new flow over the same files gives the same counts (AC 47)
Proof: run chainflow | ✓ task-chain.test.ts counts the same after a restart

**C82** - With a goal armed and a talk at work: 0 rounds; after the wake: 1; the only talk cancelled, and a card that waits for the person, with 0 wakes: 1 round in each (AC 82)
Proof: run chainflow | ✓ task-chain.test.ts a goal opens no round while an agent it asked works

### S7 - what the person sees of a talk

**C48** - The row of `task_talk` has the name of the agent and the message; the notice has both answers (AC 48)
Proof: run toolrow | ✓ tool.component.spec.ts a talk names the agent and what was asked

**C49** - The approval is in `GET /sessions/:id/approvals` of who asked with the name first, and `liveState.waiting` of it is true (AC 49)
Proof: run seen | ✓ agent-talk.test.ts an approval of the asked agent waits in the conversation that asked

**C50** - `GET /sessions/:id/tasks` lists the talk, Stop answers `stopped: true`, a task that waits for it is woken with "The person stopped this agent." and a main conversation is not (AC 50)
Proof: run seen | ✓ agent-talk.test.ts the box lists it and stops it

**C51** - Stop in the conversation: 0 open talks and 0 turns after it (AC 51)
Proof: run seen | ✓ agent-talk.test.ts the stop of the conversation stops what it asked

**C52** - With 200 ended talks and 5,000 events, a wake makes 0 calls of `list` with no filter (AC 52)
Proof: run seen | ✓ agent-talk.test.ts a long conversation reads only its own rows

### S7B - opening the conversation between two agents

**C75** - The action of the row emits the id of the task 1 time, and the window gives the component the `sessionId` of that task (AC 75)
Proof: run open | ✓ chat.component.spec.ts opens the conversation of the asked agent

**C76** - The action is in the rows of `task_talk` and of `subagent_spawn` with a `taskId` in the answer, and in none without it (AC 76)
Proof: run toolrow | ✓ tool.component.spec.ts opens the conversation only of an agent that was asked

**C77** - The window has 0 text boxes and sends 0 requests that are not `GET` (AC 77)
Proof: run open | ✓ chat.component.spec.ts the window only reads

**C78** - A `404` of the task and a failed reading draw the text and Try again, which reads 1 more time (AC 78)
Proof: run open | ✓ chat.component.spec.ts says that it cannot be read

### S8 - a room, in the server

**C53** - Two names: 2 answers in the order of the names, the first in the log before the second run starts, the second request of the model has the first answer, `members` has both (AC 53)
Proof: run room | ✓ task-room.test.ts each one named answers in turn

**C54** - Nobody named: the chosen one, else the first; an empty room gives `400` and 0 events (AC 54)
Proof: run room | ✓ task-room.test.ts nobody named

**C55** - A name in an answer calls that agent; its own and an unknown one call 0; the limit of depth ends the round with a notice (AC 55)
Proof: run room | ✓ task-room.test.ts one agent calls another

**C56** - 1,000 messages give 40 lines and at most 32,000 characters; the next turn has only the new ones (AC 56)
Proof: run feed | ✓ room.test.ts what an agent has not read

**C57** - 2 messages while it answers: both in order, and 1 answer when it read the two (AC 57)
Proof: run room | ✓ task-room.test.ts two messages while one answers

**C58** - Three failures, no provider and cap: `turn/end` `failed` with the reason, and the next one answers (AC 58)
Proof: run room | ✓ task-room.test.ts one fails and the next answers

**C59** - Paused: `409` with the reason and 0 events (AC 59)
Proof: run room | ✓ task-room.test.ts a paused agent is refused before the message is stored

**C60** - Stop: 1 cancel, 0 starts after it, 1 `turn/end` `cancelled`, `isTurnRunning` false (AC 60)
Proof: run room | ✓ task-room.test.ts the stop ends the round

**C61** - Closed while it answers and opened again: 1 `turn/start`, 1 `assistant/message`, 1 `turn/end` with one turn id (AC 61)
Proof: run room | ✓ task-room.test.ts the answer comes after a restart

**C62** - `runTurn`, a goal and a schedule on a room: `409` and 0 calls of the model (AC 62)
Proof: run roomroutes | ✓ rooms.test.ts a room runs no model of its own

**C63** - Archive, delete and rewind leave 0 open answers; fork and rewind have the same members (AC 63)
Proof: run roomroutes | ✓ rooms.test.ts archive, delete, fork and rewind

**C80** - A limited device: a new name gives `403` and 0 events; an agent already there answers, and neither its request nor the one of the agent it calls has `task_code` (AC 80)
Proof: run roomroutes | ✓ rooms.test.ts a limited device brings nobody in, and no answer to it asks for code

### S9 - a room, on the screen

**C64** - New room sends 1 `POST /rooms`, opens it, and the empty text names `@` (AC 64)
Proof: run roomlist | ✓ makes an empty room

**C65** - A message with an author draws its name and, with a task, the action that opens its conversation; one without draws the same markup as before (AC 65)
Proof: run roomchat | ✓ message.component.spec.ts says who answers only when there is an author

**C66** - The menu has the agents and marks the one that answers; taking one out sends `remove` with its id (AC 66)
Proof: run roomlist | ✓ row.component.spec.ts the menu of a room

**C67** - With `modelSeat` `none` there is no selector, and the approval selector is there (AC 67)
Proof: run roomchat | ✓ chat.component.spec.ts a room has no model to choose

**C68** - After a `400` and a `409` the text is in the composer and the reason on the screen (AC 68)
Proof: run roomlist | ✓ conversation.service.spec.ts a refused message of a room keeps its text

### S10 - everything together

**C69** - The whole suite has no failure that the base of slice 1 does not have (AC 69)
Proof: run suite | 0 failed

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| states of an agent in the list (4 members) | works C14 · waits C14 · rests C14 · paused C14 | - |
| where a main conversation is listed (4 members) | section C13 · pinned C13 · archived C79 · old one C79 | - |
| ends of a talk (8 members) | answered C29 · failed C31 · no start C31 · cap C31 · cut twice C31 · paused C31 · empty C31 · stopped C50 | - |
| who starts an agent (6 members) | request C27 · retry C31 · wake C29 · restart C33 · resume C22 · room C53 | - |
| what a pause stops (10 members) | task C20 · talk C39 · wake C22 · review C20 · call C20 · finding to a lead C20 · cut lead C20 · Start of the person C20 · room C59 · goal, schedule and workflow C23 | - |
| whom an agent may ask (6 members) | under C36 · team C36 · two teams C36 · on a task C36 · no team C36 · named C36 | - |
| limits of a chain (5 members) | depth C41 · requests C42 · turns C42 · total C43 · failures C44 | - |
| conversations where the tool is offered or not (7 members) | main C35 · lead C35 · task C35 · talk C35 · ordinary C35 · answerOnly C35 · review C35 | - |
| kinds on the board (5 members) | work C26 · code C26 · talk C26 · consult C26 · list C26 | - |
| door 1, marks (4 members) | one main C1 · rewind C4 · fork C4 · room C63 | - |
| door 2, paused (3 members) | stored C19 · paused again C25 · not a change C24 | - |
| door 3, a row (8 members) | kind C26 · answerOnly C30 · endedBy C44 · chain C45 · paused C20 · quiet C73 · doneAt C42 · fromDevice C80 | - |
| door 4, one conversation (3 members) | reused C27 · busy C27 · changed agent C27 | - |
| door 5, the tool (2 members) | mode talk C48 · mode consult C30 | - |
| door 5b, who may ask for code (3 members) | leads C71 · leads no one C71 · chosen by the person C71 | - |
| door 5c, the setting (3 members) | under C36 · team C36 · any C36 | - |
| rows that open a conversation (3 members) | talk C76 · called agent C76 · answer in a room C65 | - |
| ends of a card that was asked (3 members) | merged C73 · cancelled C73 · blocked C73 | - |
| door 6, five numbers (2 members) | saved C46 · refused C46 | - |
| door 7, the update and the group of the paged list (4 members) | told C8 · silent C8 · limited device C9 · `agents` C79 | - |
| door 8, an answer in a room (3 members) | author C65 · turn C61 · failed C58 | - |
| startup config: the flow has the sessions, the bus and the profiles (2 assemblies) | server C33 · test support C27 | - |
| `GET /agent-conversations` statuses (4 members) | 200 C7 · 400 C5 · 401 C3 · 404 C5 | - |
| `POST /agent-conversations` statuses (5 members) | 201 C1 · 400 C5 · 401 C3 · 403 C9 · 404 C5 | - |
| `POST /agents/:id/pause` statuses (5 members) | 201 C24 · 400 C25 · 401 C24 · 403 C24 · 404 C24 | - |
| `POST /agents/:id/resume` statuses (4 members) | 201 C25 · 401 C24 · 403 C24 · 404 C24 | - |
| `POST /rooms` statuses (5 members) | 201 C63 · 400 C63 · 401 C63 · 403 C63 · 404 C63 | - |
| `PATCH /rooms/:id` statuses (5 members) | 200 C63 · 400 C63 · 401 C63 · 403 C63 · 404 C63 | - |
| `POST /sessions/:id/messages` in a room (4 members) | 201 C53 · 400 C54 · 403 C80 · 409 C59 | - |

The statuses `401`, `403` and `404` of the four routes of C24 and C63 are one table-driven test in each file, "every route asks who calls": `agent-pause.test.ts` and `rooms.test.ts`.

## Swept

- validation: C5, C46, C54
- failure modes: C18, C31, C34, C58, C68
- idempotency: C1, C22, C28, C33, C61
- authorization: C3, C9, C36, C38, C59, C71, C77, C80
- concurrency: C1, C22, C29, C53, C57
- data lifecycle: C4, C6, C32, C56, C63, C79, C81
- dependency failure: C34, C40
- state transitions: C20, C21, C31, C60, C73, C82
- observability: C8, C19, C49, C50

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none, by the owner's decision: his one round
