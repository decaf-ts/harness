# Implementer, workflow-triggers slice 7B: how a workflow starts, on the page

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 7 of this spec, slice 4 of `board-columns` (`boardColumns`) and slice 7 of `board-columns` (`boardSourceSettings`) are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** In the first block a person chooses how the workflow starts; in the bar he turns it on, sees the next time and why it stopped, and reads what it received.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html`, and `workdocs/ui-ux-proposal/images/studio.png` with `workdocs/ui-ux-proposal/mockups/studio.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `plugins/studio-workflows/src/ui/components/harness-workflow-canvas/` and `harness-block-inspector/` as slice 7 left them.
2. The routes and types of slice 2: `workflowTrigger`, `setWorkflowTrigger`, `workflowTriggers`, `workflowTriggerEvents`; `boardColumns` and `boardSourceSettings` (`board-columns` 4 and 7).
3. `angular-lib/types/decaf-ts-for-angular-cron.d.ts`: `DcfCronBuilderComponent` (`@decaf-ts/for-angular/cron`), inputs `value`, `label`, `describeCron`, `compact`, `disabled`, output `changeEvent`.
4. `plugins/core/src/ui/components/menu/README.md`; `plugins/core/src/ui/api/types.ts` (the types of a workflow); how a page reads again: `HARNESS_PAGE_UPDATES.observe` in the board page.

## Map of the page (`harness-workflow-canvas.component.html`)

| Part of the base | Region | Component and exact props | Style | Text (`harness.workflow.*`) | Drawn today at |
| --- | --- | --- | --- | --- | --- |
| switch of the trigger | bar, right, 2; only when the trigger is not by hand | `ngx-decaf-checkbox [switcher]="true" [checked] [disabled] [label]`, and after it `ngx-decaf-badge size="small"`: `success` on, `light` off, `warning` paused | of the kit | `trigger.on`, `trigger.off`, `trigger.paused` | `plugins/providers/src/ui/components/pane/pane.component.html:29` |
| "Jira ticket moved to In progress" in the first block | canvas, the first block, under its name | text, in `nodeIo` | `theme.nodeIo` | `trigger.says.*` | `harness-workflow-canvas.component.html:170` |

## Map of the first block in the inspector

New inputs of `ngx-decaf-harness-block-inspector`: `columns = input<readonly BoardColumnView[]>([])`, `sources = input<readonly { id: string; title: string }[]>([])`, `trigger = input<WorkflowTriggerView | undefined>(undefined)`, `published = input(false)`.

| Part, in order | Component and exact props | Text (`harness.workflow.*`) |
| --- | --- | --- |
| how it starts | `ngx-decaf-label` + `ngx-decaf-select`, five options | `trigger.kind.label`, `trigger.kind.<manual, schedule, task, ticket, github>` |
| by time | `ngx-decaf-cron-builder [value] [describeCron]="true" [compact]="true" (changeEvent)`; the zone is the one of the browser, said in the help | `trigger.zone` |
| by a card | select of the event; for `moved` a select of the column, required; select of the source with "Any"; `ngx-decaf-input` of the label | `trigger.task.*` |
| by a ticket | select of the source; select of the event; for `moved` `ngx-decaf-input` of the status, empty is any | `trigger.ticket.*` |
| by GitHub | `ngx-decaf-input` of event, action, repository and branch; only the event is required | `trigger.github.*` |
| the sentence | text | `trigger.says.<kind>` with its values |
| next time | text, only by time and on, from `nextAt` | `trigger.next` |
| what keeps it from hearing | `ngx-decaf-alert color="warning" [closable]="false" [message]="trigger.note"` or the text of `paused` | - |
| what it received | `ngx-decaf-button type="button" fill="outline" size="small"`, only with a published version; it opens `ngx-decaf-harness-modal size="large"` with `ngx-decaf-harness-settings-rows [rows] [total] [moreError] (moreEvent)`, one `ngx-decaf-harness-settings-item [literal]="true" [label]="text" [helperText]="why"` for each event, with its outcome in `ngx-decaf-badge size="small"` (`started` `success`, `waiting` `primary`, `skipped` `warning`, `failed` `danger`) and, with a `runId`, a button that opens the run; empty: `ngx-decaf-harness-settings-empty icon="history"` | `trigger.events.*` |
| at once, in one hour | two `ngx-decaf-input type="number"`, saved when left | `trigger.atOnce`, `trigger.perHour`, `trigger.perHourHelp` |
| not published yet | text, when the draft differs from what is published | `trigger.publishFirst` |

Every select, input and label is written as the ones of the inspector today (`harness-block-inspector.component.html:210`), with no new class.

States: a `401` of the switch: the question of today (`approval`), which sends again; `403`: its text in `workflow-alert`; a paused project: the note of the trigger, and its events wait; columns or sources that could not be read: `trigger.listsFailed`, and the fields keep what the document has.

## Build

- The canvas reads `workflowTrigger(id)` of the chosen one, again at each `WORKFLOWS_UPDATES`, and `boardColumns(projectId)` and `boardSourceSettings` when the first block is chosen; a failure of these two leaves the lists empty and says it in the inspector.
- The switch sends `PUT` with `on` and the two numbers, by the flow of approval of `runWorkflow`. It is disabled while the draft was never published. After Publish the trigger is read again.
- A change of the first block writes `trigger` of the block, and only the fields of that kind; `config` stays.
- The sentence of the first block: `trigger.says.manual`, `.schedule`, `.github`; by a card `trigger.says.taskCreated`, `trigger.says.taskMoved`, `trigger.says.taskApproved`; by a ticket `trigger.says.ticketNew`, `trigger.says.ticketMoved` with no status and `trigger.says.ticketMovedTo` with one. Columns or sources that could not be read: `trigger.listsFailed`.
- The switch has the label `trigger.switch`.

