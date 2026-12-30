# Implementer, slice 12: a question belongs to the task

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 11 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent that needs a decision asks it on its own task. The person, or the agent it names, answers; the answer wakes the one that asked. Nothing else stops.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 76 to 81. `workdocs/ai/specs/features/teams/COVERAGE.md`, section 5, "A question belongs to the task".
2. `src/backend/core/task/`: `types.ts` (`TaskQuestion`), `TaskService.closeQuestion`, `TaskFlowService.ts`, `wake.ts`, `teamTurn.ts`; `src/backend/core/tools/builtin/task.tools.ts`.
3. `src/backend/core/schedule/ScheduleService.ts`: how a persisted time survives a restart; and how `TaskFlowService` is started in `bootstrap.ts`.
4. `plugins/core/src/ui/undrawn/harness-decisions/`: component, README and spec. It is ready; nothing draws it.

## Server

**Two tools**, in `task.tools.ts`. The listener of slice 5 (`teamTurn.ts`) offers `task_ask` in every conversation with a `taskId`, a card with no team included, where `to` is always the person, and to the lead; `task_answer` where `task_plan` or `talk: "team"` is; none in a review.

| Tool | Arguments | Answer |
| --- | --- | --- |
| `task_ask` | `question` (1 to 4,000), `options?: [{ label, consequence?, estimate? }]` (0 to 6), `recommendation?` (one of the labels), `to?` (`person`, or the call name of an agent; absent is who gave the work), `followAfterMinutes?` (5 to 1,440, only with a recommendation) | `{ asked: <id>, to }` |
| `task_answer` | `taskId`, `questionId`, `answer` | `{ answered: true }` |

Descriptions, literal:
- `task_ask`: "Ask for a decision you cannot take. The question stays on your task. After it end your turn with the line STATUS: QUESTION - <the question in a few words>; the answer wakes you. Do what does not need the answer before asking."
- `task_answer`: "Answer the question of an agent. It is woken with your answer."

Who may ask whom, in one function `mayTalk(rules, talk, from, to)` in `src/backend/core/task/talk.ts`: the person, always; who gave the work, always; an agent under it, always; anyone of the team, only with `talk: "team"`; else refused with "You may ask: <names>".

**`TaskFlowService.ask(sessionId, request)`**: only from a conversation with a `taskId`, or from the lead about its main task (none open → refused, "There is no open task to ask about"). `to` absent, in a task with no requester, is the person. Row `question` in the thread (id `question-<uuid>`), `settle` with `status: "in_review"`, `waiting: { on: "person" | "agent", who, why: <first 200 characters>, messageId }`. A task has one open question at a time: a second one is refused with "Your question <id> still waits". The task keeps its holder while the turn goes on. A question gives no `notice`: who must answer is told by the rule below, and by no wake line (it replaces item 4 of "The end of a run" of slice 5).
**The end of the run**: `ended`, before every other step of slice 5: the row `report` is stored and the holder is free; with an open question on the task → nothing else happens, whatever its last line, and the messages that wait go on waiting; with a question that was answered while the agent worked, and whose answer is not in its log → it is told now. `STATUS: QUESTION` with no open question makes one: `to` = who gave the work, with the reason as the text.
**Waking who must answer**: `to` is an agent → that agent is woken by the path of `wake.ts`: the lead, or an agent whose own task, of the same main task, is `in_progress`. At rest it is woken at once; at work, at the end of its turn, before its status line is read, as the messages that wait. The id of the message is `<id of the question>-asked`, with `The agent of "<title>" asks (question <id>): <text>`, the options, and `Answer with task_answer.`. When that agent has no such task, the question goes to who gave the work, and the row says so. When the turn that was woken by the question ends and the question is still open, it goes to the person: `TaskService.redirectQuestion(messageId, to)`, which changes `question.to` only while there is no answer, `waiting: { on: "person", who: "person", ... }` and a `status` row. A question never waits for an agent that already saw it and rests. `to` is the person → nobody is woken.
**`answer(taskId, messageId, { option?, text?, by })`**: at least one of the two; `option` must be a label; `closeQuestion` (`409` for a second one); row `answer`; `settle` back to `in_progress`; `tell` with `Answer to your question "<text>": <answer>`, with the id `<id of the question>-answer`. While the agent still works, nothing is told and the status stays: its end tells it (above). `tell` gains `plain?: true`: the lead receives the text alone, with no `needs more work` around it. By an agent: only the one named; else refused. `task_message` to a task with an open question is refused with `It waits for an answer: use task_answer.`; a message of the person waits for the answer.
**Follow the recommendation**: `followAt` in the row. One timer in the flow, armed for the nearest `followAt` (`setTimeout`, never an interval; `unref`), read again from the thread rows at start; at the time, `answer` with the recommendation, `by: "program"`, and the text of the row says "Nobody answered in time: the recommendation was followed.".
**Cancel** closes the open question with `answer: ""`, `answeredBy: "cancelled"`.

