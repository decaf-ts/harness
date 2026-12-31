# Agents that talk: what must not be lost

- Date: 2026-12-29. Input of `plan.md`. The last column says where each row lands: `S` and a number is a slice here; `Teams S` a slice of `workdocs/ai/specs/features/teams`; a name in code style is another spec.
- `A` is the owner's analysis of one engine of 2026-12-28, by section; `P` is the product plan, by section; `T` is section 5 of the coverage of Teams, whose decisions are later than `A` and win where they differ.

## 1. From the owner's analysis

| Item | Where | Exists today | Lands in |
| --- | --- | --- | --- |
| one engine: one queue, one record, one place of the limits | A 1 | `TaskFlowService`, `TaskService` | kept: door 3 |
| hand work from one agent to another | A 2, 3.2 | Teams gives tasks down the tree only | S4, S5 |
| the result returns to who asked; who asked goes on when all ended | A 2, 3.3 (2) | Teams S5W, S18 | S4 (answers), S7 (notice) |
| question only, with no work | A 2 | no | S4 (`answerOnly`), S5 (`mode: "consult"`) |
| no circle: never back to one that waits | A 2, 3.3 (5) | in the tree, Teams S5 | S5, at any distance |
| the same request twice is one | A 2 | for tasks, Teams S5 | S4 |
| limits of a chain: depth 4, 24 requests, 48 turns, 300 in all, 5 failures in a row | A 3.4 | no | S6, with these numbers |
| a silent turn of 20 minutes | A 3.4 | the setting `stallMinutes`, Teams S13 | Teams S13; holds for talks |
| dependencies: open only when the needed work completed | A 3.3 (6) | `TaskDependency`, Teams S3 | Teams S3; a talk has none, for who asked waits for all |
| only one run takes a request | A 3.3 (3) | `TaskService.claim` | exists |
| one turn at a time in one conversation | A 3.3 (4) | `AgentLoopService`, queue of each session | exists; S4 (busy → another conversation) |
| runs at once for each agent | A 3.3 (4) | the limit is of each request, `tasksAtOnce` | out, with the reason in `plan.md` |
| a wake is a stored request, never a call; not lost, not repeated | A 3.3 (1) | Teams S5W, S13 | S4, S8 (room) |
| one question before every start: active, budget, limit, needs | A 3.3 (7) | needs, limit and budget: Teams S3, S14 | S3 (active), S6 (chain) |
| unfinished work shows its next step | A 3.3 (8) | `TaskWaiting`, Teams S2 | S1 (state), S3 (paused), S7 (box) |
| main conversation of an agent, one for each workspace | A 3.1 | no; conversations of agents are only made by runs | S1, S2 |
| work conversation of a pair, used again; another while it is busy | A 3.1 | one for each task | S4 |
| the conversation of the person is never filled with work between agents | A 3.1 | delegated conversations are not listed | S4, S7 |
| after a restart: waits, goes on once, or ends as failed | A 3.5 | Teams S13 | S4; one difference, below |
| code asked by an agent creates a task, and who asked waits for the merge | A 3.6 | `task_plan` for a lead | S5B (`task_code`), over Teams S8 to S11 |
| the board shows only code | A 3.6 | filter of `consult` and `list`, Teams S18, S20 | S4 |
| list of agents: conversation, state, what it does | A 4 (1) | list in the settings, with no state | S1, S2 |
| a line says whom it asked, and the result arrives there | A 4 (2) | the row of a called agent | S7 |
| questions that wait for the person in one place | A 4 (4) | Teams S12 for tasks | Teams S12; an agent in a talk asks who asked it |
| an agent that stopped says why | A 4 (5) | no | S3 (paused), S7 (failed, stopped) |
| the lead is an agent with a role; the person talks to any other | A 4 | Teams S5 | S1, S2 |
| pause with its reason; the money and the person never undo each other's stop | A 3.4 | no | S3: only the person pauses; a limit of money stops the calls and pauses nobody (`usage-budgets`) |
| monthly amount of an agent, with a warning before the stop | A 3.4, 8 (7) | caps of company, project, provider | `usage-budgets`, its criterion 8 and its alert |
| rooms, `@name` | A 2, 8 (8) | the mention of an agent in the composer | S8, S9 |
| delegated work never has more than the agent that receives it | A 5 | `PermissionPresetService.startAgent` | exists; S4 (`answerOnly` only reads) |
| only inside the team by default, and a value for any agent | A decisions (2) | setting `talk` with two values, Teams S4 | S5 (`any`) |
| asking for code is a permission of the agent, on for the lead, off for the others | A decisions (3) | no | S5B (`askCode`) |

## 2. From the product plan