| Key (`src/frontend/src/assets/i18n`, under `harness.workflow`, beside the ones of today) | en | pt |
| --- | --- | --- |
| `trigger.on` / `trigger.off` / `trigger.paused` | Starts by itself / Off / Paused | Inicia sozinho / Desligado / Em pausa |
| `trigger.switch` | Start by itself | Iniciar sozinho |
| `trigger.next` | Next: {time} | Próximo: {time} |
| `trigger.events.open` / `trigger.events.title` / `trigger.events.empty` | What it received / What this trigger received / Nothing arrived yet. | O que recebeu / O que este gatilho recebeu / Ainda nada chegou. |
| `trigger.events.started` / `trigger.events.waiting` / `trigger.events.skipped` / `trigger.events.failed` / `trigger.events.run` | started / waiting for room / left out / failed / Open the run | iniciado / à espera de vaga / de fora / falhou / Abrir a execução |
| `trigger.kind.label` | How it starts | Como inicia |
| `trigger.zone` | Time zone: {zone} | Fuso horário: {zone} |
| `trigger.task.event` / `trigger.task.created` / `trigger.task.moved` / `trigger.task.approved` | When a card / is created / enters a column / is approved | Quando um cartão / é criado / entra numa coluna / é aprovado |
| `trigger.task.column` / `trigger.task.source` / `trigger.task.label` / `trigger.any` | Column / Source / Label / Any | Coluna / Origem / Etiqueta / Qualquer |
| `trigger.ticket.source` / `trigger.ticket.event` / `trigger.ticket.new` / `trigger.ticket.moved` / `trigger.ticket.status` | Source / When a ticket / is new / changes its status / New status, empty is any | Origem / Quando um ticket / é novo / muda de estado / Novo estado, vazio é qualquer |
| `trigger.github.event` / `trigger.github.action` / `trigger.github.repository` / `trigger.github.branch` | Event, as GitHub names it / Action / Repository (owner/name) / Branch | Evento, como o GitHub o chama / Ação / Repositório (dono/nome) / Branch |
| `trigger.says.manual` | It starts when you ask, or when a card is given to it. | Inicia quando você pede, ou quando recebe um cartão. |
| `trigger.says.schedule` | It starts by the time above. | Inicia no horário acima. |
| `trigger.says.taskCreated` / `trigger.says.taskMoved` / `trigger.says.taskApproved` | It starts when a card is created. / It starts when a card enters "{column}". / It starts when a card is approved. | Inicia quando um cartão é criado. / Inicia quando um cartão entra em "{column}". / Inicia quando um cartão é aprovado. |
| `trigger.says.ticketNew` / `trigger.says.ticketMoved` / `trigger.says.ticketMovedTo` | It starts with each new ticket of {source}. / It starts when a ticket of {source} changes its status. / It starts when a ticket of {source} moves to "{status}". | Inicia com cada ticket novo do {source}. / Inicia quando um ticket do {source} muda de estado. / Inicia quando um ticket do {source} passa a "{status}". |
| `trigger.says.github` | It starts with "{event}" of GitHub. | Inicia com "{event}" do GitHub. |
| `trigger.atOnce` / `trigger.perHour` | Runs at the same time / Most starts in one hour | Execuções ao mesmo tempo / Máximo de inícios numa hora |
| `trigger.perHourHelp` | Over this it pauses and tells you: it stops a circle. | Acima disto entra em pausa e avisa: evita um círculo. |
| `trigger.publishFirst` | The published version is the one that starts. Publish to use these changes. | A versão publicada é a que inicia. Publique para usar estas alterações. |
| `trigger.listsFailed` | Columns and sources could not be read. | Não foi possível ler as colunas e as origens. |

(Where a row has more than one key, the texts are in the same order. The keys `trigger.kind.<manual, schedule, task, ticket, github>` are of slice 7. The keys stay in the application catalogue because all the ones of this page are there today.)

## Tests first

`harness-workflow-canvas.component.spec.ts` (add): "turns the trigger on and says which version starts"; "a wide agent asks for the credential and the switch goes on after it"; "reads the triggers again when it is told"; "shows what the trigger received, by page, and opens its run"; "says that the project is paused".
`harness-block-inspector.component.spec.ts` (add): "offers the five ways to start and says when" (a table: fields, what is written in the block, the sentence); "keeps the variables of the first block".
`plugins/studio-workflows/src/ui/components/i18n.spec.ts` passes with the new keys.

## Checks

```bash
npm --prefix plugins/studio-workflows run build
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts' 'src/app/guards/*.spec.ts'   # all pass
npx vitest run tests/unit/structure tests/integration/server/workflow-triggers.test.ts   # all pass
git diff <base>..HEAD -- plugins/studio-workflows/src/ui | grep -E '^\+.*<(input|select|textarea|button)[ >]'   # prints nothing
```

## Documentation in the same change

README of the canvas and of the inspector; `plugins/studio-workflows/README.md`; `PARITY.md`.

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

- A new component. A change of the look of the blocks, the wires or the legend.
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-7B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
