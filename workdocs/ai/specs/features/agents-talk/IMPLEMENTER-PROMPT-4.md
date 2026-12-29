# Implementer, slice 4: one agent asks another: the engine

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 3 of this spec is approved and merged in your base, and slices 5, 5W, 5B, 10, 13, 14 and 18 of Teams are in it (`MAX_TASK_PROMPT_CHARS` exists in `src/backend/core/agentic/AgenticRunService.ts`: a request of 20,000 characters and its frame pass). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The flow keeps a request of one agent to another as a row of its own kinds, runs the asked agent in the conversation the two used before, and wakes who asked once with every answer. A talk never waits for a person on a board: it answers or it ends with a reason. No tool and no screen are made here. The call of an agent in an ordinary conversation, that Teams made, does not change.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`, `references/persistence.md` and `references/updates.md`; the global skill `typescript`.

1. `workdocs/ai/specs/features/agents-talk/plan.md`: "The two ways to ask", "States of a talk", doors 3 and 4, criteria 26 to 34. `workdocs/ai/specs/features/agents-talk/ENGINE-IMPACT.md`, the row of slice 18. `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-18.md`, part A: the kind `consult`, its end and its wake.
2. `src/backend/core/task/`: `types.ts`, `TaskService.ts` (`list`, `create`, `plan`, `settle`, `PROGRAM_TRANSITIONS`), `TaskFlowService.ts` whole, `wake.ts`, `teamTurn.ts`.
3. `src/backend/core/agentic/AgenticRunService.ts`: `start` (578), `continueRun` (764), `loadRun`, `viewOfState`.
4. `src/backend/core/tools/builtin/subagent.delegate.tool.ts` and `tests/integration/core/task/task-consult.test.ts` (Teams, slice 18); `src/backend/plugins/builtin/base.bundle.ts`, the policy of the guard with the review (Teams, slice 10) and `archivedSession` (985 to 1125).

## Part 1: the kind (door 3)

**`types.ts`**: `TASK_KINDS` gains `"talk"`: a request of one agent to another, in the way of `task_talk`. `Task` and `TaskView` gain `@prop() answerOnly?: boolean;` ("The asked agent only answers: it changes nothing and asks nobody") and `@prop() endedBy?: "failed" | "stopped";` ("How a talk ended without an answer"); `TaskSettlePatch` takes `endedBy`.
```ts
/** Kinds that are no card: on no board, in no graph nor count, with no folder, check, review nor approval. */
export const OFF_BOARD_KINDS: readonly TaskKind[] = ["consult", "talk", "list"];
```
Teams leaves out `consult` and `list` in several places. Find each with `grep -rnE '"(consult|list)"' src/backend/core/task src/backend/core/board src/backend/server src/shared plugins/board/src plugins/projects/src plugins/agents/src`, and sort each by this rule: a place that is about "not a card" (`columns`, `graph`, `list` with no filter `kinds`, the counts of subtasks and of finished tasks **that a screen shows**, `POST /tasks`, and the refusal of `start`, `retry`, `approve`, `requestChanges`, `message` and `move` with "This is a question to an agent, not a card") asks `OFF_BOARD_KINDS` or takes `talk` too; a place that is about how a `consult` runs, ends or recovers (`TaskFlowService.consult`, `consultEnded`, the first rule of `recover`), or about the rows of a `list`, does not change. List both groups in the report.
**What an agent waits for does see a talk.** Three tests ask for every kind, and never use a list that leaves out `talk`: the end of a run with something open below it (`ended`, item 2 of slice 5W of Teams: the task stays `in_progress`, the agent rests, no status line is read; *below* here is a task whose `parentId` is this one **or** whose `requesterSessionId` is its conversation); the gate of the wake (does something of this requester still move); the end of the main task of a lead (is something below it open). `assertCompletable`, `cancelBelow` and `next()` see it too. A `consult` stays out of the three, as Teams wrote. The cost of a talk counts in the orchestration it is under.

**`TaskFlowService.consult`, `SubagentService` and `subagent_spawn` do not change.** Their tests pass with no line changed.

## Part 2: `talk`

```ts
/** A request of one agent to another. */
export interface TalkRequest {
  agentProfileId: string;
  /** The asked agent only answers. */
  answerOnly?: boolean;
  /** 1 to 20,000 characters: all the asked agent will see. */
  text: string;
  /** Title of the row; absent is the first 80 characters of the text, in one line. */
  label?: string;
}
talk(caller: { sessionId: string }, request: TalkRequest, ...args): Promise<{ taskId: string; existing: boolean }>
```
The name `ask` is taken: `TaskFlowService.ask` of Teams (slice 12) puts a question on a task, and does not change. One at a time for each caller, in a queue by its session id (the same private `serial` the class has, with a map of its own; never inside the queue of a task). In this order; each refusal is a `TaskTransitionError` with the text:
1. the text is empty or too long → "The message must have 1 to 20,000 characters";
2. the conversation does not exist, is being deleted, or `archived(sessionId)` → "This conversation is closed". `archived` is a new dependency of the flow, `(sessionId: string) => boolean | Promise<boolean>`, and `base.bundle.ts` gives it `archivedSession`;
3. the task of the conversation has `answerOnly` → "You were asked a question: answer it, and ask nobody";
4. the agent does not exist → "This agent does not exist any more"; it is paused (`heldByPause`, slice 3) → its text; the project of the conversation starts nothing now (`ProjectService.stopped`, spec `projects-page`) → the text of `ProjectPausedError`. A talk that was stored before the project was paused waits in `todo` and starts when it is resumed, as a task;
5. the same request is open: a row with this `requesterSessionId`, this agent, the same `answerOnly` and an equal `description`, neither `done` nor `cancelled` → answer it with `existing: true`;
6. store the row, by one new method of `TaskService`, `createTalk(input, ...args)`, which takes the fields of the program: `kind: "talk"`, `answerOnly`, `title`, `description` (the text), `agentProfileId`, `requesterSessionId`, `priority: "medium"`, `status: "todo"`, `workspaceId` and `projectId` of the task of the caller, else of its session, `teamId` of the task or of the orchestration of the caller, and `parentId`: the task of the caller, else the open main task of the lead, else none;
7. `next()`, not awaited.
`next()` already starts a task with no need when it has a `requesterSessionId`; the number at once is the one of the team, else `settings().tasksAtOnce`.

## Part 3: one conversation for each pair (door 4)

**`AgenticRunService.continueRun`**: the task of the turn is `input.source.taskId`, no longer the one of the start event. The event `agentic/run-continue` gains `taskId`. When `session.taskId` is another, `sessions.updateSession(id, { taskId })` comes before the turn (`UpdateSessionInput` gains `taskId?: string`, written as `agentRevision`). `loadRun` reads the task from the last continue that has one, else from the start; so does the view. The test of `INVALID_REQUEST` stays: a run with no task in its start event is not continued. The cost of each turn has the task of that turn, by `taskId` of the options, as today.

**`TaskFlowService.runStart`**, for a talk with no `runId`: look for the conversation of the pair before `runs.start`. Among the talks with the same `requesterSessionId`, `agentProfileId` and `answerOnly` that have a `runId`, the newest one for which all this holds: no task with that `runId` is open; its session exists, is not archived and is not being deleted; its `workspaceId` is the one the new run would have; its `agentRevision` is the `revision` of `profiles.runtimeForRun(agentProfileId)`. Found → `runs.continueRun` with the prompt below and `messageId: "task-<id of the new task>-ask"`; none, or `BUSY` → `runs.start`. The choice and the call are inside one queue by `<requesterSessionId>|<agentProfileId>`, so two requests never take the same conversation.
The run works in the folder of **who asked**: `workspaceId` of its session, with `scopeWorkspaceId` (Teams, slice 8) the workspace of the task.

**The prompt**, in place of `promptOf`, with no status line asked. `{from}` is the name of the agent of the conversation that asked, or "The person's conversation" when it has none:
```
{from} asks you:

