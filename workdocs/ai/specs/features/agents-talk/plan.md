# Agents that talk: main conversations, talks and rooms

**Requested**: 2026-12-29, owner; not read by him yet

## Problem

An agent of the library can be tried in a test bench, put in a team or called by name, and a person cannot simply talk to it: no conversation belongs to an agent and stays. When a person talks to a lead, the lead can give tasks, and cannot ask a colleague a question without making a card of work. Two agents that need each other pass by the person, who copies text from one conversation to the other. Nothing stops two agents that would call each other without end, except the person looking. An agent cannot be put aside: it is in a team and works, or it is taken out of the team.

Who pays is the person: time as the messenger, and tokens when a chain of calls does not stop. The source gives one measure of the second: in a real run a lead asked for the state 37 times or more in about 12 minutes. For the first it gives none.

When this ships, each agent has one conversation in each workspace, where the person talks to it. It asks another agent by itself, rests, and is woken once with the answer. A chain that does not end is stopped by numbers the person can change. An agent can be paused, and says so. Several agents and the person can be in one room, called by `@name`.

## Shape

This reuses the sessions, the task rows and their thread, `TaskFlowService` with its queues, claim, wake, restart and stall, `AgenticRunService`, the agent profiles, the teams, the mention of agents of the composer and the chat; it writes no new service that decides, no table and no component. The rules that change an outcome run in `src/backend/core/task`, tested with the real services on the RAM adapter (`tests/integration/core/task/support.ts`).

1. a person opens an agent -> `SessionsApiService` (exists) - finds, or makes, the one main conversation of that agent in that workspace (door 1)
2. `AgentLoopService` (exists) - runs the turn of the agent, which calls the tool `task_talk` (door 5)
3. `TaskFlowService` (exists) - checks who may be asked, the circle, the pause (door 2) and the limits of the chain (door 6), and stores one row of kind `talk` (door 3)
4. `AgenticRunService` (exists) - runs the other agent, in the conversation the same pair used before when it is free (door 4)
5. `TaskFlowService` (exists) - reads the end, stores the answer in the thread of the row, and wakes who asked, once, when all it asked ended
6. in a room, step 1 is a message that names agents, and step 5 writes the answer in the room with its author (door 8)
7. out: `UpdateSourceService` (exists) tells the side menu that an agent works, waits, rests or is paused (door 7)

```mermaid
sequenceDiagram
    participant P as Person
    participant S as SessionsApiService
    participant L as AgentLoopService
    participant F as TaskFlowService
    participant R as AgenticRunService
    participant U as UpdateSourceService
    P->>S: 1. opens an agent, writes to it
    S->>L: 2. turn of the agent
    L->>F: 3. task_talk: ask another agent
    F->>R: 4. run, or go on in, the conversation of the pair
    R-->>F: 5. the answer
    F->>L: 5. one wake with all the answers
    F-->>S: 6. in a room: the answer with its author
    F->>U: 7. works, waits, rests, paused
```

### Who owns each decision

| Decision | Owner | What it does here |
| --- | --- | --- |
| what an agent does next, and who is woken | `TaskFlowService` | gains `talk`, `askCode`, `sayInRoom`, `agentResumed`, `conversationClosed`; nobody else starts a talk or wakes a conversation |
| whom an agent may ask | `mayTalk` of `src/backend/core/task/talk.ts` (Teams, slice 12) | learns the conversation with no team, and the setting `talk` gains the value `any` |
| whether an agent may ask for code | `AgentProfileService` keeps `askCode` with the content of the agent; `mayAskCode` of `src/backend/core/task/talk.ts` reads it, called only by `askCode` and `plan` | on for an agent that leads others in a team, off for the others, until the person says otherwise |
| the call of an agent in an ordinary conversation (`consult` of Teams, slice 18) | stays whole with `SubagentService` and the flow, as Teams makes it | nothing of it changes here |
| when a chain stops | `src/backend/core/task/chain.ts`, new, pure functions called only by `talk`, `askCode` and `plan` | counts stored rows; keeps no counter |
| which conversation is the main one | `SessionsApiService.openAgentConversation` | one call at a time for each agent and workspace |
| whether an agent is paused | `AgentProfileService` | the only writer of `AgentProfile.paused` |
| the numbers | the one settings row of the agents plugin | five fields more |
| who is in a room, and who answers when nobody is named | `SessionsApiService.updateRoom`, and the message of the person | `Session.room` |

