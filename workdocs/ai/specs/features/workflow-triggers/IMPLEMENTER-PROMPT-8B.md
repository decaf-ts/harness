# Implementer, workflow-triggers slice 8B: a workflow makes cards

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 8 of this spec is approved and merged in your base, and the block `agent` runs by `runAgent` with `block` in `AgenticRunRequest` (Teams 18B). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent of a workflow writes cards on the board, all or none, each once, waiting there for a person; and a workflow never starts itself by the cards it made.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html` (block "Create board tasks", "Writes prioritized graph to board", "tools: board.write"). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/task/TaskService.ts`: `plan` (Teams 5: one change in the queue, all or none), `say`; `src/backend/core/task/graph.ts`, `findCycle`; `models.ts`, `types.ts`.
2. `src/backend/core/task/teamTurn.ts` and `src/backend/core/tools/builtin/task.tools.ts` (Teams 5): who offers a tool, and how each tool checks who calls. `harness-plugin-sdk/src/shared/agents.ts`, `AGENT_DELEGATION_TOOL_PREFIXES`.
3. `src/backend/core/agentic/AgenticRunService.ts`, `start` with `block`; `src/backend/core/workflow/WorkflowService.ts`, `execute`, where it gives `runAgent` (Teams 18B); `validation.ts`; `types.ts`, `WorkflowBlockResult`.
4. `src/backend/core/workflow/cardEvents.ts` (slice 4), `triggers.ts` and `fire` (slice 2).
5. `plugins/studio-workflows/src/ui/components/harness-block-inspector/`, `block-mix.ts` (`newBlock`), and the menu "+ node" of the canvas (slice 7).

## Why a tool

The tools of a team (`task_plan` and the others) are offered only in a conversation of a team, and `team_task_*` makes rows that are on no board. So today no workflow can make a card. The one that writes is `TaskService`; what happens to the card next is of `TaskFlowService`, as for any card. No other engine.

## Server

**The block.** `config.makesCards: true`, only in a block `agent`; `validation.ts`: in another kind → `cards.place`; with a `model` of its own → `cards.model`, "A block with a model of its own has no tools: take the model away to make cards".

**The run.** `AgenticRunRequest.block` gains `makesCards?: { workflowId: string; name: string; projectId?: string; workspaceId?: string }`, given by `WorkflowService.execute` from the block of that id, with the project of the workflow and the folder of the run. `AgenticRunService` keeps it, while the run is at work, by the `sessionId` of its conversation: `cardMaker(sessionId): { runId: string; blockId: string; workflowId: string; name: string; projectId?: string; workspaceId?: string } | undefined`.

**The tool**, `src/backend/core/tools/builtin/board-task.tool.ts` (new), `board_task_create`, registered beside the tools of the tasks:

| Field of each of `tasks`, 1 to 20 | Rule |
| --- | --- |
| `title` | 1 to 240 characters, each once in the call |
| `description?`, `acceptance?` | as `CreateTaskRequest` |
| `priority?` | `low`, `medium`, `high`, `critical` |
| `agent?` | id or name of a published agent; the card is given to it and does not start |
| `needs?` | positions in this list, from 1; no circle (`findCycle`) |

- Who calls: `cardMaker(sessionId)` answers, else the tool is refused with `Only a block of a workflow that makes cards may use this.`. `AGENT_DELEGATION_TOOL_PREFIXES` gains `"board_task_"`, so no agent has it by its own list and the roster does not show it. `teamTurn.ts` stays the only one that offers these tools: in a conversation with a `cardMaker` it adds this one and the text below; in every other it takes it out.
- A wrong item refuses the whole call, with its position and the reason; nothing is stored. The tool never throws for it.
- It stores by `TaskService.plan`, whose `owner` fields become optional and gain `projectId?`; each item gains `id?`, `status?` and `madeBy?`. With no requester and no parent it looks for no main task and no equal title: an `id` that exists is answered as it is.
- The id is `made-<first 32 hex of sha256("<runId>:<blockId>:<title, trimmed and in lower case>")>`: a new try of the block (slice 9) makes no second card.
- `status: "backlog"`, `source: "local"`, the project and the folder of the run. Nothing starts: `next()` looks only at `todo`, and it is not called. A person moves the card when he wants it done.
- At most 50 cards of one block in one run, counted in the store: over it `This block already made 50 cards.`.
- One row `status` in the thread of each new card, author `program`: `Made by the workflow "<name>"`.
- Answer: `{ "cards": [{ "id", "title" }] }`.

**The text for the agent** (section `harness:board`, as `teamTurn.ts` adds its own):
```text
You may write cards on the board with board_task_create. Give each card everything its agent needs: it sees only its own text. Put all of them in one call, and name in "needs" the ones that must come first. The cards wait on the board: a person decides when each one starts. Do not do the work of a card yourself.
```

