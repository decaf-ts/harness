# Implementer, slice 18: an agent called in a conversation rests

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 16, 16B and 17 are approved and merged in your base, and slice 19 is too, or its report ends with `STATUS: BLOCKED` because the program of this computer does not call the tools. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent called from an ordinary conversation no longer holds it: the call answers at once and the answer wakes the conversation.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criterion 101. `src/backend/core/task/TaskFlowService.ts`, `wake.ts`, `teamTurn.ts`.
2. `src/backend/core/tools/builtin/subagent.delegate.tool.ts` (`resolveAgentCall`, `runDelegation`, `definition`), `subagent.tools.ts`, `subagent.shared.ts` (`subagentResultMeta`), and `src/backend/core/subagent/SubagentService.ts`: `start` (304), `cancel`, `isActive`.
6. `tests/integration/server/agent-call.test.ts` and `tests/integration/core/studio/agent-callers.test.ts`: what a called agent promises today.

## An agent called in an ordinary conversation

Only `subagent_spawn` **with an agent** changes. Without one, `subagent_fork`, `subagent_message` and `subagent_interrupt` stay as they are.

**The runner stays.** `SubagentService` goes on opening, running and ending the conversation of the agent, with every rule, refusal, mode, event, limit and hook it has. Nothing goes through `AgenticRunService`. What is new is that nobody holds the turn for it, and that a task of kind `consult` remembers who has to be woken.

1. **`SubagentStartRequest`** gains `onStarted?: (child: { childSessionId: string; depth: number; label: string }) => void`, called by `start` right after the child is in `active` and `notifyChange` was called. Every refusal comes before it, as a rejection.
2. **`TaskFlowDependencies`** gains `consults?: Pick<SubagentService, "spawn" | "cancel" | "isActive">`. `bootstrap.ts` gives it only when `options.listens !== false && includesWebSurface(profile)`, the test this file already has for who can answer a question. A command of one shot, the SDK and ACP end with the turn: the answer would come to nobody, so there the tool waits as today. `TaskFlowService.canConsult(): boolean` says whether it is there.
3. **`TaskFlowService.consult(request, ...args): Promise<{ taskId: string; childSessionId: string; depth: number; label: string }>`**, with the request that `runDelegation` makes today, **without its `signal`**: that signal is of the turn that called, which ends long before the agent. It
   - calls `consults.spawn({ ...request, onStarted })` and turns its end, good or bad, into a value at once (`.then(ok, bad)`), so that no rejection is left alone;
   - waits for the first of the two: `onStarted`, or a rejection, which it throws as it came. A refused call stores no task;
   - stores the task with the new `TaskService.consult({ title: label, description: prompt, agentProfileId, requesterSessionId: parentSessionId, sessionId: childSessionId, holder: childSessionId, workspaceId?, projectId? })`: one write inside `enqueue`, already `in_progress`, with the workspace and the project of the conversation. When the write fails: `consults.cancel(childSessionId)`, and throw. The description is cut at the limit that `create` has;
   - then, and only then, hands the end to `consultEnded` with `void this.follow(...)`, and answers.
4. **`consultEnded(taskId, end)`**, in the queue of the task, only while it is `in_progress`: the row `report`, id `report-<childSessionId>`, author the agent, with the text; then one `settle` with no holder:
   - it answered → `done`, `notice: "due"`; no text → "(the agent wrote nothing)". No status line is read or asked for;
   - it failed → `done`, `notice: "due"`, and the text is `The agent failed: <message>`. It is not tried again: who called decides;
   - it was stopped by a cap of the budget (slice 14) → `done`, `notice: "due"`, and the text is `The agent stopped: <budgetText>`. A task of kind `consult` never becomes `blocked`: it is on no board, so nobody could unblock it. For it the `stopped` of slice 14 calls `consultEnded` with that text in place of its own `settle`. Test: "a consult stopped by a cap answers with the text of the cap and wakes who asked";
   - it was stopped (`cancelled`), by whoever → `cancelled`, `notice: "due"`, with the text "The agent was stopped.".
   Then `wake(requester)`.
5. **The wake** (`wake.ts`) of a conversation with no `orchestration` and no `taskId` is the one of a lead, with four differences:
   - a notice of a `cancelled` consult alone wakes nobody: somebody stopped it, and a conversation that was stopped must not start again by itself. It is settled to `sent` with the next wake;
   - there is no task above: `source: { kind: "consult", taskId: <the first of the message> }`, and neither item 8 (only "the conversation does not exist any more") nor item 9 of slice 5W applies. When its model cannot start, only the message is stored;
   - each entry is `- <agent> [<task id>]:`, a line break, and **the answer itself**, up to 4,000 characters. When it was cut, a last line `The answer goes on: read it with task_read.`;
   - one wake when none of its consults is `in_progress` any more.
