# Implementer, slice 18: the calls that wait, rest

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 16, 17 and 19 are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent called from an ordinary conversation, from a team run or from a workflow no longer holds the one that called: the call answers at once, and the result wakes it.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 101 to 103. `src/backend/core/task/TaskFlowService.ts`, `wake.ts`, `teamTurn.ts`.
2. `src/backend/core/tools/builtin/subagent.delegate.tool.ts` (from 110: `agentCalls.resolve`, `spawn`) and `src/backend/core/subagent/SubagentService.ts`, `start` (304).
3. `src/backend/core/agentic/AgenticRunService.ts`: `delegate` (1133), `runAgent` (1030); `AgentDelegateTool.ts`; the tests `tests/integration/core/studio/agentic-run.test.ts`, `agentic-run-stop.test.ts`, `agent-callers.test.ts`.
4. `src/backend/core/workflow/executor.ts`: the `agent` block (from 100, and the two calls near 685 and 768).
5. `tests/integration/server/agent-call.test.ts`: what the call of an agent promises today.

## A. An agent called in an ordinary conversation

Only `subagent_spawn` **with an agent** changes. Without one, and `subagent_fork`, stay as they are: they wait, as today.
- New `TaskFlowService.consult(caller: { sessionId, turnId }, request: { agentProfileId, prompt, label }, ...args): Promise<{ taskId: string }>`: a task of kind `consult`, `requesterSessionId`, workspace and project of the conversation; never on the board (`list` and `columns` leave `consult` out unless the filter asks for it); started at once by the ordinary path. No folder, check, review or approval: its report ends it.
- The tool answers `{ "asked": "<agent>", "taskId": "<id>", "note": "The answer arrives by itself. End your turn, or go on with other work." }`. Its description gains that sentence.
- The end: `done`, whatever the status line; a missing status line is not asked for. The wake brings, for a `consult`, **the answer itself** up to 4,000 characters, and after that the first 4,000 and the way to read it (`task_read`, offered in the conversation that has a consult; `teamTurn.ts` lets it pass).
- Several calls in one turn: one wake, when all ended.
- The card of the call in the chat (`tests/integration/server/agent-call.test.ts` and the component that draws it) goes on showing the agent while it works: `SessionInfoService` (`src/backend/core/info/SessionInfoService.ts`, line 165, `runningAgents`) also lists the open consults of the conversation, `kind: "subagent"`, and `stopTask` (line 200) reaches them through the flow when no command and no subagent has that id.
- The stop of the conversation stops its consults, as today it stops its subagents. `SessionLogService.cancelDelegatedTurns` passes over the conversations of tasks (slice 3), so `SessionsApiService`, where it calls that method (about line 1427), also calls the flow: `cancel` for each open `consult` of this conversation, and for no other kind. A consult works while its caller rests, and then there is no turn to stop: the Stop of the background task in the info box (`POST /sessions/:id/tasks/:taskId/stop`) reaches it too.
- An agent under the limits of today (`maxChildren`, one level): the same refusals, with the same texts.

## B. The children of a team run

`AgenticRunService`, runs **without** `taskId`:
- `agent_delegate_*` answers at once (`{ "started": "<label>", "note": "The result arrives by itself. End your turn." }`); the child runs beside.
- `maxConcurrent: 1` goes away; the limits of depth, children, steps and tokens stay, and are checked before a child starts.
- When a turn of a parent ends with children still at work, the parent rests; when all of them ended, one turn of the parent, with one message that has the label and the answer of each (up to 4,000 characters each). The steps of all its turns count together against `maxSteps`.
- The run ends when the root ends a turn with no child at work. `cancel`, the failure of a child (its error is its answer), the stream, the events `agentic/delegate` and `agentic/child-end`, and `loadRun` stay with the same shapes.
- A restart still ends such a run as it does today. It is not a task.

## C. The `agent` block of a workflow

- The block asks for a run with the tools of the agent instead of one call of the model: `runs.start` with `taskId` absent, `rootAgentId`, the prompt of the block and the workspace of the run; it waits for `onRunEnd` as a promise in the program: no model is held.
- `WorkflowExecutor` gets it as an optional function `runAgent?(request): Promise<{ output, usage, sessionId, runId }>`; without it, it does what it does today (the tests of the executor use that).
- A block with a model of its own and no agent stays one call of the model.
- The cost of the block is the sum of the run. The cancel of the workflow cancels the run. A pause works between blocks, as today.
- The mode of the agent is never wider than the one of who started the workflow, by the check that exists (`approve`).

## Tests first

`tests/integration/server/agent-call.test.ts` (change what must change, and only it): the test that expects the answer in the tool now expects "asked", and the answer in the next turn; every other promise stays. List each changed expectation in the report.
`tests/integration/core/task/task-consult.test.ts`: "is on no board"; "two calls make one wake with both answers"; "a long answer is cut and can be read"; "the stop of the conversation stops them"; "an ordinary subagent still answers in the same turn".
`tests/integration/core/studio/agentic-run.test.ts` (add): "two children work at the same time" (both start before one ends), "the parent makes one model call after both ended"; the tests that exist pass, except the one that proves the queue of one, which is replaced by it.
`tests/integration/core/workflow` (add): "the agent of a block uses its tools and the block has its answer"; "cancelling the workflow stops the run".

## Checks

```bash
npm run build
npx vitest run tests/integration/core/task tests/integration/core/studio tests/integration/core/workflow tests/unit/core/workflow tests/unit/core/subagent tests/unit/core/subagent-tools tests/integration/server/agent-call.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts' '../../../plugins/chat/src/ui/**/*.spec.ts'   # all pass
grep -n "maxConcurrent: 1" src/backend/core/agentic/AgenticRunService.ts   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`subagent/`, `agentic/`, `workflow/`); `workdocs/5-HowToUse.md` where the call of an agent is described; `PARITY.md`.

## Refused

- Changing `subagent_fork`, or a `subagent_spawn` with no agent.
- Making a team run or a workflow a card of the board.
- Loosening a test that is not about the wait.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. This slice touches the path of the first one (`AgentLoopService`, the later turns of an agent or `session-auto-resume`): run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-18.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
