# Implementer, slice 13B: notes, checks of the program, and the model in use

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 13 is approved and merged in your base. `workdocs/ai/reports/TEAMS-CODE-MAP.md` is there. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The card says what the agent did last and how long ago, whether a command runs or it is silent, and which model really works. The program sees all of it with no call of a model. The lead looks only when its team asks for it, and only when there is something new.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S13B.
2. `workdocs/ai/specs/features/teams/plan.md`: criteria 152 to 161, door 12.
3. `src/backend/core/task/`: `TaskFlowService.ts` (the map of part 3 of slice 13, `activityOf`, `configure`, `recover`), `wake.ts`, `teamTurn.ts`, `teamText.ts`, `TaskService.ts` (`onChange`, `say`); `src/backend/core/tools/builtin/task.tools.ts`.
4. `src/backend/core/agent/AgentLoopService.ts`: `recordRequestHeader` (the event `request/header`, before each call of a provider), `providerOwnTools` (1999), `partialText`. `src/backend/core/agent/requestSnapshot.ts`, line 88: the payload.
5. `plugins/board/src/ui/layout/OrchestrationBarModel.ts` and `services/orchestration.service.ts` (slices 6 and 12).

## Part 1: the note of an agent

- `TASK_MESSAGE_KINDS` gains `note`. A note is a row of the thread, author the agent, `text` = `<did>`, then, when they are there, a line `Next: <next>` and a line `Changed: <changed>`. It raises no revision of the task and gives no notice. It is never told to anybody by `tell`, and it is not one of the rows that wait. `say` tells no listener, so `TaskFlowService.note` calls `announce()` (part 2) after it stored the row, and the page reads the board again.
- **`task_note`**, in `task.tools.ts`: `did` (required), `next?`, `changed?`, texts whose sum is at most 500 characters. Answer `{ "noted": true }`, or `{ "noted": false, "why": "<too long: 500 characters at most | the last note is <n> seconds old: one each 2 minutes>" }`; never an error, so that no model tries again by itself. Description, literal: "Leave a short note on your task: what you did, what comes next, and whether you changed your way. Call it together with your next action, never alone. It ends nothing and nobody is woken."
- `teamTurn.ts` offers it in every conversation with a `taskId`, a card with no team included, and never in a review nor to a lead.
- **`TaskFlowService.note(sessionId, { did, next, changed }, ...args)`** is the one place with the rules: the conversation is the one of a task `in_progress`; the size; and 2 minutes since the last one of that task, by the time kept in the memory of slice 13.
- **With no tool**: a provider that runs its own tools (`providerDescriptor(id).ownTools`, the test of `providerOwnTools`; today `claude-cli`) does not get ours before slice 19, and its whole turn is one `assistant/message` with no tool call. So the line is read while it works, from the pieces of the text of the turn (`llm/stream`), only for such a provider and a conversation of a task: a whole line, one that ended with a line break, that begins with `NOTE:`. It is kept in memory and goes to `note` as `did` when something that is not text comes after it in the same turn: a tool told by `noteActivity` (slice 13), or a piece of thinking. A line with nothing but text after it belongs to the report, and is no note. The same 2 minutes hold.
- `teamText.ts`: `TeamTextInput` gains `notes: "tool" | "line"`, given by the listener with that test. One fixed line more for `middle` and `worker`, after the one about branches:
  - `tool`: `- At each important step (a part is done, you change your way, a long command is about to start) leave a note with task_note, together with your next action: what you did, what comes next, what changed. One or two sentences, at most one each two minutes.`
  - `line`: `- At each important step (a part is done, you change your way, a long command is about to start) write, beside your next action, one line that begins with NOTE: and says what you did, what comes next and what changed. One or two sentences, at most one each two minutes.`

## Part 2: activity, checked by the program

**`src/shared/tasks/activity.ts`** (new), pure:
```ts
/** What a running task shows: it works, a tool of it runs, or it is silent. */
export interface TaskActivity { state: "active" | "tool" | "silent"; /** Since when. */ since: number; tool?: string }
export function activityState(input: { now: number; lastActivityAt: number; silentAfterMs: number; tools: readonly { name: string; since: number }[] }): TaskActivity
```
With a tool that did not answer yet: `tool`, the oldest one, with its name and its start. Else `silent` when `now - lastActivityAt` is `silentAfterMs` or more, else `active`; both with `since: lastActivityAt`.

