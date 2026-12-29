# Implementer, workflow-triggers slice 13: a gate with a time and more than one approval

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 12 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A gate says until when it waits and what happens then, and how many approvals it needs; the person sees what is left and what is missing.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html` ("Approval gate, blocks until decision", "SLA 4h", "2 approvers") and `workdocs/ui-ux-proposal/images/studio.png` with `workdocs/ui-ux-proposal/mockups/studio.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/workflow/`: the kind `human` in `executor.ts`, `resume` and `pendingNodeIds` (slice 11), `types.ts`, `models.ts`.
2. The target `workflow` of slice 3: `src/backend/core/schedule/types.ts`, `ScheduleService.ts` (`normalizeTarget`, `completeDelivery`, `useWorkflows`), `tools.ts`; `WorkflowTriggerService.followSchedule`.
3. Who a request comes from: `remoteVisitorOf` (`@decaf-ts/harness-plugin-sdk/shared`), as `src/backend/server/updates/UpdatesController.ts` uses it; the name of a device in `src/backend/server/controllers/interactions.controller.ts`, `via: "device"`.
4. `plugins/inbox/src/services/InboxProjectionService.ts`, `draftFromWorkflowRun`.

## Server

`config` of a block `human`, read by `gateOf(block)` in `src/backend/core/workflow/limits.ts`; a value out of its range → `limits.<field>`:

| Field | Range | Absent |
| --- | --- | --- |
| `deadlineHours` | 0.1 to 720 | waits with no limit |
| `onDeadline` | `remind`, `reject` | `remind` |
| `approvals` | 1 to 5 | 1 |

There is no "approve by itself": a gate that opens with nobody is not a gate.

**What is stored.** `WorkflowRunState.gates?: Record<string, { since: number; due?: number; late?: boolean; approvals: { by: string; name: string; at: number }[] }>`, by block. `since` is the time the gate began to wait; a restart does not change it. `WorkflowRunView.gates` gives, for each gate that waits, `{ nodeId, since, due?, late?, approvals: { name, at }[], needed }`.

**Approvals.** `ResumeWorkflowRunRequest` in the service gains `by?: { id: string; name: string }`, given by the controller and never by the body: no visitor → `{ id: "computer", name: "This computer" }`; a visitor → the id and the name of its device. In `resume`, for a decision that approves: it is added once for each `by.id`; fewer than `approvals` → it is stored through `updateIfVersion`, `WORKFLOW_GATE_EVENT` goes out again with `approvals` and `needed`, the gate goes on waiting and the answer is the run. Enough → as today. The same `by` twice → `409` "This device already approved". A decision that refuses ends the gate at once, whoever gives it. Two at the same time: one after the other, by the version of the row; none is lost.
**One writer.** While the run is live here, the loop is the only one that writes its row: `resume` gives a partial approval to it by `answers` (slice 11), `gateDue` gives it `late` or the refusal by the same door, and the loop adds them to `state.gates` and stores. `onAnswer` gains a third argument, `{ by?, late? }`. `updateIfVersion` is only for a run that is not live. The loop ended in that instant → the path of a run that is not live, with the row read again.
A gate with 2 or more needs another device of the person, admitted in the remote control: the program has one person and no accounts. `validation.ts` cannot know it: the route `POST /workflows/:id/publish` does not refuse, and the inspector says it.

**The time.** One owner of the clock: `ScheduleTarget` gains `{ kind: "gate"; runId: string; nodeId: string }`, treated as `workflow` everywhere slice 3 treats it: no conversation, not in the tools, not in the lists. The row is `gate-<runId>-<first 8 hex of sha256(nodeId)>`, of one instant, made when a gate with a time begins to wait and deleted when it is answered, or when its run ends, is cancelled, or its workflow is deleted (that ends it as a cancel does today). The runner of `useWorkflows` gains `gateDue({ runId, nodeId, occurrenceAt })` → `WorkflowService.gateDue`:
- the gate does not wait any more → nothing;
- `remind` → `late: true`, and the event `workflow/gate-late` `{ nodeId, label, since }` once. It goes on waiting;
- `reject` → the decision `reject` with the reason `Nobody answered in <n> hours`: the gate fails as `failed` when the block has a route `failed` (the edge of slice 9, accepted now also from `human`, only for this case), else the run is `blocked` with that text.
A time that passed with the server off is delivered at the start, once, as every schedule. A paused run: the clock goes on, and the gate is late when it goes on.

**The inbox** turns `workflow/gate-late` into an item: title `Workflow gate waiting`, body the label, `severity: "warning"`, `category: "workflow"`, `refId` the run; the end of the run resolves it as today.

## Map of the screen

| Part of the base | Region | Component and exact props | Style | Text (`harness.workflow.*`) | Drawn today at |
| --- | --- | --- | --- | --- | --- |
| "SLA 4h" on the block | canvas, block `human`, in `nodeIo`, left | text | `theme.nodeIo` | `stage.deadline` | `harness-workflow-canvas.component.html:252` |
| "2 approvers" on the block | the same, right, only with 2 or more | text | the same | `stage.approvals` | the same |
| "blocks until decision" | the inspector, under the options | text in the slot `empty` | as it is | `inspector.gate.help` | `harness-block-inspector.component.html:6` |
| the two values, set | inspector, block `human`, after the options | `ngx-decaf-label` + `ngx-decaf-input type="number"` for hours and for approvals; between them `ngx-decaf-select` with the two ends, only with hours | as the ones beside it | `inspector.gate.*`; `inspector.gate.approvalsHelp` under the approvals, with 2 or more | `:106`, `:210` |
| what is left | detail of the run, group of the gate | `ngx-decaf-badge size="small"`: `light` with the time left, `warning` when late; after it, with 2 or more, the names that approved and the number needed | of the kit | `run.gateDue`, `run.gateLate`, `run.gateApprovals` | `harness-workflow-canvas.component.html:521` |
| already approved here | the same | the button of approval `[disabled]="true"`, with the reason beside it | as it is | `run.gateMine` | the same |

`WorkflowRunView.gates[].mine: boolean` says whether who asks already approved; the page never compares ids. The time left is written when the run is read and at each event of the run, with no timer.
States: a `409` shows its reason in `workflow-alert`, and the run is read again; a run with a gate that needs a device nobody has shows the numbers and the way out: Cancel.

| Key (application catalogue, under `harness.workflow`) | en | pt |
| --- | --- | --- |
| `stage.deadline` / `stage.approvals` | within {n} h / {n} approvals | em {n} h / {n} aprovações |
| `inspector.gate.help` | The run waits here until somebody decides. | A execução espera aqui até alguém decidir. |
| `inspector.gate.deadline` | Hours to answer, empty is no limit | Horas para responder, vazio é sem limite |
| `inspector.gate.onDeadline` / `inspector.gate.remind` / `inspector.gate.reject` | When the time passes / Remind me and go on waiting / Refuse | Quando o tempo passa / Lembrar-me e continuar à espera / Recusar |
| `inspector.gate.approvals` | Approvals needed | Aprovações necessárias |
| `inspector.gate.approvalsHelp` | Each one from another device: this computer and the devices of the remote control. | Cada uma de outro dispositivo: este computador e os dispositivos do controlo remoto. |
| `run.gateDue` / `run.gateLate` | {time} left / late since {time} | faltam {time} / atrasado desde {time} |
| `run.gateApprovals` | {done} of {needed} approved: {names} | {done} de {needed} aprovaram: {names} |
| `run.gateMine` | You approved here. Approve on another device too. | Já aprovou aqui. Aprove também noutro dispositivo. |

## Tests first

`tests/integration/core/workflow/workflow-gate.test.ts` (new; fake clock; file adapter and a new service for the restart): "a late gate reminds once and goes on waiting"; "a late gate refuses, by its route or ending the run"; "the time is kept over a restart and delivered once"; "an answered or cancelled gate leaves no schedule"; "it opens with the number of approvals, each from another place"; "two approvals at the same time are both counted"; "an approval given while another path works is still there after that path ends"; "one refusal is enough".
`tests/integration/server/workflow-triggers.test.ts` (add): "the approval has who gave it, and the body cannot say it", with a request of the computer and one of a device.
`tests/unit/core/workflow/validation.test.ts` (add): the ranges, the edge `failed` of a gate. The tests of `tests/integration/core/schedule` pass unchanged. A test of the inbox plugin: `workflow/gate-late` is one item.
`harness-block-inspector.component.spec.ts` (add): "writes the time and the approvals of a gate". `harness-workflow-canvas.component.spec.ts` (add): "says what is left, who approved and what is missing".

## Checks

```bash
npm --prefix plugins/studio-workflows run build && npm --prefix plugins/inbox run build
npx vitest run tests/unit/core/workflow tests/integration/core/workflow tests/unit/core/schedule tests/integration/core/schedule plugins/inbox/tests tests/integration/server/workflow-triggers.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'   # all pass
grep -rn "setInterval\|setTimeout" src/backend/core/workflow/WorkflowService.ts   # prints what it printed at <base>
```

## Documentation in the same change

README of the inspector and of the canvas; `plugins/studio-workflows/README.md`; `src/backend/core/AGENTS.md`; doors 5 and 6 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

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

- A gate that approves by itself. Who approved, taken from the body of a request.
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-13.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