**`Task`** gains `@prop() madeBy?: { workflowId: string; runId: string; blockId: string }`; `TaskView` too. The body of `POST /tasks` never passes it.
**A workflow does not start itself.** `cardEvents.ts` puts `madeByWorkflowId` in the event `created` of such a card, `WorkflowEvent` gains the field, and `fire` passes over the workflow of that id, as it does for `cardWorkflowId`. Only `created`: when a person moves the card later, it is a person who acts. Two workflows that make cards for each other end at the limit of the hour.
`WorkflowBlockResult` gains `cards?: { id: string; title: string }[]`, filled by `execute` after the run of the block from the store (`madeBy.runId` and `blockId`), also when the block failed after it made them.

A limited device does not reach this: it may not run nor resume a workflow with an `agent` block (Teams 18B), and a version it published pauses the trigger (slice 2).

## Map of the screen

| Part of the base | Region | Component and exact props | Style | Text (`harness.workflow.*`) | Drawn today at |
| --- | --- | --- | --- | --- | --- |
| block "Create board tasks" in "+ node" | menu of the bar, after `agent` | one more row of the menu of slice 7; it adds `newBlock("agent")` with `label` the text of the row and `config: { makesCards: true }` | of the kit | `toolbar.addCards` | slice 7 |
| "AGENT", "Create board tasks" | canvas | the block `agent`, as it is | as it is | its label | `harness-workflow-canvas.component.html:203` |
| "tools: board.write" | canvas, in `nodeIo`, right, only with `makesCards` | text | `theme.nodeIo` | `stage.makesCards` | `:252` |
| the choice | inspector, block `agent`, after the agent | `ngx-decaf-checkbox [switcher]="true" [checked] [label]`, writes `config.makesCards`; off takes the field away | of the kit | `inspector.makesCards`, `inspector.makesCardsHelp` | switch of the trigger, slice 7B |
| what it made | detail of the run, under the output of the block | one `ngx-decaf-button type="button" fill="clear" size="small"` for each card, that goes to `/orchestration?task=<id>`; more than 10 → the first 10 and `run.moreCards` | of the kit | `run.cards`, `run.moreCards` | `:626` |

States: the board plugin off: the cards are made all the same and their buttons are not drawn, by `isPluginActive("board")`; a problem of the validation is in the list of today.

| Key (application catalogue, under `harness.workflow`) | en | pt |
| --- | --- | --- |
| `toolbar.addCards` | Create board tasks | Criar tarefas no quadro |
| `stage.makesCards` | writes on the board | escreve no quadro |
| `inspector.makesCards` | It may make cards on the board | Pode criar cartões no quadro |
| `inspector.makesCardsHelp` | They wait in the first column until you move them. | Esperam na primeira coluna até você os mover. |
| `run.cards` / `run.moreCards` | Cards it made / and {n} more | Cartões que criou / e mais {n} |

## Tests first

`tests/integration/core/workflow/workflow-cards.test.ts` (new; boot as `workflow-agent-block.test.ts`, a model that calls the tool): "a block makes its cards, all or none" (needs, agent, criteria, project; one wrong item of three makes 0); "a new try makes no second card"; "the cards wait and nothing starts"; "only a block that makes cards has the tool" (a conversation, a team, a block without it: not offered, and refused when it is called by its name); "a workflow that hears new cards does not start itself, and another one does"; "at most 50 cards of one block".
`tests/unit/core/workflow/validation.test.ts` (add): `cards.place`, `cards.model`.
The tests of `TaskService.plan` and of the turns of a team pass unchanged.
`harness-workflow-canvas.component.spec.ts` (add): "adds a block that makes cards, and leads to the cards it made". `harness-block-inspector.component.spec.ts` (add): "lets an agent make cards".

## Checks

```bash
npm run build && npm --prefix harness-plugin-sdk run build && npm --prefix plugins/studio-workflows run build
npx vitest run tests/integration/core/workflow tests/unit/core/workflow tests/integration/core/task tests/integration/core/studio tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'   # all pass
git grep -n "new Task(" -- src/backend   # only in TaskService.ts
```

## Documentation in the same change

README of the inspector and of the canvas; `plugins/studio-workflows/README.md`; `src/backend/core/AGENTS.md` (`task/`, `workflow/`); door 8 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **No new component**, except one this page names as new. The order is: use the ready one as it is; give it the content or the input it takes; add an input to it, in the plugin that owns it. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens. No colour literal, no size by hand, no `style`, no `styles:`, no semantic class. The dark pair is in the same class string. A button you add takes `fill`, `color` and `size`, never `[unstyled]`; a select or an input takes no `className` of look.
- Action buttons are aligned to the RIGHT, the main one last. In a window: `<div dcfModalFooter>`, with no class of its own.
- Text contrast of 4.5:1 or more in light and dark; everything works by keyboard; it holds at 390 px, where the parts of a row wrap.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- A card that starts because a workflow made it. A second place that stores a task.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/workflow-triggers/plan.md`, "Who owns each decision".
- A connection, an event stream or a timer in the page that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call a real Jira or GitHub: the tests give a client of their own.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A model that no generated route may reach is `false` in `resolveHarnessControllerExposure` and is in the two lists of models of `src/backend/server/module.ts`, as `TaskMessage`, and has `expose("never")(<Model>)` in the controller that serves it.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-8B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