### Two kinds of conversation

| Conversation | Who talks | How many | In the lists |
| --- | --- | --- | --- |
| main | the person and one agent | one for each agent and workspace | the section "Agents" of the side menu |
| room | the person and several agents | as many as the person makes | the same section |
| work | one agent and another | one for each pair "conversation that asks, agent that answers" and way of asking; one more only while that one is busy | none, as every delegated conversation |

### The two ways to ask

| `mode` of the tool | What the asked agent may do | For what |
| --- | --- | --- |
| `talk` | everything its own profile allows, never wider than who asked; it may ask others | work or an opinion that needs its tools |
| `consult` | read; it changes nothing and asks nobody | a question |

Both are rows of kind `talk`; the second has `answerOnly`. The kind `consult` of Teams is another thing, the call of an agent in an ordinary conversation, and keeps its name and its way.

Neither has a card, a folder, checks, a review or an approval. Work that ends in a branch is a task of kind `code`, always: made by a lead with `task_plan`, or, from a main conversation or a talk, by an agent that has the permission, with `task_code`. It is a card of Teams, with its folder, checks, review and approval; who asked rests until it is merged, refused or cancelled.

### Screens

The rule of every screen is `workdocs/ai/specs/features/teams/SCREENS.md`; each prompt that draws something has its map. The bases:

| Where | Base | What enters, and where |
| --- | --- | --- |
| side menu of the Workspace: section "Agents" | `workspace-light`, the list of sessions with its groups | one more group, after the pinned one; a row with the mark of its state, as "running" is there |
| choosing an agent | `studio-agents`, the library on the left (search, initials, name, line of the role) | the ready menu with its search field |
| what two agents said to each other | `chat-decisions`, the transcript | the window of Teams for the conversation of a card, with the component that reads one |
| the conversation with an agent, and its request to another | `chat-decisions`, the transcript with its tool row | the ready chat; the row of the tool that calls an agent |
| a room | `workspace-light`, where "Harness" and "Browser QA" answer in one transcript, each with its name | the name line the message component already has |
| permission of code | `studio-agents`, the card "Tools & permissions", a row with a switch | one more row of the card that has the approval mode |
| pause | `studio-agents`, the head of the agent with its state | the `...` menu and the state line of the head |

**New components**

| Name | What it draws | Ready ones looked at | Why none serves |
| --- | --- | --- | --- |
| none | - | - | - |

### States of a talk

```mermaid
stateDiagram-v2
    [*] --> todo : asked
    todo --> in_progress : taken by one run
    in_progress --> in_progress : asked others and rests, or tried again
    in_progress --> done : answered, or ended with a reason in place of the answer
    in_progress --> cancelled : stopped
    todo --> done : could not start, with the reason
    todo --> cancelled : stopped
    done --> [*]
    cancelled --> [*]
```

A talk never goes to `in_review` nor to `blocked`: nobody looks at a board for it. Whatever would make a task wait for the person ends a talk with the reason in place of the answer, as Teams does with the call of an agent: who asked reads it and decides, or tells the person.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a row that is no card was of kind `consult` or `list`; now `talk` too. The filters of the board, of the graph and of the counts branch on it |
| domain | `runId` of a task meant "a run of its own"; several talks of one pair now share a run, one after the other. `turn` still tells the ends apart |
| domain | `Session.taskId` meant "the task of the conversation for ever"; now "the present one" |
| stored data | rows of tasks, sessions, agents and settings without the new fields are read with defaults; nothing to migrate |
| readers | the board, the graph and the counts of subtasks leave out `talk`, as they leave out `consult` |
| readers | the paged list of conversations gives main conversations and rooms apart, out of its rows and of its total, as Teams does with the orchestrations |
| readers | `tellNow` may answer `kept`: the agent is paused and is told by itself later. Who called counts it as told, as `pull-request-follow` already does with any answer that is not `held` |
| domain | `moveRequester` moved every open task after a rewind; now the talks are cancelled and only the cards move |
| domain | a round of a goal began at each end of a turn; now not while an agent that the conversation asked can still work |
| readers | the plugin `session-auto-resume` goes on continuing main conversations, and leaves rooms alone |