| Item | Where | Exists today | Lands in |
| --- | --- | --- | --- |
| library of agents reusable in conversations: avatar, name, line of the role | P 5.6.1 | settings of the agents | S2: the menu that chooses one; the avatar is an icon in the menu |
| persona, model, tools, memory, test bench, versions | P 5.6.1 | built | exists; S1 follows the published version |
| cost cap of an agent and what happens when it is reached | P 5.6.1, image `studio-agents` | no | `usage-budgets`; S4: a talk with it ends with that reason |
| handoff rules: who reviews, repeated failure | P 5.6.1 | Teams S4 | Teams S4; S6 for a chain |
| agent-to-agent conversation shown, or behind workflows | P 11.3, question 4 | - | answered later by the owner: both. S7 shows the request and the result |
| list of conversations: groups, state, time | P 5.1 | built | S2: one more group |
| transcript with several speakers, name and hour | P 5.1, image `workspace-light` | the message component has the name line | S9 |
| tool row with its state | P 5.1, image `chat-decisions` | built | S7 |
| decision card that blocks or follows the recommendation | P 5.14 | Teams S12 | Teams S12, for tasks |
| recent decisions, and evidence, at the side | P 5.14, image `chat-decisions` | - | Teams S11, S12; a talk has neither |
| activity: handoffs, approvals | P 5.1 | the box of the conversation | S7 |
| inbox: mentions without looking at the chat | P 5.x, extra capabilities | mark "waits" in the list | S7 |
| approve or stop from another device | P remote | device routes | S1: reads the list; the rest is of the computer or of a device with full access |

## 3. Where the sources differ

| Point | Analysis | Later decision or present code | Here |
| --- | --- | --- | --- |
| how wide an agent may ask | its team, or any agent | those under it, or anyone of its team (T) | the three, with the default of T |
| who may ask for code | a permission of the agent | the tree and the kind of the task (T) | the permission; its default is read from the tree |
| a cut turn that had acted outside | ends as failed | goes on once, told to look first (Teams S13) | as Teams, one rule for all |
| questions of an agent | to the person, in one place | to who gave the work (Teams S12) | who asked it, in its answer |
| progress that puts the counts at zero | any completed work | - | only a task that is not a talk |

## 4. The whole life, step by step

What happens at each step when something goes wrong. A number is a criterion of `plan.md`; a path says why it cannot happen.

| Case | Main conversation | Talk | Room |
| --- | --- | --- | --- |
| two at once | 1; messages wait in the queue of the session: `src/backend/server/services/SessionsApiService.ts:1128` | 27, 28, 29 | 57 |
| both agents ask each other | 37 | 37 | 55: by name, with the limit of depth |
| the chain does not end | 42, 43 | 41 to 45 | 55 |
| the server stops | 10 | 33 | 61 |
| the person stops | 51; a card that ends later: 73 | 50, 51 | 60: also between two answers |
| who asked rests, with an answer still to come | 29 | 29: a task of a team is asked for no status line, slice 4, tests | 53: the next one starts after the answer is in the room |
| the name comes in the very message that starts the turn | 38: slice 5, part 1 | - | 53 |
| the person pauses the agent | 19 to 23 | 20, 21, 31, 39 | 59 |
| archives or deletes | 4, 32 | 32; a lead stays awake, 81 | 63 |
| takes a message back (rewind) | 4, 81 | 81 | 63 |
| older than the first page of the list | 79 | in no list | 79, slice 8 |
| a goal, or a restart, in the conversation that asked | 45, 82 | 45 | refuses a goal: 62 |
| the agent is changed | 2 | 27 | 27: new conversation, the last 40 lines |
| the agent is deleted | 6 | refused while it works: 6; before the request: 39 | 6 while it answers; after, its name is only text: 53, 54 |
| the team is changed or deleted | belongs to none | Teams (slice 5) refuses to delete a team at work; the next request reads the team again: 39 | does not matter |
| the model fails | the failed turn of any conversation: `src/backend/core/agent/AgentLoopService.ts:1748` | 31 | 58 |
| no provider | the same | 34 | 58 |
| a provider that runs its own tools, and an agent with a list of tools | refused with its reason: `AgentOwnToolsError`, `src/backend/core/agent/AgentLoopService.ts:998` | the same reason, 31 | the same, 58 |
| no known price | the cost is marked, and no cap in money sees it: Teams, criterion 90 | 34 | 34 |
| very long | made shorter by `src/backend/core/session/CompactionService.ts`; 52 | the same; 29 cuts the answer | 56 |
| hundreds of rows | 7, 16 | 52 | 16, 56 |
| a limited device | 9: reads, and is told of a change | a widening or full-mode approval of it waits at the computer: slice 7, tests | `403` for the routes; writes to who is there, brings nobody in and reaches no code: 80 |
| code asked while the asked one, the asker or the board goes away | 73 | 73 | slice 8, tests |
| the person wants to see what was said | it is the conversation | 75 to 78 | 76 |
| approval of a tool | as any conversation | 49 | 49 |
| a cap of money or tokens | the failed turn of Teams S14 | 31 | 58 |
| silent for 20 minutes | - | Teams S13, then 31 | Teams S13, then 58 |

