# Implementer, slice 8: a room, in the server

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 6 of this spec is approved and merged in your base (`chain.ts`, `TaskFlowService.chainOf` and `createTalk` exist). Slice 7B is not needed. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A room is one conversation of the person with several agents. The person names who answers; each one answers in turn, reads what was said before, and may call another of the room. The room runs no model of its own: each answer is a talk of the engine that exists.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`, `references/persistence.md` and `references/updates.md`; the global skill `typescript`.

1. `workdocs/ai/specs/features/agents-talk/plan.md`: doors 1 and 8, criteria 53 to 63.
2. `src/backend/core/task/TaskFlowService.ts` (`talk`, `next`, `runStart`, `ended`, `endTalk`, `conversationClosed`, `recover`), `wake.ts`, `chain.ts`.
3. `src/backend/server/services/SessionsApiService.ts`: `sendMessage` (1035), `cancelTurn` (1374), `openAgentConversation`.
4. `src/backend/core/session/SessionLogService.ts`: `beginTurn` (1637), `copyFork` (1308), `append`. `src/backend/core/agent/AgentLoopService.ts`: `runTurn` (756); the shapes of `turn/start` (1148), `step/start` (1155), `assistant/message` (1452 and 1518) and `turn/end` (1702).
5. `src/shared/agents/call-name.ts`: `scanAgentCalls` (104). `src/backend/core/studio/AgentCallService.ts`: `invoke`.
6. `plugins/session-auto-resume/src/services/SessionAutoResumeService.ts`: `scan` (639) as Teams left it; `src/backend/core/schedule/ScheduleService.ts`: `assertTargetKnown` (1179); `src/backend/core/goal/GoalService.ts`: `create` (259).

## Part 1: the mark and the routes

**`src/shared/session/models.ts`**

```ts
/** What makes a conversation a room. */
export interface SessionRoom {
  /** Agents of the room, in the order they entered; up to 12. */
  members: string[];
  /** The one that answers when nobody is named; absent is the first of `members`. */
  lead?: string;
}
```
and on `Session`: `@prop() room?: SessionRoom;`. `CreateSessionInput`, `persistSession` and `UpdateSessionInput` carry it. `copyFork` copies it for a rewind **and** for a fork. A room has no `agentProfileId`, no `taskId`, no `agentMain`.
The paged list gives rooms apart too: in `listPage` the group `agents` of slice 1 takes the sessions with `agentMain` **or** with `room` (`rows.attr("room").exists(true)`), and `rows` and `total` have neither. Its comment in `src/shared/session/page.ts` says both.

**`SessionsApiService`**
- `createRoom(input: { workspaceId: string; title?: string })`: the workspace as in slice 1; `sessions.createSession({ title: input.title ?? ROOM_DEFAULT_TITLE, workspaceId, room: { members: [] }, status: "active" })` and `attachToWorkspace`. The title, 1 to 200 characters after `trim()`, else `400`. `ROOM_DEFAULT_TITLE = "New room"` is in `src/shared/session/models.ts`: a conversation must have a title, and the screen draws its own text for this one.
- `updateRoom(id, patch: { add?: string[]; remove?: string[]; lead?: string | null })`: a session that is no room → `404`; an agent of `add` that does not exist → `404`; more than 12 → `400` `A room has at most 12 agents.`; a `lead` that is not in the room after the change → `400`; an unknown key → `400`. Order: `add`, `remove`, `lead`. Taking out the `lead` clears it. An agent that is answering and is taken out ends its answer, and is called no more.

**`src/backend/server/controllers/rooms.controller.ts`** (new), beside the one of slice 1: `@Post()` and `@Patch(":id")`; a limited device gets `403` in both.

## Part 2: a message in a room

`SessionsApiService.sendMessage`: right after the message is composed and the session is read, `if (session.room)` → `await flow.sayInRoom(...)` and answer the same receipt. The model, the effort and the fast mode of the body are ignored.

**`TaskFlowService.sayInRoom(room: { sessionId: string }, message: LlmMessage & { id: string }, ...args): Promise<void>`**, one at a time for each room (the queue of `talk`, by session id):
1. the agents named: `scanAgentCalls` over the text, each call name once, in the order of the text, resolved by `AgentCallService.resolve`; a name of nobody is left as text;
2. none → `lead`, else the first of `members`; no member → `HarnessError` `400`, name `RoomEmptyError`, `Name an agent with @ to bring it into the room.`;
3. each one: gone → left out, and when no other is left `404` `This agent does not exist any more: <name>`; paused → `409`, name `AgentPausedError`, with the text of `heldByPause`; with the new ones more than 12 → `400`; one that is not in `members`, in a request of a limited device (`currentRequestIsLimitedDevice()`, `src/backend/core/context/device-origin.ts`) → `ComputerOnlyError` `403`, `A device with limited access cannot bring an agent into a room.`. All of it **before** anything is stored. Every other message of such a device passes: it writes to the agents that are there;
4. the ones that are not in the room enter it, in order (`updateSession`);
5. a room whose title is still `ROOM_DEFAULT_TITLE` takes the first 60 characters of the text, in one line;
6. `sessions.append(sessionId, "user/message", message)`: the payload that `AgentLoopService` stores for a message of the person;
7. for each agent `askInRoom(room, agentId, messageId)`.
`AgentCallService.invoke` leaves a conversation with `room` alone, as it leaves the delegated ones.

**`askInRoom`**: `createTalk` with `title` and `description` the text of the message (first 80 characters, and whole), `requesterSessionId` the room, no `parentId`, `chain` and depth by `chainOf` for a message of the person, or the ones of the answer that called it plus one; and a row `status` in its thread, author `program`, `facts: { roomMessage: "<id of the message or of the answer>" }`. The equal request of `talk` (its step 5) is not tested here. `Task` gains `@prop() fromDevice?: boolean;` ("It comes from a message of a limited device"): `createTalk` stores it for a message of such a device, and for each talk that an answer with it calls. The turn of the agent is made by the program, so without it nothing would know. Then `next()`.

**One at a time.** In `next()`, a room is *occupied*, and nothing of it is chosen, while a talk of it is `in_progress` or has a holder, **or while a talk of it has its notice `due`**: its answer is not in the room yet, and the next agent has to read it. After `deliverInRoom` made it `sent`, it calls `next()`. The order is `createdAt`, then the board `order` of the row, which grows with each creation. The priority is the same for all.

## Part 3: what the agent reads

**`src/backend/core/task/room.ts`** (new), pure:

```ts
export interface RoomLine { seq: number; author: string; text: string }
/** Lines of the room: messages of the person and answers of the agents, with who said each. */
export function roomLines(events: readonly SessionEvent[], names: ReadonlyMap<string, string>): RoomLine[]
/** What this agent has not read: after `since`, or the last 40 lines; at most 32,000 characters, the newest kept. */
export function roomFeed(lines: readonly RoomLine[], since: number | undefined): { lines: RoomLine[]; last: number }
/** Agents of the room that a text calls, in order, without its author. */
export function roomCalls(text: string, author: string, members: ReadonlyMap<string, string>): string[]
```
`author` of the person is `Person`. A notice (`source.kind` present and not `agent`) is no line. An answer cut by a stop is a line.

`runStart` for a talk whose requester is a room, in place of the prompt of slice 4:
- `since` is `facts.roomSeq` of the last row `status` that has one, in the thread of the newest earlier talk of this agent in this room that has the same `runId` that will go on; a new conversation → none;
- the feed without the lines of the agent itself; the row `status` of this talk is written with `facts: { roomSeq: last }` before the run starts;
- **nothing new**: the message that opened it has a `seq` that is not above `since` → the talk ends at once, `done`, with no run and nothing in the room: its earlier answer already read it;
- the prompt:
```
You are {name}, in a room with the person{", " + names of the other agents}.
What was said since your last answer:

