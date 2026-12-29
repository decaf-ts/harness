# Implementer, slice 2: limits of an agent, a run and a task, asking, and the cheaper model

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-1.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person's limits also hold for an agent, for one run and for each task; a limit may ask in place of stopping; and near the limit an agent uses its first reserve.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/usage-budgets/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

## Read first

1. Skills, loaded before the first line of code: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/persistence.md` and `references/updates.md`. `src/backend/core/AGENTS.md`, section "Model decorator rules".
2. `src/backend/server/services/BudgetGate.ts`, `BudgetService.ts`, `src/backend/server/models/budget.model.ts`.
3. `src/backend/core/agent/AgentLoopService.ts`: `PROVIDER_CALL_CHANNEL` and its dispatch in `recordRequestHeader` (slice 14 of `teams`), `effectiveReserves` (1010), `streamWithFallback` (1830) and its call (1407).
4. `src/backend/core/interaction/InteractionService.ts`, `requestApproval` (766) and `ApprovalUnavailableError`.
5. `src/backend/core/ai/models.ts`, `LlmFallbackReason` (204); `src/backend/core/ai/routing/LlmRoutingService.ts`, `recordFallback` (491).
6. `src/backend/core/workflow/executor.ts` (740 to 805) and `WorkflowService.ts`, `execute`; `src/backend/core/cost/CostService.ts`, `priceFor`.
7. `src/shared/remote/device-routes.ts` and `src/backend/core/interaction/device-session-write.ts`: a limited device never answers an approval of a tool that is not an ordinary one.

## What to build

**`BudgetLayer`** gains, all optional: `agentCaps: Record<string, number>` (profile id → amount for a month), `perRun: number`, `perTask: number`, `onCap: "stop" | "ask"`, `askAbove: number` (stored and answered here, used in slice 7), `cheaperAtAlert: boolean`. In `PUT /ai/budget`: a number above 0 stores, `null` takes out, absent keeps; `agentCaps` replaces the whole list, as `providerCaps` does, with every value a number above 0; `onCap` is one of the two; `cheaperAtAlert` a boolean; anything else `400`. The view answers them, and `agentUsage: { agentId, cap, spent, state }[]` in the order of `providerUsage`.

**Which layer holds.** `perRun`, `perTask`, `onCap`, `askAbove`, `cheaperAtAlert`: the one of the project when it has it, else the one of the installation. `agentCaps`: both, the one of the project for the calls of the project, the one of the installation for all.

**`BudgetService.check`**: the scope gains `agentId?` and `runId?`; `BudgetStop.cap` (`src/backend/core/task/budget.ts`) gains `"agent"` and `"run"`. The order: task and the ones above it, run, agent, provider, project, installation. A task with neither `budgetUsd` nor `budgetTokens` takes `perTask`, for itself and what is below it, by the sum slice 14 made (`rowsOfTree`). `BudgetStop` gains `ask: boolean`, from `onCap`, always `false` for a cap written on the task itself.
**`BudgetService.near(scope)`**: `true` when `cheaperAtAlert` holds and the limit of the installation, the project, the provider or the agent of the scope is in `warning`.

**`AgentLoopService`**: the payload of `PROVIDER_CALL_CHANNEL` gains `runId` and `signal?: AbortSignal`, which is `options.signal` of the turn. New channel beside it, `PROVIDER_ROUTE_CHANNEL = "agent/provider-route"`, "dispatched once before the calls of a step; a listener may name the reserve to use", mode `waterfall`, payload `{ sessionId, agentId: agent.id, turnId, runId, provider: primary.provider, model: primary.model, reserves: <effectiveReserves as { provider, model }[]> }`, whose answer may gain `use?: { provider: string; model: string }`, dispatched right before the call of `streamWithFallback`; a failure of it is logged and the step goes on as today. With a `use` that is one of `effectiveReserves` (another is ignored), this step calls `streamWithFallback` with it as primary (`{ provider, model, role: "cheap" }`) and, as reserves, the model of the agent and then the other reserves: a failure of the cheaper one does not end the turn; before it, the first time in each turn, `this.routing?.recordFallback({ requestedRole: "primary", from: primary, to: <it>, reason: "budget", sessionId, agentId: agent.id, at: Date.now() })`. `LlmFallbackReason` gains `"budget"`. `skipSelection` holds as for any reserve. With no `use` nothing changes. The next step asks again.

**`BudgetGate`**, in its listener of `PROVIDER_CALL_CHANNEL`, where `check` answers today:
1. `check(...)` with `agentId` and `runId`. No stop → the call goes on.
2. A stop with `ask`: `requestApproval({ sessionId, toolName: "budget_continue", toolDescription: "Go on over the limit until the end of this turn", arguments: { cap, spent, limit }, reason: <the text of the stop>, signal: payload.signal })`. The `signal` is what ends the question when the person stops the turn. Allowed → the `turnId` goes in a `Set`, taken out when the turn ends (`turn/end` of `SESSION_EVENT_CHANNEL`), and no check of a limit is made for that turn again. Thrown with `payload.signal?.aborted` → the gate throws `LlmServiceError("LLM request was aborted")` and does **not** call `flow.stopped`: it is a stop of the person and not a limit. Denied, or `ApprovalUnavailableError` in any other case → as a stop with no `ask`. A stop with no `ask` is what slice 14 made: `flow.stopped`, then `BudgetReachedError`.
A second listener in the same file, of `PROVIDER_ROUTE_CHANNEL`: `near(...)` → the first of `payload.reserves` that passes the three tests goes on as `next({ ...payload, use })`: `cost.priceFor(provider, model)` is known for it and for the primary, in the same currency; its `inputPerMillion` and `outputPerMillion` are both not above the ones of the primary, and one is below; `check(...)` with the provider of that reserve gives no stop. None passes, or `near` is `false` → `next()`; a failure is `next()`. `registerBudgetGate` gains `cost: Pick<CostService, "priceFor">`.
The question before a run begins (`useBudget`, slice 14) never asks: a limit that asks lets the task start, and its first call asks in its own conversation. A limit of an agent is asked there too, with the agent of the task.
A delegated conversation asks in itself, as any approval of a tool there does.

**The blocks of a workflow that call a model by themselves** do not pass by `PROVIDER_CALL_CHANNEL`, so the same `BudgetService.check` is asked there:
- `WorkflowExecutorOptions` (`src/backend/core/workflow/executor.ts`, 175) gains `beforeCall?(call: { blockId: string; provider: string; model: string; agentId?: string }): Promise<void>`, awaited right before each of the two calls of `stream` (772, inside `execute` of `executeWithFallback`, so for each reserve too; and 800). An `agent` block that goes by `runAgent` (slice 18B of `teams`) calls no `stream` here: the gate sees it.
- `WorkflowService.useCallGate(gate: (call: { runId: string; projectId?: string; blockId: string; provider: string; model: string; agentId?: string }) => Promise<void>): () => void`; `execute` gives `beforeCall` with the `runId` and the `projectId` of the run. The answer takes the gate away.
- `bootstrap.ts` sets it beside `registerBudgetGate` and undoes it at close: `check({ projectId, provider, agentId, runId })`; a stop, also one with `ask`, throws `BudgetReachedError` with the property `noFallback: true`, so that no reserve is tried (`LlmRoutingService.executeWithFallback`, 468), and the block fails with its text. A limit that asks stops here, since a workflow has no conversation to ask in. A failure of the reading is `log.warn`, and the call goes on.

## Tests first

`tests/unit/server/budget-service.test.ts` (add): a table for the six caps, one below and at the limit; "the project comes before the installation for run, task, ask and cheaper"; "a limit of a task written on it comes before the one for each task"; "refuses each bad value with 400 and stores nothing".
`tests/integration/server/budget-limits.test.ts` (new; mock model with a price, booted as `orchestration-budget.test.ts`): "an agent at its limit makes no call in any project, and another goes on"; "a run at its limit stops, and the next message goes on"; "a task with no limit takes the one for each task"; "a task starts under a limit that asks, and its first call asks"; "asks, and allowed goes on until the end of the turn"; "denied, it stops as a limit that stops"; "a stop of the person ends the question and the turn" (the task is not `blocked` by the budget, and no question stays open); "a limited device cannot allow it"; "from the alert on, the first reserve answers and the conversation says it"; "an agent with no reserve goes on with its model"; "a reserve at the limit of its provider is not used"; "a dearer reserve is not used"; "a model block of a workflow makes no call at the limit" (one block with a reserve, one without, and a limit that asks); "at most the calls under way pass the limit" (two conversations at the same time).
`tests/unit/core/agent/cheaper-step.test.ts` (new, made as `turn-stop-decision.test.ts` beside it): "the reserve that is named is used for that step only, and the model of the agent comes after it"; "the call before a provider has the signal of the turn".

## Checks

```bash
npm run build
npx vitest run tests/unit/server/budget-service.test.ts tests/unit/core/agent tests/integration/core/agent tests/integration/core/agentic tests/unit/core/workflow tests/integration/core/workflow tests/integration/server/budget-limits.test.ts tests/integration/server/budget-http.test.ts tests/integration/server/orchestration-budget.test.ts tests/integration/server/ai-providers-routing.test.ts   # all pass
npx vitest run tests/integration/core/studio/agent-callers.test.ts   # three times, three passes
```

## Documentation in the same change

`workdocs/5-HowToUse.md`; `src/backend/core/AGENTS.md`, the two channels before a call and `beforeCall` of a workflow; `PARITY.md`.

## Refused

- A second gate or a second listener for budgets.
- A cheaper model after the limit is reached.
- A limit that is on by default.
- A second model, service, route or setting for something that exists. The owner of each decision is in `plan.md`.
- A connection, an event stream or a timer that asks the server for a state.
- A looser rule or a longer list in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>`, then `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product. The texts in Portuguese are only in the `pt` catalogues.
- One test run at a time. Run only the files named here, not the whole suite.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes; `npx tsc -p tsconfig.json --noEmit` and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` print nothing; `npx eslint <the files you changed>` prints no error.
2. Write `workdocs/ai/reports/REPORT-usage-budgets-2.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