```mermaid
erDiagram
    AgentProfile ||--o{ Session : "has a main conversation in each workspace"
    Session ||--o{ Task : "asked"
    Task }o--|| Session : "is answered in"
    Task ||--o{ TaskMessage : "keeps the answer"
    Session }o--o{ AgentProfile : "room has members"
```

New: the relations "main conversation" and "room has members"; no table. One-way constraints: one active main conversation for each agent and workspace (door 1).

## Surface

Each route keeps the guards of its controller: with a credential configured and none sent, `401`. A limited remote device reads the list and follows its update item; every other route here gives it `403`.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /agent-conversations` | `workspaceId` | every agent, by name, with its state and its conversation | `200`, `400`, `401`, `404` | person, limited device |
| `POST /agent-conversations` | `agentId`, `workspaceId` | the session | `201`, `400`, `401`, `403`, `404` | person; a wide agent asks the credential or PIN |
| `POST /agents/:id/pause` | `reason?` | the agent | `201`, `400`, `401`, `403`, `404` | person |
| `POST /agents/:id/resume` | - | the agent | `201`, `401`, `403`, `404` | person |
| `POST /rooms` | `workspaceId`, `title?` | the session | `201`, `400`, `401`, `403`, `404` | person |
| `PATCH /rooms/:id` | `add?`, `remove?`, `lead?` | the session | `200`, `400`, `401`, `403`, `404` | person |

`POST /sessions/:id/messages` keeps its shape. In a room it also answers `400` when no agent is named and none is there, `403` when a limited device names an agent that is not in it, and `409` when the agent named is paused.
`GET /sessions/page` answers with page 1 one group more, `agents`: main conversations and rooms, out of `rows` and of `total`.

## Landing

Each slice that makes a door true writes it in `workdocs/ai/specs/STATE.md` with the next free number.

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the marks of a conversation | `Session.agentMain?: boolean`; `Session.room?: { members: string[]; lead?: string }`. A rewind copies both, a fork copies only `room` | an id made from the agent and the workspace - the id of a deleted conversation is closed for good, so the agent could never have another |
| 2. an agent paused | `AgentProfile.paused?: { reason: string; since: number }`, outside the content that is published; `pause(id, reason?)`, `resume(id)`. Only a person writes it: the limit of money of an agent is of `usage-budgets`, which stops its calls and never pauses it | a field of the published content - pausing would show the agent as changed and make versions |
| 3. a talk is a row of the tasks | `TASK_KINDS` gains `talk`; `harness_tasks` gains `answerOnly?: boolean`, `endedBy?: "failed" \| "stopped"`, `chain?: string`, `chainDepth?: number`, `quiet?: boolean` (the person stopped who asked), `doneAt?: number` and `fromDevice?: boolean`; `TaskWaiting.on` gains `paused` | a table of assignments - two owners of what an agent does next |
| 4. one work conversation serves several talks | event `agentic/run-continue` gains `taskId`; `continueRun` takes the task of `source.taskId`, and `Session.taskId` follows it | one conversation for each request - the asked agent would forget what the same one asked a minute before |
| 5. the tools | `task_code` with `title`, `description`, `acceptance?`, `agent?` (absent is the agent that asks); `task_talk` with `agent`, `message`, `mode?: "talk" \| "consult"` (absent `talk`) | a tool for each kind - two descriptions for one act, and more text in every turn |
| 5b. who may ask for code | `AgentProfile.askCode?: boolean`, content that is published, as `approvalMode`; absent is on for an agent with others under it in a team, off for the others | a setting for all agents - the owner decided a permission of the agent |
| 5c. whom an agent may ask | `talk: "under" \| "team" \| "any"`, default `under` | a second setting for the wider reach - two owners of one answer |
| 6. the limits | five numbers of `AgentsSettings`: `chainDepth` 4 (1 to 10), `chainRequests` 24 (1 to 200), `chainTurns` 48 (1 to 500), `chainTotal` 300 (10 to 5,000), `chainFailures` 5 (1 to 50) | constants - what a person may choose is a setting |
| 7. the addresses and the update | the routes of `Surface`; update item `AgentConversations`, id the workspace, which a limited device may follow; `agents` in `SessionListPage` | an item for each agent - a menu with 300 agents would follow 300 items |
| 8. the answer of an agent in a room | a turn in the log of the room: `turn/start` (`turnId` `room-<task id>`, `agentId`), `assistant/message` with `source: { kind: "agent", agentProfileId, name }`, `turn/end` | an event of its own - the chat, the export, the search and the counts would each have to learn it |

- Nothing else in this change is hard to reverse

## Criteria

### S1: the main conversation of an agent (P1)

One agent, one workspace, one conversation that stays.

**Acceptance Criteria**

1. WHEN a person opens an agent in a workspace THEN the system SHALL answer one ordinary conversation of that agent, marked as its main one, and the same one the next time
   - two requests at the same instant → one conversation; the same agent in another workspace → another
2. WHEN the person writes after the agent was changed or published THEN the next turn SHALL run on the agent as it is now, and the approval mode of the conversation SHALL stay the one it has
   - the turn that was running ends with what it began
3. IF the agent has a wider mode than the default and no credential or PIN is given where one is configured THEN the system SHALL answer `401` and make nothing
4. WHEN the main conversation was archived, by the person or by its age, THEN opening the agent SHALL bring it back; WHEN it was deleted THEN opening SHALL make a new one
   - a rewind stays the main one; a fork is an ordinary conversation
5. IF the agent or the workspace does not exist THEN the system SHALL answer `404`; a body without either, `400`
6. IF an agent has an open task or talk THEN deleting it SHALL be refused with `409` and name them; WHEN it is deleted THEN its main conversation SHALL stay to be read, and a message to it SHALL end as a failed turn that says that the agent is gone
79. WHEN a workspace has more conversations than the first page of its list THEN the server SHALL still answer every main conversation of it, apart from the ordinary ones, and SHALL not count them among these
7. WHEN a person asks for the agents of a workspace THEN the system SHALL answer all of them by name, each with `works`, `waits` or `rests`, on what, whether it is paused, and its conversation when there is one
   - 300 agents → one reading of the tasks and one of the sessions, not one for each agent
8. WHEN an agent begins, ends, waits, is paused, renamed, made or deleted THEN a page that follows that workspace SHALL be told, with no reading on a timer
9. WHILE a remote device is limited THEN it SHALL read the list and be told when it changes, and `POST /agent-conversations` SHALL give it `403`
10. WHEN the server stops in the middle of a turn of a main conversation THEN `session-auto-resume` SHALL treat it as any conversation of the person

### S2: the agents in the side menu (P1)

**Acceptance Criteria**

11. WHEN there is an agent THEN the side menu of the Workspace SHALL have the section "Agents", between the pinned conversations and the orchestrations, that folds, with the main conversations of that workspace; with no agent the section SHALL not be there
12. WHEN a person uses "Talk to an agent" in the section, writes part of a name and chooses THEN the system SHALL open that conversation in the Workspace
13. In the menu of one workspace, a main conversation SHALL be in no other group, except in "Pinned" when it is pinned; an archived one SHALL be in no part of the menu, and in the archived list of the settings
14. WHEN the state of an agent changes THEN its row SHALL show it: working, waiting, resting or paused, in words for a screen reader too
15. WHILE the open conversation has an agent THEN the composer SHALL show the model of the agent and SHALL not offer another
16. WHEN the section has more than 5 conversations THEN it SHALL show 5 and "Show more", which shows all
17. WHEN a person uses "Talk" in the menu of an agent, in the settings, THEN the system SHALL open its main conversation in the workspace opened last; with no workspace the action SHALL be off
18. IF the agents cannot be read THEN the menu SHALL say so and offer "Try again", and the conversations already in the section SHALL stay

### S3: an agent active or paused (P1)

**Acceptance Criteria**

19. WHEN a person pauses an agent, with a reason or none THEN the system SHALL keep why and since when, and show it in the head of the agent, in the list of the settings and in the side menu
20. WHILE an agent is paused THEN the program SHALL start nothing on it: a task that is ready stays waiting and says "paused", a talk or a call to it is refused to who asks, a wake waits, a review of it waits, and Start by the person, of a task or of a workflow with that agent, answers `409` with the reason
    - a goal, a schedule or a webhook in a conversation of it → the message stays and no model is called
    - a team run or a test that a person starts with it, by hand → runs
21. WHEN an agent is paused while it works THEN its present turn SHALL end normally and its report count; nothing after it SHALL start
22. WHILE an agent is paused THEN its task SHALL hold back no result of the others; WHEN the agent is resumed THEN each thing that waited for it SHALL start once
    - resumed twice → once; restarted while paused → still waiting, and starts after the resume
23. WHEN a person writes in the main conversation of a paused agent THEN it SHALL answer
24. WHEN an agent is paused or resumed THEN the system SHALL not show it as changed and SHALL make no version
25. WHEN an agent that is paused is paused again THEN the new reason SHALL stay with the first hour; IF the reason is no text, or has more than 500 characters, THEN the system SHALL answer `400` and change nothing

### S4: one agent asks another (P1)

**Acceptance Criteria**

26. WHEN a talk is stored THEN no board, graph, count of subtasks nor usage of finished tasks SHALL show it as a card, and its cost SHALL count in the orchestration it is under
27. WHEN the same conversation asks the same agent again, in the same way THEN the system SHALL go on in the same work conversation
    - that one is busy → another one; the agent was changed since → a new one
28. IF the same conversation asks the same agent the same text while the first is open THEN the system SHALL answer the first and start nothing
29. WHEN every agent a conversation asked has ended THEN the system SHALL wake it once with each answer, up to 4,000 characters, and the way to the rest
    - the asked agent asked others → its answer is the one after its own wake
30. WHILE an agent answers in the way `consult` THEN it SHALL change no file and give work to nobody
31. IF a talk fails 3 times, cannot start, reaches a cap or is cut by a restart twice THEN it SHALL end, and who asked SHALL receive the reason in the same wake; it SHALL never wait for the person on a board
32. WHEN the person stops, archives or deletes the conversation that asked THEN its open talks SHALL be cancelled, and nobody SHALL be woken
81. WHEN the person takes a message back THEN the talks asked after it SHALL be cancelled and wake nobody, and the cards SHALL follow the new conversation; WHILE a lead is archived THEN the end of its tasks SHALL still wake it
33. WHEN the server starts again THEN a talk that was cut SHALL go on once, and an answer already delivered SHALL not be delivered again
34. IF the asked agent has no provider that answers, or no known price THEN the first SHALL end the talk with that reason, and the second SHALL change nothing but the cost shown

### S5: whom an agent may ask (P1)

**Acceptance Criteria**

35. The tool `task_talk` SHALL be offered in a main conversation, in the one of a lead, on a task of a team and in a talk, only while there is somebody to ask; never in an ordinary conversation, in a talk that only answers, or in a review
36. WHERE the setting is "those under it", an agent SHALL ask only the agents under it, in every team it has a place in; WHERE it is "anyone of its team", any agent of those teams, and on a task of a team only that team counts; WHERE it is "any agent", every agent of the library
    - an agent of no team, with one of the first two → only the agents the person named in his last message
37. IF an agent asks itself, or one that waits for its answer, at any distance THEN the system SHALL refuse it and say that the answer returns by itself
    - A asks B, B asks A → refused; A asks B, B asks C, C asks A → refused; two people's conversations of A and B that ask each other → both answered, in other conversations
38. WHEN a person names an agent with `@agent:` in a main conversation or in the one of a lead THEN the agent there SHALL be told to ask it with `task_talk`, whatever the setting says; in an ordinary conversation it stays as today
39. IF the asked agent was deleted, paused or taken out of the team meanwhile THEN the tool SHALL answer the reason, and the turn SHALL go on
40. WHEN an agent runs on a program of this computer THEN it SHALL have `task_talk` by the way Teams gives it the `task_` tools

### S5B: an agent asks for code (P1)

**Acceptance Criteria**

70. WHEN an agent with the permission asks for code, from its main conversation, a talk or a room, THEN the system SHALL make a card of kind `code`, run it with the folder, the checks, the review and the approval of Teams, and let who asked rest until it ends
71. IF the agent has not the permission THEN the system SHALL refuse it with the reason and store nothing; the permission SHALL be on for an agent with others under it in a team and off for the others, until a person changes it in the agent
    - a lead whose permission was taken away → `task_plan` with a subtask of code is refused too
72. WHEN the talk comes from work on a card THEN the new one SHALL be a subtask of that card; else it SHALL be a main task, that goes to the base branch only by the person, or by the reviewer where its team says so
73. WHEN the card is merged, cancelled or blocked THEN who asked SHALL be woken once with its line; IF who asked is gone, or the person stopped it, THEN the card SHALL go on and wake nobody
    - stopped, and the person writes there again → the end of a card still open wakes it
    - a card that waits for its pull request holds back no other answer
74. IF the same conversation asked for the same title and it is open THEN the system SHALL answer that one; a paused agent, a limited device and the limits of the chain SHALL refuse it as they refuse a talk

### S6: a chain ends (P1)

**Acceptance Criteria**

41. IF a request would be deeper than the limit of depth THEN it SHALL be refused with the number
    - with 4: the fourth agent of a line is asked, the fifth is not
42. IF a chain made its limit of requests, or of turns, since a task of it was finished THEN a new request SHALL be refused, and the agent told to give the person what it has and ask whether to go on
43. IF a chain made its limit of turns in all THEN a new request and a new plan SHALL be refused, whatever was finished
44. IF the limit of failures in a row is reached THEN no other request of that chain SHALL start
45. WHEN the person, or a schedule, writes in the conversation where the chain began THEN a new chain SHALL begin, with every count at zero; a wake, a round of a goal and the continuation after a restart SHALL not begin one
46. WHEN a person changes a limit in the settings THEN it SHALL hold for the next request; a value out of its bounds SHALL be refused with `400` and its name
47. The counts SHALL be the same after a restart, and SHALL not go back to zero because a notice was sent or a folder removed
82. WHILE an agent that a conversation asked can still work THEN a goal of that conversation SHALL open no round; WHEN none can work any more THEN it SHALL go on, also when nobody was woken

### S7: what the person sees of a talk (P1)

**Acceptance Criteria**

48. WHEN an agent asks another THEN the conversation SHALL show a row with the name of the asked one and what was asked, and later a notice with the answers
49. WHEN a tool of an agent that was asked waits for an approval THEN the conversation that asked SHALL show the approval with the name of that agent, and its row in the side menu SHALL say that it waits
50. WHILE a talk works THEN the box of the conversation SHALL list it with its time and Stop; Stop SHALL end it: a task or a lead that waits for it is woken and told; a conversation of the person is told in its next wake, and is not started by it
51. WHEN the person uses Stop in a conversation whose turn runs THEN its talks SHALL stop too, and nothing SHALL start it again
52. WHEN a conversation with 200 talks, or one of 5,000 events, is opened THEN each wake SHALL read the rows of its own conversation, never every row of the store

### S7B: opening the conversation between two agents (P1)

**Acceptance Criteria**

75. WHEN a person uses "Open the conversation" in the row of a request to an agent THEN the system SHALL show, in a window, the conversation in which that agent answers, from its beginning, and follow it while it works
76. The same action SHALL be in the row of an agent called in an ordinary conversation, and over the answer of an agent in a room
77. The window SHALL only read: it has no composer, and nothing done in it starts an agent
78. IF the conversation is gone or cannot be read THEN the window SHALL say so and offer "Try again"

### S8: a room, in the server (P2)

**Acceptance Criteria**

53. WHEN a person writes in a room naming agents THEN each one named SHALL answer in the room, in the order of the names, one at a time, and one not yet there SHALL enter it
    - the second reads the answer of the first
54. WHEN nobody is named THEN the one chosen to answer SHALL answer, else the first that entered; IF the room has nobody THEN the message SHALL be refused with `400` and not stored
55. WHEN the answer of an agent names another of the room THEN that one SHALL answer next, inside the limits of the chain; a name that is not in the room, or its own, SHALL call nobody
56. WHEN an agent answers THEN it SHALL receive what was said in the room since its last answer, with who said it, and never the same twice
    - a room of 1,000 messages → its first turn receives the last 40, up to 32,000 characters
57. WHEN two messages of the person arrive while an agent answers THEN both SHALL be in the room in order, and an agent called by both SHALL answer once when its answer already read the two
58. IF an agent of the room fails, has no provider or reaches a cap THEN the room SHALL say so as a failed answer of that agent, and the next one SHALL answer
59. IF the agent named, or the one that answers when nobody is named, is paused THEN the message SHALL be refused with `409` and the reason, and not stored
60. WHEN the person uses Stop in a room THEN the agent that answers SHALL stop and the ones that waited SHALL not begin
61. WHEN the server stops while an agent answers THEN the answer SHALL come after the start, once, in the same turn of the room
62. IF a turn, a goal or a schedule is started on a room itself THEN the system SHALL refuse it with `409` and the reason, and call no model
80. WHILE a remote device is limited THEN its messages in a room SHALL pass, but one that names an agent that is not there SHALL be refused with `403` and not stored, and no answer that comes from it SHALL ask for code
63. WHEN a room is archived, deleted or taken back THEN its open answers SHALL be cancelled; a fork and a rewind of a room SHALL be rooms with the same agents

### S9: a room, on the screen (P2)

**Acceptance Criteria**

64. WHEN a person uses "New room" THEN the system SHALL open an empty room that says to name an agent with `@`
65. WHEN an agent answers THEN its message SHALL have its name; the ones of the person and of every other conversation SHALL stay as they are
66. WHEN a person opens the menu of a room THEN it SHALL offer "Agents in the room", where each can be taken out, and "Who answers", with the present one marked
67. WHILE the open conversation is a room THEN the composer SHALL have no model to choose, and the approval mode SHALL be the ceiling of every agent there
68. IF a message is refused THEN its text SHALL stay in the composer with the reason

### S10: everything together (P1)

**Acceptance Criteria**

69. The documentation, `PARITY.md` and the skills SHALL describe what exists, and the whole suite SHALL pass

## Out of scope

| Excluded | Why |
| --- | --- |
| a monthly limit of money for one agent, and its editor | spec `usage-budgets`, its criterion 8: at the limit the calls of that agent stop; here a talk with it ends with that reason |
| levels of approval that rise from who asks | the owner's source refuses it: an agent never has more than its own profile, nor more than who asked |
| an agent that brings another into a room, or is there without being called | only the person decides who is in a room. Told to the owner |
| a limit of runs at once for one agent | the limit of each request exists (`tasksAtOnce`), one work conversation has one turn at a time, and no harm was shown |
| messages of outside services as a member of a room | left out by the owner in the source |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| the word `consult` | the way of the tool that only answers; the stored kind `consult` of Teams stays the call of an agent in an ordinary conversation | one stored word with two meanings would cost more than one word in two places | n |
| how wide an agent may ask | default "those under it", which is inside the team; "anyone of its team" and "any agent" by the setting | the owner's decisions of 2026-12-28: inside the team, and a value for any agent; the narrower default is the one already delivered | y |
| who leads, for the permission of code | an agent with others under it in a team, the ones in the middle of the tree too | the owner said "on for the lead, off for the others"; the tree of Teams has a lead at each level, and without it a middle agent could not divide work it was given | n |
| who does the code when no agent is named | the one that asks, in the folder of the card | the person who asks an agent for a change wants it done by that agent | n |
| a limited device in a room | refused only when it brings an agent in or when its message leads to code | the coordinator's decision of 2026-12-29: a restriction needs a proven harm, and only these two were shown | n |
| a workflow with a paused agent | refused at the start with `409`; one that began goes on | the pause holds what starts, as Start of a task; a failure in the middle would lose the work of the blocks before | n |
| a goal, a schedule or a webhook that comes while its agent is paused | the message stays, no model is called, and the resume does not start it again | the same as a paused project; ten messages of an hourly schedule would start at once | n |
| an agent in several teams | in its main conversation every team counts; on a task, only the team of the task | the main conversation belongs to no team | n |
| what is progress of a chain | a task that is not a talk reached "done"; an answer alone is not | if an answer counted, two agents that answer each other for ever would never reach a limit | n |
| when a new chain begins | at each message of the person or of a schedule | the person who writes "go on" is the decision to go on | n |
| a turn cut by a restart that had already acted outside | goes on once and is told to look first at what is done, as every task of Teams | the source ends it as failed; one rule for all tasks, and the program cannot know every act outside | n |
| the revision of a main conversation | the published one, else the draft, read again at each message of the person | it lives for months; a frozen one would never follow the agent | n |
| a person writing to a paused agent | it answers | the pause stops what the program starts; the message is an order of the person | n |
| who answers in a room when nobody is named | the one chosen, else the first that entered | no model is called to choose | n |
| agents of a room, one at a time | in the order of the names | each reads the one before; at the same time they would repeat each other | n |
| how a room is made | empty; naming an agent brings it in | no form, and no new window | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the images are the base of what each screen has and where, by `SCREENS.md`; each prompt has the map with its reasons.

## Preconditions and what else is moving

- It starts after slice 8 of `usage-budgets` is approved, and ends before slice 1 of `board-columns`: a talk ends with the reason of the limit of an agent, and it adds a kind of row that every list of the board leaves out, which `board-columns` then changes. The order: `teams`, `pull-request-follow`, `workspace-checks-screen`, `projects-page`, `usage-budgets`, this one, `board-columns`, `workflow-triggers`. In the same worktree, one slice after the other.
- The side menu reads the conversations by page since `0426e63c1` of `refactoring`, which Teams merges before its slice 4B: what is not in the first page is given apart by the server.
- Lines cited in the prompts were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu at `0426e63c1`: a symbol wins over a line, and a symbol that a later slice of Teams makes is named with that slice.
- `ENGINE-IMPACT.md` says what this changes in Teams, slice by slice.
- No browser in these slices, by the owner's decision of 2026-12-28.

## Slices

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 1 | the main conversation, in the server | `usage-budgets` 8; Teams 7, 20 | - | `IMPLEMENTER-PROMPT-1.md` |
| 2 | the agents in the side menu | 1; Teams 7 | - | `IMPLEMENTER-PROMPT-2.md` |
| 3 | an agent active or paused | 2; Teams 5W, 5B, 10, 13, 14, 18, 18B | - | `IMPLEMENTER-PROMPT-3.md` |
| 4 | one agent asks another: the engine | 3; Teams 5, 5W, 5B, 10, 13, 14, 18 | - | `IMPLEMENTER-PROMPT-4.md` |
| 5 | the tool, and whom an agent may ask | 4; Teams 12, 19 | - | `IMPLEMENTER-PROMPT-5.md` |
| 5B | an agent asks for code | 5; Teams 8 to 13; `pull-request-follow` 2 | - | `IMPLEMENTER-PROMPT-5B.md` |
| 6 | a chain ends | 5B; Teams 4B | - | `IMPLEMENTER-PROMPT-6.md` |
| 7 | what the person sees of a talk | 6 | - | `IMPLEMENTER-PROMPT-7.md` |
| 7B | opening the conversation between two agents | 7; Teams 11 | - | `IMPLEMENTER-PROMPT-7B.md` |
| 8 | a room, in the server | 7B | - | `IMPLEMENTER-PROMPT-8.md` |
| 9 | a room, on the screen | 8 | - | `IMPLEMENTER-PROMPT-9.md` |
| 10 | documentation and the whole suite | all | - | `IMPLEMENTER-PROMPT-10.md` |

Each slice leaves the product working: 1 has routes nobody draws yet, 3 a pause that already holds for tasks, 4 an engine that only its tests use, 5 the first request of one agent to another, 8 a room that the routes can use.

## Skills

Of the repository, mandatory: `harness-plugin` with `decorators.md`, `persistence.md` and `updates.md` (every slice with a model, a route or an update); `harness-settings` (6); `harness-ui-components`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells` (2, 3, 5B, 7, 7B, 9). Global: `typescript` (1, 3, 4, 5, 5B, 6, 8), `accessibility-audit` (2, 9), `spec-lean`, `references/build.md`.

## Sources

- the owner's analysis of one engine, 2026-12-28, sections 1 to 5 and 8 - it settles the behaviours: rest, one wake, no circle, the limits, the pause with its reason, the rooms last
- `workdocs/ai/specs/features/teams/plan.md` and `COVERAGE.md`, section 5 - the engine, and the later decisions, which win over the analysis where they differ
- `workdocs/ai/specs/features/teams/SCREENS.md` - the rule of the screens
- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, sections 5.1, 5.6.1, 5.14 and 11.3 - what must not be lost
- `workdocs/ui-ux-proposal/images`: workspace-light, chat-decisions, studio-agents - the base of the screens; the look is the one of the kit, by `SCREENS.md` - non-binding - user: "cor, fonte, tamanho e componentes, pô. Evitar escrever componentes novos."
