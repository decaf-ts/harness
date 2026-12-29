# Implementer, slice 12: a question belongs to the task

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 11 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent that needs a decision asks it on its own task. The person, or the agent it names, answers; the answer wakes the one that asked. Nothing else stops.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 76 to 81, 149, 150 and 193. `workdocs/ai/specs/features/teams/COVERAGE.md`, section 5, "A question belongs to the task".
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
`task_answer` is refused in a turn that a limited device began, as the other tools that change something (slice 5).

Who may ask whom, in one function `mayTalk(rules, talk, from, to)` in `src/backend/core/task/talk.ts`: the person, always; who gave the work, always; an agent under it, always; anyone of the team, only with `talk: "team"`; else refused with "You may ask: <names>".

**`TaskFlowService.ask(sessionId, request)`**: only from a conversation with a `taskId`, or from the lead about its main task (none open → refused, "There is no open task to ask about"). `to` absent, in a task with no requester, is the person. Row `question` in the thread (id `question-<uuid>`), `settle` with `status: "in_review"`, `waiting: { on: "person" | "agent", who, why: <first 200 characters>, messageId }`. A task has one open question at a time: a second one is refused with "Your question <id> still waits". The task keeps its holder while the turn goes on. A question gives no `notice`: who must answer is told by the rule below, and by no wake line (it replaces item 4 of "The end of a run" of slice 5W).
**The end of the run**: `ended`, before every other step of slice 5W: the row `report` is stored and the holder is freed; with an open question on the task → nothing else happens, whatever its last line, and the messages that wait go on waiting; with a question that was answered while the agent worked, and whose answer is not in its log → it is told now. `STATUS: QUESTION` with no open question makes one: `to` = who gave the work, with the reason as the text.
**Waking who must answer**: `to` is an agent → that agent is woken by the path of `wake.ts`: the lead, or an agent whose own task, of the same main task, is `in_progress`. At rest it is woken at once; at work, at the end of its turn, before its status line is read, as the messages that wait. The id of the message is `<id of the question>-asked`, with `The agent of "<title>" asks (question <id>): <text>`, the options, and `Answer with task_answer.`. When that agent has no such task, the question goes to who gave the work, and the row says so. When the turn that was woken by the question ends and the question is still open, it goes to the person: `TaskService.redirectQuestion(messageId, to)`, which changes `question.to` only while there is no answer, `waiting: { on: "person", who: "person", ... }` and a `status` row. A question never waits for an agent that already saw it and rests. `to` is the person → nobody is woken.
**`answer(taskId, messageId, { option?, text?, by })`**: at least one of the two; `option` must be a label; `closeQuestion` (`409` for a second one); row `answer`; `settle` back to `in_progress`; `tell` with `Answer to your question "<text>": <answer>`, with the id `task-message-<id of the row answer>` (slice 5W). **With `stoppedBy: "person"`** (slice 5B): an answer of the person closes the question, clears `stoppedBy`, and is the first thing the agent reads, before what waited, in one turn, as a message of his; an answer of an agent, or of `followAt`, closes the question and stays held, and the task goes on `blocked` with no `messageId`. While the agent still works, nothing is told and the status stays: its end tells it (above). `tell` gains `plain?: true`: the lead receives the text alone, with no `needs more work` around it. By an agent: only the one named; else refused. `task_message` to a task with an open question is refused with `It waits for an answer: use task_answer.`; a message of the person waits for the answer.
**Follow the recommendation**: `followAt` in the row. One timer in the flow, armed for the nearest `followAt` (`setTimeout`, never an interval; `unref`), read again from the thread rows at start; at the time, `answer` with the recommendation, `by: "program"`, and the text of the row says "Nobody answered in time: the recommendation was followed.".
**Cancel** closes the open question with `answer: "Cancelled"`, `answeredBy: "cancelled"`: an empty answer is refused by `closeQuestion`.
**Only an answer, a stop or a cancel takes the mark away**: while a question is open, `task_plan`, `tell`, a new plan (slice 15) and the wake never change the status nor the `waiting` of its task.

`AgentLoopService` is not touched. The tool `ask_user_question` stays refused in these conversations as today.

**Route**: `POST /tasks/:id/questions/:messageId/answer` `{ option?, text? }`: `201`, `400`, `401`, `404`, `409`. In `device-routes.ts`: allowed, as the answers to the questions of a conversation are. What waits for the person is already in `GET /board`: the tasks with `waiting.on` `person` and `waiting.messageId`.

## Screen

The component leaves `undrawn`: move the folder to `plugins/core/src/ui/components/decisions/` with `git mv`, change the export in `public-api.ts`, keep the selector, the class name and the names of the files. Two tests name the folder and take the new one: `tests/unit/frontend/harness-ui/moved-folders.json` and `tests/unit/frontend/harness-ui/b1-standards.test.ts` (`B1_FOLDERS`). The two lines of `src/frontend/src/stories.spec.ts` that name the folder (36 and 102) take the new path.
**It changes in one thing: choosing is not answering.** Today a click on an option gives `choose` at once. Now a click marks it (`aria-checked`, the options are a `radiogroup`), and the main button of the card, last at the right, gives `choose` with the marked one; its text is `harness.chat.decisions.approve` with the label. The two buttons take the props of the kit (`fill="outline" size="small"`, and `color="primary" size="small"` with `data-testid="chat-decision-approve-<id>"`); the slot `button` leaves its theme. The card shows "Decision needed" (`harness.chat.decisions.needed`) in place of the raw `kind` for a question, and its state as text (`harness.chat.decisions.pending`, `answered`). The recommended option is the one marked at first; with no recommendation none is, and the button is off until one is marked. "Discuss" stays before it. The specs of the click change to the two steps; the others pass unchanged.