## 5. Who makes it, who uses it

| Made | By | Used by |
| --- | --- | --- |
| `Session.agentMain` | S1 | S1 (paged list), S2 (section), S3 (wake), S5 (tool, mark) |
| `UpdateSessionInput.agentRevision` | S1 | S1 (`sendMessage`) |
| `agentActivity`, `AgentConversationRow`, `GET /agent-conversations` | S1 | S2 (section, menu, mark), S9 (names in the menu of a room) |
| `POST /agent-conversations` | S1 | S2 (section, view Team) |
| update item `AgentConversations` | S1 | S2 |
| `AgentProfileService.useOpenWork` | S1 | S1 (`remove`) |
| input `agents` of the component `pinned` | S2; `rows`, `titleKey`, `folded`, `testId`, `toggleEvent` by Teams S7 | S2, S9 (rooms) |
| group `agents` of `SessionListPage` | S1 (main conversations), S8 (rooms) | S2 (`session-pages.ts`, `agentRows`), S9 |
| `"AgentConversations"` in `DEVICE_UPDATE_SOURCES` | S1 | a limited device |
| answer `kept` of `tellNow` | S3 | S3 (`task_message`), `pull-request-follow` 3 (counts it as told) |
| `registerAgentPauseAdmission` | S3 | S3 (goal, schedule, webhook) |
| `Task.quiet` | S5B | S5B (the place that gives a notice) |
| `Task.doneAt` | S6 | S6 (`countChain`) |
| `TaskFlowService.waitsForAgents` | S6 | S6 (`GoalRoundDriverService`) |
| `Task.fromDevice` | S8 | S8 (`teamTurn.ts`, `askCode`, `askInRoom`) |
| `HarnessChatHost.modelSeat` | S2 (`choose`, `agent`), S9 (`none`) | the chat, S2 and S9 |
| `AgentProfile.paused`, `pause`, `resume`, `pausedOf`, `onPause` | S3 | S3 (flow, pane, marks), S4 (`talk`), S8 (room) |
| `POST /agents/:id/pause`, `/resume` | S3 | S3 (pane) |
| `TaskWaiting.on` `paused` | S3 | S3 (resume, card) |
| `heldByPause` | S3 | S3 (every start of the program, by its list of 10), S4, S8 |
| kind `talk`, `OFF_BOARD_KINDS`, `answerOnly` | S4 | board, graph, counts, S5, S6, S7, S8 |
| `TaskFlowService.talk` (`ask` is of Teams S12) | S4 | S5 (tool); its tests until then |
| value `any` of `talk`, its text | S5 | S5 |
| `AgentProfile.askCode`, `mayAskCode`, `TaskFlowService.askCode`, tool `task_code` | S5B | S5B (tool, `plan`, pane), S6 (limits), S7 (row), S8 (room) |
| slot `workspace.conversation`, output `openTalk`, `HarnessChatHost.openTalk` | S7B | S7B, S9 |
| `TaskService.createTalk` | S4 | S4, S8 |
| `agentic/run-continue.taskId`, `UpdateSessionInput.taskId` | S4 | S4 (used again), S7, S8 |
| `role: "answer"`; `readsOnly` made by Teams S10, wider here | S4 | S4, the guard of Teams S10, the program of Teams S19 |
| `park`, `endTalk`, `conversationClosed` | S4 | S4, S6 (`endedBy`), S7 (Stop), S8 |
| `talkReach`, `talkReachOf`, `talkText`; `below` made by Teams, wider here | S5 | S5 (tool, listener, `talk`) |
| tool `task_talk` | S5 | the agents; Teams S19 (program of this computer); S7 (its row) |
| `Task.endedBy` | S4 | S6 (failures in a row), S8 (failed answer) |
| `Task.chain`, `chainDepth`, `chain.ts` | S6 | S6 (`talk`, `askCode`, `plan`), S8 |
| five settings of the chain | S6 | S6 |
| `talkAskers` | S7 | S7 (`waitingCounts`, live state), S8 |
| `Session.room`, `POST /rooms`, `PATCH /rooms/:id` | S8 | S9 |
| `sayInRoom`, `askInRoom`, `deliverInRoom`, `closeRoom`, `room.ts` | S8 | S8 (`sendMessage`, `wake`, `recover`, Stop, archive, delete) |
| `ROOM_DEFAULT_TITLE` | S8 | S8 (first message), S9 (text of the row) |
| `assistant/message.source` | S8 | S9 (`author`) |
| texts, each in its slice | S2, S3, S6, S7, S9 | the same slice |