`AgentLoopService` is not touched. The tool `ask_user_question` stays refused in these conversations as today.

**Route**: `POST /tasks/:id/questions/:messageId/answer` `{ option?, text? }`: `201`, `400`, `401`, `404`, `409`. In `device-routes.ts`: allowed, as the answers to the questions of a conversation are. What waits for the person is already in `GET /board`: the tasks with `waiting.on` `person` and `waiting.messageId`.

## Screen

| Part | Component that exists | Inputs and events |
| --- | --- | --- |
| the question, first in the drawer | `ngx-decaf-harness-decisions` (`HarnessDecisionsComponent`, from `@decaf-ts/harness-core/ui`) | `[decisions]`: one `HarnessDecision` made from the row: `kind: "question"`, `options`, `recommendation`, `chosen`, `status: "pending"` or `"answered"`, `decidedBy`, `createdAt`; `(choose)` → the option; `(discuss)` → shows the text box below |
| free answer | `ngx-decaf-label`, `ngx-decaf-text-area`, `ngx-decaf-button` at the right | the text |
| mark on the card | the badge of slice 3 | `harness.board.waiting.person` or `.agent`, with the reason |
| how many wait for me, in the bar of the page | `ngx-decaf-button` with `ngx-decaf-badge` | shows only above 0. The bar reads `HarnessUiApi.board` with the scope of the board (the open orchestration, else the workspace), again at each `BOARD_UPDATES`, and counts the tasks above, in the order of the columns. A click goes to the first card, the next click to the next: `router.navigate([], { queryParams: { task: <id> }, queryParamsHandling: "merge" })` |

The component leaves `undrawn`: move the folder to `plugins/core/src/ui/components/decisions/` with `git mv`, change the export in `public-api.ts`, keep the selector, the class name and the names of the files. Its spec passes unchanged. Two tests name the folder and take the new one: `tests/unit/frontend/harness-ui/moved-folders.json` and `tests/unit/frontend/harness-ui/b1-standards.test.ts` (`B1_FOLDERS`).

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.question.title` | Question | Pergunta |
| `harness.board.question.answer` | Your answer | Sua resposta |
| `harness.board.question.follow` | Without an answer, the recommendation is followed at {time}. | Sem resposta, a recomendação é seguida às {time}. |
| `harness.board.topbar.questions` | {n} waiting for your answer | {n} à espera da sua resposta |

## Tests first

`tests/integration/core/task/task-question.test.ts`: "a question keeps the agent, goes to review and makes no card"; "the answer wakes the same conversation once, and a second answer gets 409"; "a question to an agent wakes it, and only it or the person may answer"; "the setting refuses an agent that is not under it, and lets who gave the work" (both values of `talk`); "after its time the recommendation is followed, also when the server was off at that time" (fake clock); "other tasks go on"; "a status line with no question makes one"; "cancelling closes it"; "an answer that comes while the agent works is told at its end, once"; "an agent woken by a question that does not answer passes it to the person"; "a question to an agent at work waits for its turn"; "the lead receives an answer with no other text"; "a card with no team asks the person".
`tests/integration/server/orchestration-lead.test.ts` (add): the statuses of the route.
`plugins/board/src/ui/components/drawer/drawer.component.spec.ts` (add): "answers with an option"; "answers with a text"; "an answered question is only read".
`plugins/board/src/ui/components/topbar/topbar.component.spec.ts` (add): "counts what waits and goes from one to the next".

The new routes also get their rows in the table "every route of the orchestration asks who calls" of `tests/integration/server/orchestration-lead.test.ts`.

## Checks

```bash
npm --prefix plugins/board run build
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/server/orchestration-lead.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/**/*decisions*.spec.ts'   # all pass
npx vitest run tests/unit/structure tests/unit/frontend/harness-ui   # all pass
grep -rn "setInterval" src/backend/core/task   # prints nothing
grep -rn "undrawn/harness-decisions" src plugins --include=*.ts   # prints nothing
```

## Documentation in the same change

README of the decisions (now drawn), of the drawer and of the topbar; `plugins/core/AGENTS.md` and root `AGENTS.md` where the undrawn components are named; `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A card for a question. Using `blocked` for one.
- Changing the questions and approvals of an ordinary conversation.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. Behaviour worth knowing: the question is a saved card of the thread, says who must answer, and the task stays with the same agent.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-12.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