6. **`teamTurn.ts`**: in such a conversation every `task_*` tool is still taken out, except `task_read` when it has a consult. `below(sessionId)` answers, for a conversation with no task, the consults whose `requesterSessionId` it is. The conversation of the agent has neither `taskId` nor `orchestration`, so it gets no text and no tool of a team.
7. **Not a card.** `TaskService.list`, `columns` and `graph` leave the kind `consult` out, unless `list` is asked with the new filter `kinds`. `POST /tasks` with a `kind` that is not `work` or `code` is `400`. `start`, `retry`, `approve`, `requestChanges`, `message`, `move`, `stop`, `review` and `note` of a consult are refused with `409` "This is a question to an agent, not a card"; `cancel` calls `consults.cancel(sessionId)`, and its end settles it. `next()` never sees one.
8. **`recover`** (slice 13), before its rules: a consult `in_progress` whose `sessionId` is not `consults.isActive` → `consultEnded` as failed, with "The server stopped while the agent worked". The agent is not started again, and none of the rules looks at a consult. The checks of slice 13B do not either: a consult leaves no note, and the info box shows that it works.
9. **The tool.** `registerSubagentTools` takes one more dependency, `consults?: () => Pick<TaskFlowService, "consult" | "canConsult"> | undefined`, which `base.bundle.ts` gives with `Service.get("harness-task-flow")` inside a `try`, read at each call. With an agent and `canConsult()`: the answer is `{ "asked": "<label>", "taskId": "<id>", "note": "The answer arrives by itself. End your turn, or go on with other work." }`, and `meta` keeps `childSessionId`, `parentSessionId`, `provider: "spawn"`, `depth` and `label`, which the chat reads. Else, the path of today. `definition()` adds, after the list of agents and only when `canConsult()`: `With agent the call answers at once, and the answer of the agent arrives by itself later: end your turn, or go on with other work.`

What needs no change, because the runner is the same: the list of what works in the info box and its Stop, the Stop of the conversation while its turn runs, the archive, the hooks of a subagent, `subagent_list`, and the mode, never wider than the one of who called. While the conversation rests there is no turn to stop: the Stop of the info box ends the agent.

**The chat**: `plugins/chat/src/ui/services/turn-trigger.controller.ts`: `triggerTitleKey("consult")` → `message.trigger.consult`, with the icon of `task`. Texts in `src/frontend/src/assets/i18n`, beside `message.trigger.task`: en "Answer of an agent", pt "Resposta de um agente".

## Tests first

`tests/integration/core/task/task-consult.test.ts` (new; real `TaskService` on RAM, fake `consults` and `agents`): "is on no board"; "two calls make one wake with both answers"; "a long answer is cut and can be read"; "a refused call stores nothing and gives its reason"; "a failure arrives as the answer"; "an agent that was stopped wakes nobody"; "an agent that ends before its task is stored still wakes"; "a consult is not started, approved nor told"; "after a restart the conversation is told once that the server stopped"; "with nobody listening the tool waits, as before".
`tests/integration/server/agent-call.test.ts` (change only this, and list each line in the report): the end of the turn of the caller is no longer the end of the agent. Where a test reads what the agent did after `whenIdle(parent)` or `runTurn(parent, ...)`, it waits first until `ctx.subagents.isActive(<child>)` is false. "an agent named in a message works and answers": the tool result has `asked`, and `AGENT_ANSWER_C38` is in a later `user/message` whose source is `consult`. "two agents asked together run at the same time": the time is counted until both ended. Every other promise stays as it is written.
The same file (add): "an ordinary subagent still answers in the same turn"; "the stop of the conversation stops its agents and nothing starts again".
`plugins/chat/src/ui/services/turn-trigger.controller.spec.ts` (add): "names the answer of an agent".

## Checks

```bash
npm run build
npx vitest run tests/integration/core/task tests/integration/core/studio tests/unit/core/subagent tests/unit/core/subagent-tools tests/integration/core/subagent-tools tests/integration/delegation   # all pass
npx vitest run tests/integration/server/agent-call.test.ts tests/integration/server/workflow-subagent.test.ts tests/integration/server/orchestration-lead.test.ts tests/integration/server/orchestration-board.test.ts   # all pass
npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/own-texts.test.ts   # all pass
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`subagent/`, `task/`); `workdocs/5-HowToUse.md` where the call of an agent is described; `PARITY.md`.

## Refused

- Changing `subagent_fork`, or a `subagent_spawn` with no agent. Running a called agent by anything but `SubagentService`.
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
3. Write `workdocs/ai/reports/REPORT-teams-18.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
