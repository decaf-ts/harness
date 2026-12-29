# Implementer, slice 18B: the children of a run at the same time, and the agent of a block

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 18 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The children of a team run work at the same time. The `agent` block of a workflow runs the agent with its tools.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 102, 103 and 198.
3. `src/backend/core/agentic/AgenticRunService.ts`: `start`, `runAgent`, `delegate`; `AgentDelegateTool.ts`; `src/backend/core/tools/ToolRegistry.ts`, `execute` and `ALONGSIDE_LIMIT`: what `runsAlongside` does.
4. `src/backend/core/workflow/executor.ts`, the branch `isLlmBlock(kind)`; `WorkflowService.ts`, `run`, `agentsOf`, `execute`; `models.ts`, `WorkflowRun`.
5. `src/backend/core/studio/AgentProfileService.ts`, `runtimeForRun`: it always answers a `revision`, also for an agent that was never published.
6. `tests/integration/server/agent-call.test.ts` and `tests/integration/core/studio/agent-callers.test.ts`: what a called agent promises today.

## A. The children of a team run

The call of a child is already awaited by the program: while it waits no model is called. What is missing is that two of them work together.
- `AgentDelegateTool`: `override readonly runsAlongside = true;`, and its description says that several calls in one message run at the same time.
- `runAgent`: `toolLimits: { maxConcurrent: 1 }` goes away. The registry then runs together up to four calls of one message (`ALONGSIDE_LIMIT`); the tools that do not declare `runsAlongside` still run one by one.
- `delegate`: `state.childCount += 1` goes right after the three tests of the limits, **before the first `await`**. Today a wait stands between them, and two calls at once would both pass the last place.
- Two children at once may pass the token limit of the run by one call each, because each looks at what was spent before it: accepted, and written in the comment of `BudgetedLlm`.
Nothing else changes: answers, refusals, limits, cancel, stream, events, `loadRun`, and what a restart does. The parent makes one model call after all of them ended, as criterion 102 asks.

## B. The `agent` block of a workflow

**`AgenticRunRequest`** gains, all optional:
```ts
  /** The run is one block of a workflow: no team, no child, no limit of the team run, and its conversation is never listed. */
  block?: { runId: string; blockId: string };
  /** Version of the agent the caller kept; absent is the present one. */
  agentRevision?: number;
  /** Provider and model the caller kept; absent are those of the agent. */
  route?: { provider: string; model: string };
  /** Stops the run. */
  signal?: AbortSignal;
  /** Every piece of the model, as `AgentTurnOptions.onChunk`. */
  onChunk?: LlmChunkHandler;
```
`AgenticRunService`: wherever `start`, `execute` and `runAgent` ask `taskId` to skip the team, the children and the limits, and to give the conversation the origin `agentic`, they ask `taskId || block`. With `agentRevision`, `runtimeOf(rootAgentId, agentRevision)` in place of `runtimeForRun`; with `route`, it replaces the one of the runtime. The options of the turn have `runId: block.runId`, the new `blockId: block.blockId`, and `onChunk`. A `signal` already aborted throws before a conversation is made; later it aborts the controller of the run. `AgentTurnOptions.blockId` goes in the two `assistant/message` payloads beside `taskId`, and `CostService.ingest` reads it, so the cost row has the run and the block as today.

**`WorkflowExecutorOptions`** gains `runAgent?(request: { agent: WorkflowAgentSelection; blockId: string; prompt: string; signal?: AbortSignal; onChunk: LlmChunkHandler }): Promise<{ output: string; usage: LlmUsage; costs: WorkflowCostRowLike[] }>`. A block of kind `agent` with an `agentId` that was resolved, and no `model` of its own, uses it when it is given. Every other block, one with a model of its own included, stays one call of the model, by the code of today.
- the limit of the prompt: the one of a task (`MAX_TASK_PROMPT_CHARS`, slice 5) also with `block`; the output of the block before it has no limit today, so a longer whole keeps its last 400,000 characters.
- `prompt`: the text of the block, interpolated. When that text has none of `{{input}}`, `{{last}}` and `{{lastOutput}}`, an empty line and `lastOutput ?? input` follow. When all of it is empty: `Do your work.`.
- `onChunk` sends `WORKFLOW_CHUNK_EVENT` as today. A reserve that takes over after some text needs `{ nodeId, text: "", restart: true }` before its own: the service sends it when the conversation of the run gets an event `LLM_FALLBACK_EVENT_TYPE` after a piece of text.
- the cost of the block is `addCost` of each of `costs`. The executor never calls `cost.record` for it: the loop recorded each call, and it would count twice.
- the output is the last text of the agent; with none, `lastOutput`, as today.