In the flow:
- The entry of each run (slice 13) has `tools`; it gains `note?: { text: string; at: number }`; `model?: { provider: string; model: string }`; `shown?: string`. The rule of the stall reads this map in place of the log: it counts no time while a tool runs, at most three more periods (one that never ends is stopped after four), as slice 13 wrote it.
- **One check**, for all of them: one `setTimeout`, `unref`, of `settings().checkMinutes`, armed when the first run enters the map, armed again after each check while the map has something, cleared when it is empty and by the disposer of `initialize`. `configure` with another number clears it and arms it with the new one, at once. It never makes a query and never calls a model:
  1. for each run, `agents.partialText(sessionId)?.pieces` different from the last number is activity, as slice 13 says;
  2. `activityState` with `silentAfterMs` = the interval. The text `state|since|tool|minutes` different from `shown` → it changed;
  3. when one or more changed, **one** `TaskService.announce()` for the whole check: a new public method that calls the listeners of `onChange` and writes nothing.
  Nothing is stopped by it: the stop is of the stall, at its own time.
- `activityOf(taskId)` answers also `activity`, `note` and `model`, and the function that fills `lastActivityAt` in the controllers fills them. `TaskView` gains `activity?: TaskActivity`, `note?: { text: string; at: number }`, `noteAt?: number` (= `note.at`, which the drawer of slice 11 compares), not stored; the same in `plugins/core/src/ui/api/types.ts`.
- After a restart the entry is made when the run goes on (slice 13): the last row `note` of that task is read then, once.

## Part 3: the lead looks at the progress

Only for a team with `leadCheckMinutes` (`rulesOf`); with none, nothing of this part runs.
- One `setTimeout` for each lead, `unref`, armed when a subtask of its open main task enters `in_progress`, and by `recover`. When it fires, in this order: the team, or its `leadCheckMinutes`, is gone → stop, with no timer; no task below the main one is open → stop, with no timer; the lead has a turn running, or a notice of its tasks is `due` (its wake comes by itself) → arm again; no note newer than `notesToldAt` in the memory of the tasks below it → arm again; else deliver, and arm again.
- **Delivery**: by `wake.ts`, in the same queue of the conversation of the lead, so it never meets another wake. The tasks are the ones below the main task whose last note is newer than `notesToldAt`, the oldest note first. Text:
```
Progress, asked for by your team. Nothing ended and nothing waits for you.
- <title> [<id>]: <the note in one line, 300 characters at most> (<n> min ago)
End your turn, unless a note shows that the work goes the wrong way: then use task_message.
```
  Its id is `task-check-<id of the main task>-<time of the newest note>`, `source: { kind: "task", taskId: <the main task> }`; an id already in the log is not sent again.
- `Task.notesToldAt?: number` (`@prop()`, door 1), on the main task: the time of the newest note told, settled in `onInputCommitted`. The `inputGuard` of this message asks only that the main task is `in_progress`.
- It does not count as asking for the state, no `attempts` and no round change, and a `task_list` it makes the lead call is an ordinary one.

## Part 4: the model that really runs