[{author}]: {text}

Answer in the room. The person and the others read your last message as it is. To call one of them, write its name as {list of @agent:<call name>}; call one only when you need its answer. If you have nothing to add, say so in one short sentence and call nobody.
```
With no other agent the part about calling is left out. When the first lines were cut: `(earlier messages were left out)` before them.
`Session.taskId`, the conversation of the pair, the mode never wider than the room, the folder, the caps, the stall and the three failures are the ones of slice 4. In `teamTurn.ts`, a talk whose requester is a room has no `task_talk`: in a room an agent calls another by its name, before everybody. `task_code` (slice 5B) stays for who has the permission: the card is asked by the room, its end is told in the room as a notice (`user/message`, `source: { kind: "task" }`, the line of the wake), and nobody is started by it. With `fromDevice` on the talk, `teamTurn.ts` does not offer `task_code`, and `askCode` refuses it with `A device with limited access cannot divide or change the work of a team.`; the next message of the person at the computer makes a talk without it, and the tool is there again.

## Part 4: the answer in the room (door 8)

The room shows each answer as a turn of its own log.
- **Begin**, when the run of the talk starts or goes on for the first time: `release = sessions.beginTurn(roomId, controller, <roomMessage>)`; append `turn/start` `{ turnId: "room-<task id>", inputId: <roomMessage>, agentId: <agentProfileId>, sessionId: roomId }` and `step/start` `{ turnId, step: 0, stepId: "room-<task id>:0", agentId, sessionId }`, each only when the log has none with that `turnId`. The abort of the controller calls `closeRoom(roomId, "cancelled")`. The flow keeps `{ taskId, turnId, release }` of the open turn of each room in memory.
- **End**, in place of the wake. The first line of `wake` asks whether the requester is a room, **before** any other test: there is no gate of "all ended", and the test "the requester works" is not asked, for the turn of the room is running while its agent answers. It calls `deliverInRoom(task)` for each row whose notice is `due`, in order, one at a time for each room (the queue of the wake). In the log of the room, each event only when it is not there: `assistant/message` `{ turnId, stepId, message: { id: "room-<task id>-answer", role: "assistant", content: [{ type: "text", text }] }, source: { kind: "agent", agentProfileId, name, taskId }, agentId, sessionId }`, `step/end`, `turn/end` `{ turnId, status: "done", finishReason: "stop" }`; then `release()` and the notice becomes `sent`. The answer goes whole.
  A talk with `endedBy` `failed` → no message, `turn/end` `{ turnId, status: "failed", finishReason: "error", error: { name: "RoomAnswerError", message: "<name>: <why>" } }`; `endedBy` `stopped`, or cancelled → `status: "cancelled"`. `<why>` is the text of its row `end-<task id>`, without `The agent failed: `. A talk that never began, or that had nothing new, writes nothing.
- **Closed from outside**: `closeRoom(roomId, status)`, used by the abort, by Stop, by `conversationClosed` when the conversation is a room (archive, delete), and by `moveRequester` for the room that a rewind leaves (slice 4), which comes before its archive and also between two answers, when no turn is registered: while the server closes (`sessions.isClosing()`: a close aborts every registered turn) it does nothing at all, and `recover` goes on after the start; else it takes the open turn out of memory; cancels every open talk of the room, `silent`; appends `step/end` and `turn/end` `{ turnId, status: "cancelled", finishReason: "aborted" }` when the log has the start and not the end; and calls `release()` **in a `finally`**, since the log of a room that is being deleted refuses the write, which is a `log.debug` and no failure. An end of the run that comes after finds the task `cancelled` and writes nothing. A second call does nothing.
- **Then** `roomCalls(answer, author, members of now)`: for each, `chainStop("talk", depth + 1, ...)`: undefined → `askInRoom`; else one `user/message` in the room, `{ id: "room-<task id>-stop", role: "user", content: <the text of chainStop>, source: { kind: "task" } }`, which the chat draws as a notice. A paused or deleted agent is called by nobody: the same notice with its reason.
- **Restart.** `recover`: an open talk of a room goes on as any other, and its turn in the room is registered again with `beginTurn`; a `due` notice of a room is delivered by `deliverInRoom`, which writes only what is missing. So one turn id has one start, one answer and one end.

## Part 5: a room runs no model of its own

- `AgentLoopService.runTurn`, before it enters the queue: a session with `room` → `HarnessError` `409`, name `RoomTurnError`, `A room answers through its agents: name one with @.`
- `ScheduleService.assertTargetKnown` and `GoalService.create`: the same error for a room.
- `SessionAutoResumeService.scan`: a conversation with `room` is not its work, where Teams leaves out `orchestration` and `taskId`, and in every place that writes a marker.
- `POST /sessions/:id/cancel` of a room aborts the controller, as in any conversation, and so calls `closeRoom`. Between two answers no turn is registered: `cancelTurn` of a session with `room` calls `closeRoom` also then, and answers `cancelled: true` when a talk was open.

## Tests first

`tests/unit/core/task/room.test.ts` (new): "what an agent has not read" (first time, 1,000 lines, 32,000 characters, a cut in the middle of a line never happens: whole lines only); "who a text calls" (its own name, a name twice, one that is not in the room, inside a word); "a notice is no line".
`tests/integration/core/task/task-room.test.ts` (new; real services, a mock model): "each one named answers in turn"; "nobody named"; "one agent calls another", with the end by the depth and the notice; "two messages while one answers"; "one fails and the next answers" (three failures, no provider, cap); "an agent of the room that was deleted" (named: left as text; the one that answers when nobody is named: `404`, 0 events); "a paused agent is refused before the message is stored"; "the stop ends the round" (while one answers, and between two answers), with 1 `turn/end` `cancelled` and `isTurnRunning` false after it; "archived or deleted while one answers: `isTurnRunning` is false and nothing is written after"; "the first answer is in the room before the second agent starts"; "the answer comes after a restart" (stopped before, during and after the answer was stored); "an agent taken out ends its answer and is called no more"; "an agent changed between two messages has a new conversation and reads the last 40 lines"; "the team of an agent does not matter in a room"; "code asked in a room is a card, and its end is a notice".
`tests/integration/server/rooms.test.ts` (new): "every route asks who calls"; "a room runs no model of its own" (turn, goal, schedule); "archive, delete, fork and rewind" (a rewind while one answers and one between two answers: 0 open answers, and nothing is written in the new room by a talk of the old one); "a limited device brings nobody in, and no answer to it asks for code" (`403` and 0 events for a new name; an agent already there answers; its request has no `task_code`, nor has the one of the agent it calls; the same agent has it after a message of the computer); "an attachment of the person reaches the agent" (the feed names it and the agent may read it, by `ToolRegistry` line 860: a delegated conversation reads the ones of the conversation above); "the export of a room has who said what".
`tests/integration/server/session-pages.test.ts` (add): "a room older than the first page is in the list of the agents, and the others do not count it".
`plugins/session-auto-resume/tests/unit/session-auto-resume.service.test.ts` (add): "leaves a room alone".

## Checks

```bash
npm run build && npm --prefix plugins/session-auto-resume run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/server/rooms.test.ts tests/integration/server/session-pages.test.ts tests/integration/server/agent-talk.test.ts tests/integration/server/conversation-delete.test.ts tests/integration/server/goal-http.test.ts plugins/session-auto-resume/tests   # all pass
npx vitest run tests/unit/structure/session-owners.test.ts tests/unit/structure/import-boundaries.test.ts   # all pass
grep -rn "setInterval" src/backend/core/task   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`, `session/`); `plugins/session-auto-resume/README.md`; door 8, and door 1 with the room, to `STATE.md`; `PARITY.md`.

## Refused

- A turn of a model to choose who answers.
- Several agents answering at the same time.
- The messages of the others given to an agent as its own (`assistant`): they come in the text, with their names.
- A second model, table, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A copy of code of another project. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone, so write it in the report and go on. This slice touches the path of the first one: run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-agents-talk-8.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