{text}

Your last message goes to {from} as it is, up to 4,000 characters: put the result first. If you need something from {from}, ask it there; {from} can write to you here again. You do not talk to the person.
```
With `answerOnly` the last paragraph begins with `Answer from what you know or can quickly read. Change nothing and give work to nobody. `

**With `answerOnly` it only reads.** `AgenticRunRequest.role` (Teams, slice 10) gains `"answer"`: `start` selects the preset `read-only` for it as for a review. `TaskFlowService.readsOnly(sessionId)`, which the guard of Teams (slice 10) and the gate of the program of this computer (slice 19) ask, answers true also for the conversation of a talk with `answerOnly`; `isReview` does not change. An agent that goes on in that conversation keeps both, for the preset is stored and the session is the same.

## Part 4: the end of a talk

In `ended`, for a talk, after the row `report` is stored, the waiting messages are told and an agent that asked others rests (items 1 and 2 of slice 5W of Teams), and in place of the status line:
- `done` → `settle` `done`, `holder: null`, `waiting: null`, `notice: "due"`. A text that is empty → `endTalk` with "it wrote nothing";
- `error` → `failed` as always, up to 3 in a row in the same conversation.

**One place where a task waits for the person.** Every `settle` of `TaskFlowService` and of `wake.ts` that gives `status: "blocked"`, or `in_review` with `waiting.who` `"person"`, goes through one private method `park(task, patch, ...args)`. For a talk it does another thing, `endTalk(task, why)`, as Teams ends a `consult` that failed: a row `report`, id `end-<task id>`, author `program`, text `The agent failed: <why>.`; `settle` `done`, `endedBy: "failed"`, `holder: null`, `waiting: null`, `notice: "due"`. `PROGRAM_TRANSITIONS` gains `todo` → `done` for the kind `talk` only. The first place of the pause (slice 3, `next()`) does the same for a talk that did not begin: it ends with that reason, in place of waiting; and so does item 4 of slice 3 for a talk that rests and whose agent is paused when the others it asked have ended. So the third failure, a start that failed, a cap (Teams, slice 14), a second cut by a restart (Teams, slice 13), a pause and "Stopped from its conversation" all end the talk and tell who asked. For any other kind `park` does what was there. `cancel` ordered by a person on a talk: a row `report`, id `end-<task id>`, text `The person stopped this agent.`, `endedBy: "stopped"`, `cancelled`, notice `due`; ordered because the one above ended: `silent`, as in Teams. `stop` (Teams, slice 5B) of a talk is refused with the text of a question to an agent: `cancel` is its stop.

**The wake.** In the message of `wake.ts` a talk has the entry that Teams (slice 18) gives a `consult`, by the same function: `- <agent> [<task id>]:`, a line break and the text of its last row `report`, up to 4,000 characters, and `The answer goes on: read it with task_read.` when it was cut. `task_read` of a talk answers that row whole. A task of another kind keeps its line, and one message may have both.
- Who asked is a lead, or an agent on a task: the rules of slice 5W of Teams, where a talk is one more of what it waits for; `cancelled` wakes it too, or its task would rest for ever.
- Who asked is a main conversation: the rules of item 5 of slice 18 of Teams: one wake when none of what it asked still works, `source: { kind: "consult", taskId }`, and a stop by the person alone wakes nobody: it is told with the next wake.

**Who asked is gone** (criterion 32). `TaskFlowService.conversationClosed(sessionId, ...args)`: cancels, `silent`, each open task of a talk kind with this `requesterSessionId`, and settles its notices to `sent`. Called by: a listener of `SESSION_CHANGE_CHANNEL` (`src/backend/core/events/EventBus.ts`) for the types `removed` (it was archived) and `deleted`; and `SessionsApiService.cancelTurn`, right after `cancelDelegatedTurns`, for a stop. It settles **only the notices of the talks**: the ones of the cards that a lead, or an agent on a task, gave are not touched, and the cards go on.
**After a rewind** the talks do not follow the person: they answer a message that he took back. `moveRequester(from, to)` (Teams, slice 5W) runs before the source is archived, and until now moves every open task. Its first step becomes: each open `talk` of `from` is cancelled, `silent`, and each `due` notice of a talk of `from` becomes `sent`. The cards (`code`, `work`) and their notices move to `to` as Teams wrote it.
**An archived conversation**: `wake` starts nobody when who asked is a main conversation, or a room (it exists from slice 8), and `archived(sessionId)`: the notices become `sent`. A lead and an agent on a task keep the rule of slice 5W of Teams: they are woken also when archived, or the results of their tasks would never be read.
The keeper that Teams gives to `SessionAutoArchiveService` answers `true` also for a conversation that has an open talk it asked.

## Decisions already taken

- A talk is not tried again by itself after it ended: who asked decides.
- The work conversation keeps its own context and is made shorter by the compaction that every conversation has.
- A talk works in the folder of who asked, and nothing holds the others: who asked may go on, and may have asked several. The tool says it to the agent (slice 5). A change that has to be apart is a card, with a folder of its own (slice 5B).

## Tests first

`tests/integration/core/task/task-talk.test.ts` (new; real `TaskService` on RAM and the fake `runs` of `task-flow.test.ts`, which learns to continue for another task): "is on no board and its cost counts"; "the same pair goes on in the same conversation"; "two requests at once take two conversations"; "the same request twice is one"; "one wake with every answer"; "an agent that asked others answers after its own wake"; "an agent on a task of a team asks, ends its turn and rests: no status line is asked, no failure is counted, and its wake has the answer"; "the main task of a lead does not end with a talk open"; "with answerOnly it changes nothing and asks nobody"; "a stop by the person wakes a task and not a main conversation"; "never waits for a person" (a table: third failure, failed start, cap, second cut, paused, empty answer: each `done` with its reason in the wake, 0 rows `blocked`); "who asked is gone" (stop, archive, delete, also while the wake is due); "an archived lead is woken with the end of a task, and its open talks are cancelled"; "a rewind cancels what the source asked, and moves its cards" (0 wakes of the new conversation by a talk of the source, 1 by a card); "goes on once after a restart"; "without a provider and without a price"; "an answer that arrives while who asked works waits for its turn".
`tests/integration/core/studio/task-run.test.ts` (add): "a run goes on for another task, and its cost, its view and its session have that task"; "read again after a restart it has the last task".
`tests/integration/core/task/task-consult.test.ts` and `tests/integration/server/agent-call.test.ts` do not change.

## Checks

```bash
npm run build
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/core/studio tests/integration/server/agent-call.test.ts tests/integration/server/orchestration-lead.test.ts tests/integration/server/orchestration-budget.test.ts   # all pass
git diff --stat <base>..HEAD -- src/backend/core/subagent src/backend/core/tools/builtin tests/integration/core/task/task-consult.test.ts tests/integration/server/agent-call.test.ts   # prints nothing
grep -n 'status: "blocked"' src/backend/core/task/TaskFlowService.ts src/backend/core/task/wake.ts   # only inside calls of park
grep -rn "setInterval" src/backend/core/task   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`, `agentic/`); doors 3 and 4 to `STATE.md`; `PARITY.md`.

## Refused

- A table, a queue in the store or a service of assignments.
- A status line for a talk, or a model called to say whether an answer deserves a wake.
- A folder, a branch, a check or a review for a talk.
- Changing how a `consult` of Teams runs, or giving that word to a talk in the store.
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
3. Write `workdocs/ai/reports/REPORT-agents-talk-4.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