**How many wait for me** is the third part of the second line of the page: in `OrchestrationTeamModel` (`plugins/board/src/ui/layout/OrchestrationBarModel.ts`), position `right`. `DcfHarnessBoardOrchestrationService` gains `waitingTasks`: it reads `HarnessUiApi.board` with the scope of the board (the open orchestration, else the workspace), again at each `BOARD_UPDATES`, and takes **every** task that waits for the person (`waiting.on` `person`, or `waiting.who` `person`): first the ones with `waiting.messageId`, then the others, each group in the order of the columns. `openNextWaiting()` goes to the first, and the next click to the next: `router.navigate([], { queryParams: { task: <id> }, queryParamsHandling: "merge" })`. `DcfHarnessBoardViewsComponent` goes to the tab of the board when `task` changes.

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/chat-decisions.png` and `mockups/chat-decisions.html`, the card "Decision needed"; `images/board.png` for the drawer that has it.

| Part of the base, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| second line of the page: how many wait | `ngx-decaf-button` | `{ ...harnessSettingsHeading.secondary, label }`, `@uion({ handleClick, render })`; the handler gives the text and turns it off at 0 | position `right` | `harness.board.topbar.waiting`, `waitingNone` | `plugins/usage/src/ui/layout/SettingsLayoutModel.ts`, `UsageHeadingModel.main` |
| the question, in the drawer right after the head, the title and the meta | `ngx-decaf-harness-decisions` (`HarnessDecisionsComponent`, `@decaf-ts/harness-core/ui`) | `[decisions]`: one `HarnessDecision` made from the row: `kind: "question"`, `options`, `recommendation`, `chosen`, `status: "pending"` or `"answered"`, `decidedBy`, `createdAt`; `(choose)`, `(discuss)`; `data-testid="board-question"` | of the component | - | `plugins/core/src/ui/undrawn/harness-decisions/README.md` |
| inside it: head "Decision needed", question, options A, B, C with consequence and estimate, "Recommended", "Discuss", main button | the component draws them | - | of its `theme.ts` | `harness.chat.decisions.*` | its html |
| free answer, after "Discuss" or when there are no options | `ngx-decaf-label` + `ngx-decaf-text-area` + `ngx-decaf-button color="primary" size="small"` in a row `justify-end` | `data-testid="board-question-text"`, `board-question-send` | `drawerSection` | `harness.board.question.answer`, `harness.board.action.send` | the message to the agent, slice 11 |
| when the recommendation is followed | `p` | `data-testid="board-question-follow"` | `drawerText` | `harness.board.question.follow` | the drawer |
| mark on the card | the badge of the state (slice 4C) | - | - | `harness.board.waiting.person` or `.agent`, with the reason | the card |
| in the base, not drawn: the plan as a table and the inspector | the plan is the board and the graph of this page | - | - | - | - |

States: an answer refused (`409`, somebody answered before) → the alert of the page, and the thread is read again; a question answered is drawn `answered`, with no button; while it sends, the main button is `[loading]`.



| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.question.title` | Question | Pergunta |
| `harness.board.question.answer` | Your answer | Sua resposta |
| `harness.board.question.follow` | Without an answer, the recommendation is followed at {time}. | Sem resposta, a recomendação é seguida às {time}. |
| `harness.board.topbar.waiting` | {n} waiting for you | {n} à sua espera |
| `harness.board.topbar.waitingNone` | Nothing waits for you | Nada à sua espera |
| `harness.chat.decisions.approve` (this one and the next three beside `harness.chat.decisions.discuss`, in `src/frontend/src/assets/i18n`) | Approve "{label}" | Aprovar "{label}" |
| `harness.chat.decisions.needed` | Decision needed | Decisão necessária |
| `harness.chat.decisions.pending` | Waiting | Esperando |
| `harness.chat.decisions.answered` | Answered | Respondida |

## Tests first

`tests/integration/core/task/task-question.test.ts`: "a question keeps the agent, goes to review and makes no card"; "the answer wakes the same conversation once, and a second answer gets 409"; "a question to an agent wakes it, and only it or the person may answer"; "the setting refuses an agent that is not under it, and lets who gave the work" (both values of `talk`); "after its time the recommendation is followed, also when the server was off at that time" (fake clock); "other tasks go on"; "a status line with no question makes one"; "cancelling closes it" (the real `TaskService`); "a lead with an open question plans again, and the question is still counted"; "an answer that comes while the agent works is told at its end, once"; "an agent woken by a question that does not answer passes it to the person"; "a question to an agent at work waits for its turn"; "the lead receives an answer with no other text"; "a card with no team asks the person"; "an agent stopped with an open question: the question is still counted, the answer of the person releases it and is read first, and the one of an agent is held".
`tests/integration/server/orchestration-lead.test.ts` (add): the statuses of the route.
`plugins/board/src/ui/components/harness-board-page/harness-board-page.component.spec.ts` (add): "answers with an option"; "answers with a text"; "an answered question is only read".
`plugins/board/src/ui/components/orchestration/views.component.spec.ts` (add): "counts what waits and goes from one to the next"; "counts all that waits for the person, questions first".
`plugins/core/src/ui/components/decisions/harness-decisions.component.spec.ts` (add): "choosing marks, and the main action answers".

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

README of the decisions (now drawn; choosing and answering), of the board page and of the views; `plugins/core/AGENTS.md` and root `AGENTS.md` where the undrawn components are named; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `harness-ui` (the decisions); `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A card for a question. Using `blocked` for one.
- Changing the questions and approvals of an ordinary conversation.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference: this slice has none to take. Behaviour worth knowing: the question is a saved card of the thread, says who must answer, and the task stays with the same agent.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-12.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