**`WorkflowService`**
- `agentsOf` uses `runtimeForRun` in place of `runtimeOf`, and `WorkflowAgentSelection` gains `revision?: number`. A run that waited, or that a restart cut, goes on with the agent, the provider and the model it began with: `runAgent` gives them as `agentRevision` and `route`. A row stored before has no `revision` and takes the present one.
- `WorkflowRun` gains `@prop() approved?: boolean` and `@prop() workspaceId?: string`; `RunWorkflowRequest` gains `workspaceId?`. `approved` is `true` when `run` received `approve` and its check passed. `startWorkflowNow` (slice 17) gives the workspace of the card. With none, the project says it (`workspaceIdFor`), and with no project the run has no workspace, as a team run today.
- `execute` gives `runAgent` when `harness-agentic-runs` is there and `overrides` has neither `llm` nor `resolveAgent`. It calls `runs.start({ rootAgentId, prompt, label: "<name of the workflow>: <label of the block, or its id>", workspaceId, projectId, block, agentRevision, route, signal, onChunk, approve, wait: true })`. With `wait: true` the answer is the end of the run: no listener, and nothing to miss when it is short. `approve` is absent for an `approved` run; else `async () => { throw new WorkflowRunError("This agent has a wider mode: start the workflow yourself") }`: until now such an agent had no tools, and now it would work in its mode with nobody asked.
- The view `error` → throw a `WorkflowRunError` with its message, so that the block fails. `cancelled` with the signal of the workflow aborted → throw, and the executor ends the workflow as cancelled, as today; `cancelled` without it → the block fails with "The agent was stopped".
- `costs` are the rows of `harness-cost` with that `runId` and `blockId`. They are there when the run ends: the loop waits for the listener that records them.
- A tool of the agent that asks for approval has no screen here: it waits the time of any approval (five minutes) and is refused to the agent.

**Routes**, `workflows.controller.ts`: `POST /workflows/:id/run`, and `POST /workflows/runs/:runId/resume`, of a workflow with an `agent` block give `403` to a limited device, with the test of `tasks.controller.ts` (`assertTasksComputerOnly`): such a block now runs tools, and a limited device may not start an agent (`POST /agents/runs`).

The pause between blocks, the validation, the versions and the other eight kinds do not change.

## Tests first

`tests/integration/core/studio/agentic-run.test.ts` (add): "two children work at the same time" (both start before one ends), "the parent makes one model call after both ended", "the last place is given to one of two calls at once". The tests that exist pass unchanged. When the answers of the mock, which come in a row, reach the other child, make `runScripted` answer by the persona in the request, and change no expectation.
`tests/integration/core/workflow/workflow-agent-block.test.ts` (new; `describe("workflow agent block")`; boot as `agentic-run.test.ts`): "the agent of a block uses its tools and the block has its answer"; "cancelling the workflow stops the run"; "the cost of a block is counted once"; "a block with an input of 50,000 characters runs"; "the conversation of a block is in no list"; "a wide agent of a run nobody approved does not start"; "a limited device does not start one".
`tests/integration/core/studio/agent-callers.test.ts`: one expectation changes, `expect(calls[0].system).toBe(runtime.systemPrompt)` of the block of the workflow, which becomes `toContain(runtime.persona)`: the agent now has the prompt of a conversation. Everything else there passes unchanged: the reserves in order, the row with `blockId`, the agent kept while a run waits and after a restart, the text shown after a reserve.

## Checks

```bash
npm run build
npx vitest run tests/integration/core/studio tests/integration/core/workflow tests/unit/core/workflow tests/integration/core/task tests/integration/server/agent-call.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts'   # all pass
grep -n 'maxConcurrent: 1' src/backend/core/agentic/AgenticRunService.ts   # prints nothing
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/own-texts.test.ts   # all pass
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`agentic/`, `workflow/`); `workdocs/5-HowToUse.md` where the blocks of a workflow are described; `PARITY.md`.

## Refused

- Making a team run or a workflow a card of the board.
- Loosening a test that is not about the wait.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference: this slice has none to take. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. This slice touches the path of the first one (`AgentLoopService`, the later turns of an agent or `session-auto-resume`): run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-18B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