- `TaskFlowService.modelOf(sessionId, ...args): Promise<{ provider: string; model: string } | undefined>`: from memory, filled at each `request/header` of a conversation with a `taskId` or an `orchestration`. On a miss, once: `sessions.history(sessionId)` and its last `request/header`; what it found, nothing included, is kept, so no conversation is read twice.
- `TaskView` gains `model?: { provider: string; model: string }` and `agentModel?: { provider: string; model: string }`, not stored. The controllers fill `model` for a task that is not ended, and for one task alone (`GET /tasks/:id`) also when it ended. `agentModel` is the one of `AgentProfileService.runtimeForRun(agent)`, only when it differs from `model`.
- `BoardView` gains `lead?: { model?: ...; agentModel?: ... }`, filled only with `sessionId`.
- A change of the model calls `announce()` once.

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/board.png` and `mockups/board.html`, the card, and in the drawer the box "Assigned agent" and "Activity"; `images/workspace-dark.png` for the second line of the page. No new region: the three facts enter named places.

| Part, in its place | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| **Card**, line of time: `tool` or `silent` in the place of the last activity; `active` stays as slice 13 | the `span` of `cardMeta` | `data-slot="card-meta"`, `[attr.data-activity]="state"` | `theme.cardMeta` | `harness.board.card.tool`, `harness.board.card.silent` | the card |
| card, next line, only while it runs: the note and its age | `span`, one line, whole text in `title` | `data-testid="board-card-note"` | `theme.cardMeta` | `harness.board.card.note` | `board-card-reason` of slice 11 |
| card, last line, after the name of the agent: the model, when it is not the one of the agent and no reserve is shown | `ngx-decaf-badge` | `color="light" fill="light" size="small"`, `data-testid="board-card-model"` | - | `harness.board.card.model` | `board-card-reserve` |
| **Drawer**, inside the box "Assigned agent", second line: the model, and the one of the agent when it differs | `span` | `data-testid="board-drawer-model"` | `theme.mono` | `harness.board.drawer.model`, `modelDiffers` | the box |
| drawer, under that box: what it does now, and the last note with its age | `p` | `data-testid="board-drawer-now"` | `theme.drawerText` | the same keys of the card, with `harness.board.card.activity` for `active` | the drawer |
| drawer, Activity: a note is a row as the others, with the badge "Note" | `ngx-decaf-badge` | `color="light" fill="light" size="small"` | `theme.tl` | `harness.board.drawer.note` | the thread |
| **The window of the conversation**, first line: the model | `p` | `data-testid="board-conversation-model"` | `theme.drawerText` | `harness.board.drawer.model`, `modelDiffers` | slice 11 |
| **Second line of the page**, after the team: the model of the lead | `ngx-decaf-card-description` in `OrchestrationTeamModel`, position `main` | `{ content: "", col: 1 }`, filled by `bindSettingsFilter` (`text`) | - | the same two keys; empty with no orchestration open | `plugins/commands/src/ui/layout/CommandsLayoutModel.ts`, `CommandsFilterModel.main` |

States: with none of the facts the line is absent, never a dash. The ages are written when the board is read, and a check that finds a silent task makes it read again.

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.card.tool` | {tool} running for {n} min | {tool} em execução há {n} min |
| `harness.board.card.silent` | No activity for {n} min | Sem atividade há {n} min |
| `harness.board.card.note` | {time}: {text} | {time}: {text} |
| `harness.board.card.model` | On {model} | Em {model} |
| `harness.board.drawer.model` | Model: {model} | Modelo: {model} |
| `harness.board.drawer.modelDiffers` | Model: {model} (the agent has {agent}) | Modelo: {model} (o do agente é {agent}) |
| `harness.board.drawer.note` | Note | Nota |

## Decisions already taken

- A note is not stored on the task: the revision would rise, and the wake compares it.
- "Silent" uses the interval of the checks, and never stops anything. The minutes that stop are another setting.
- A check of the lead costs a turn of it: that is why it is off, and asks for a new note.

## Tests first

`tests/unit/shared/tasks/activity.test.ts` (new): the table of `activityState`, with the limits (4:59, 5:00) and two tools at once.
`tests/integration/core/task/task-notes.test.ts` (new; real `TaskService` on RAM with its readings counted, fake `runs`, `agents` and clock): "a note is kept and wakes nobody"; "a line NOTE is a note where there is no tool" (pieces of text and a tool after them; two lines keep the last; a line of the report keeps none); "a check of twelve tasks reads nothing from the store" (twelve is the most of `tasksAtOnce`; three checks; and the interval changed from 5 to 1); "silent is said and stops nothing, a command is said as running"; "the model in use is the one of the last request" (a reserve; then a new service over the same log, with one reading for each conversation); "a review and a lead leave no note".
`tests/integration/core/task/task-stall.test.ts` (add): "a long command is not a stall, and one that never ends is" (70 minutes, and one stopped at 80, with 20 of the setting).
`tests/integration/core/task/task-lead-check.test.ts` (new; fake `agents`, clock): "the lead is woken only by a new note" (off; two notes; none; while it works; with a notice `due`; after a restart); "ends with the last open task"; "changed in the team, it holds from the next one".
`tests/unit/core/task/team-text.test.ts` (add): "the line of the notes is the one of its program".
`tests/integration/server/orchestration-lead.test.ts` (add): "a note reaches the page that follows the board, with no call of the model".
`tests/integration/server/cli-provider.live.test.ts` (add; the fake program): "a line NOTE of the program is kept while it works".
`harness-board-page.component.spec.ts` (add): "shows the last note and its age"; "says silent and says the command"; "the note, the activity and the model are in their places". `views.component.spec.ts` (add): "the line of the team has the model of the lead".

## Checks

```bash
npm run build && npm --prefix plugins/board run build
npx vitest run tests/unit/shared tests/unit/core/task tests/integration/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/server/orchestration-board.test.ts tests/integration/server/cli-provider.live.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
grep -rn "setInterval" src/backend/core/task   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`: notes, the check, the check of the lead); README of the board page and of the views; doors 1 and 12 of `STATE.md`; `workdocs/5-HowToUse.md`, four lines; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A file for the notes. A call of a model to know the state of a task.
- A second path to wake the lead. Stopping a task because it left no note.
- One timer for each task to say that it is silent: there is one check for all.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S13B), or a block it marks as of a third party. The rules you need are written in this page.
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
3. Write `workdocs/ai/reports/REPORT-teams-13B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
