# Implementer, slice 3: an agent active or paused

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 2 of this spec is approved and merged in your base, and so are slices 5W, 5B, 10, 13, 14, 18 and 18B of Teams (`src/backend/core/task/wake.ts`, `TaskFlowService.recover`, `stop` and `consult` exist). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person pauses an agent, with a reason, and the program starts nothing on it until it is resumed. What it was doing ends normally, and what waited starts by itself after.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`, `references/persistence.md` and `references/updates.md`; the global skill `typescript`. For part 4: load first, as step one, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit.

1. `workdocs/ai/specs/features/agents-talk/plan.md`: door 2, criteria 19 to 25. `workdocs/ai/specs/features/teams/SCREENS.md`.
2. `src/backend/core/studio/AgentProfileService.ts`: `update` (944), `withAgentLock`, `contentOf` (628), `viewsOf` (692), `view`, `onChange` (503). `src/shared/agents/models.ts`, class `AgentProfile`.
3. `src/backend/core/task/TaskFlowService.ts` whole; `wake.ts`; `src/backend/core/task/types.ts`, `TaskWaiting`; `src/backend/core/project/projectAdmission.ts` (spec `projects-page`), the example of item 9; `src/backend/core/workflow/WorkflowService.ts`, `run` and `agentsOf`.
4. `plugins/agents/src/backend/agents.controller.ts` and `contracts.ts`.
5. For part 4, before its first line: `workdocs/ui-ux-proposal/images/studio-agents.png` and `workdocs/ui-ux-proposal/mockups/studio-agents.html` (the head of the agent); then `plugins/agents/src/ui/components/pane/pane.component.html`, lines 1 to 80, and `menuItems` in `pane.component.ts` (179).

## Part 1: the state (door 2)

**`src/shared/agents/types.ts`**

```ts
/** Why and since when a person paused an agent. */
export interface AgentPause {
  /** Up to 500 characters; may be empty. */
  reason: string;
  /** Epoch ms. */
  since: number;
}
```
`AgentProfile` gains `@column("paused") paused?: AgentPause;`; `AgentProfileView` and `AgentConversationRow` gain `paused?: AgentPause`. `fillAgentProfile`, `contentOf` and `AgentProfileSnapshot` do **not** have it: a pause is no content, so `state` and the versions do not change. `create` and `update` refuse the field as any unknown one.

**`AgentProfileService`**
- `pause(id, reason: unknown, ...args): Promise<AgentProfileView>`: inside `withAgentLock`; absent is an empty reason; a value that is no text, or more than 500 characters after `trim()`, → `StudioError` `400` with `reason`, as the other fields refuse. Already paused: the new reason stays, with the `since` that was there. `revision` and `updatedAt` of the row do not change. Then `notifyChanged()`.
- `resume(id, ...args): Promise<AgentProfileView>`. Not paused → answers the view.
- `pausedOf(id, ...args): Promise<AgentPause | undefined>`; an agent that does not exist → `undefined`.
- `onPause(listener: (id: string, paused: boolean) => void): () => void`, called after the write.

## Part 2: the program starts nothing

**`types.ts`**: `TaskWaiting.on` gains `"paused"`; `who` is the id of the agent and `why` is `<name> is paused` with `: <reason>` when there is one.

**`TaskFlowService`**: one private method, `heldByPause(agentId, ...args): Promise<string | undefined>`, answers that text. Every start that the program makes asks it, here:
1. `next()`, inside the choosing queue, for each candidate: held → it is not chosen and `settle` gives `waiting: { on: "paused", who: agentId, why }`, the status stays `todo`. The same text already there → write nothing.
2. `start`, `retry` and `assign` ordered by a person: held → `TaskTransitionError` (`409`) with the text, before anything is claimed or cancelled. Ordered by the program or an agent: as 1.
3. every call of `runs.continueRun` made by the flow (`continueTask`, `tell`, the retry of `failed`, `recover`): held → no call; `settle` with `holder: null`, status `blocked` and that `waiting`. Before it, what was to be said is kept: the row that `messageId` names (`task-message-<id>`) is in the thread → nothing more is written of the text; it is not → a row `message`, author `program`, id `kept-<id>`, with the text. In both, a row `status` with `facts: { held: <id of that row> }`, as `tellNow` leaves it for an agent that a person stopped (Teams, slice 5B): so it waits, also after a restart. **`tellNow` answers `kept`**: it will be told by itself, and the caller counts it as told. `held` keeps its meaning, "the person has to release it", and is asked first. A row with `facts.told: true` never waits, whatever its kind: who wrote it already said it.
   `task_message` then answers `{ delivered: "kept", note: "<name> is paused. It reads your message when it is resumed." }`.
4. the wake of a lead, of an agent on a task or of a main conversation whose agent is held: no turn; the notices stay `due`.
5. the start of a review (Teams, slice 10, item 3; "Review again" by the person passes here too), before `runs.start` with `role: "review"`: the reviewer is held → no run, no round counted, no failed review; the task stays `in_review`, `holder: null`, `waiting: { on: "paused", who: <reviewer>, why }`. The person may approve it meanwhile: the button Approve (Teams, slice 11) takes `waiting.on` `paused` as it takes `person`.
6. `consult` (Teams, slice 18), before `consults.spawn`: held → refused with the text, and nothing is stored: the tool gives it to who called.
7. `tell` to a lead, a turn by `wake.ts` and no `continueRun` (a failed check, a finding, a conflict, a message): held → the text is kept as in 3, and its main task goes to `blocked` with that `waiting`.
8. a lead whose turn was cut (`recover`, "The leads"): held → no turn; its open main task goes to `blocked` with that `waiting`; with none, nothing is written, and the resume finds the cut in the log.
9. a turn that no person asks for, in the conversation of a lead or in a main one: a goal, a schedule, a webhook. `src/backend/core/studio/agentPauseAdmission.ts` (new), `registerAgentPauseAdmission(bus, { profiles, sessions }): () => void`, a `parallel` listener of `PROVIDER_CALL_CHANNEL` (Teams, slice 14), made and registered beside `registerProjectAdmission`, in the same shape. It acts only on the first call of a turn, for a session with `agentProfileId` and with `agentMain` or `orchestration`, whose last `user/message` has `source.kind` `goal`, `schedule` or `webhook`: the agent is paused → throw `AgentPausedError` (new, code `409`, in the errors file of `studio/`) with the text, so no model is called. The message stays in the conversation and the turn ends as failed with the reason; the goal is disarmed by its own rule for a failed round; the schedule keeps its next hour. A failure of the reading is `log.warn`, and the call goes on. These are not started again by the resume.
10. `WorkflowService.run`: an agent of a block is paused → `WorkflowRunError` with code `409` and the text, before anything is written, where a paused project is refused. A run that began before the pause goes on to its end.
**For the wake of who asked**, a task with `waiting.on` `paused` is stopped, in `todo` and in `in_review` too: it cannot move by itself, as a `todo` that waits for the budget (Teams, slice 14). So a subtask of a paused agent holds back no result of the others. It gives no notice of its own; the wake counts it in no number of tasks that still work.
**Not asked**, because a person chose that agent by hand for that run: `POST /agents/runs`, its children, the test bench, and a command of one shot, where nobody waits for the answer.
A run that is active is never touched: its end comes by `ended` as always, and its status line counts.
The stop of a person (`stoppedBy`, slice 5B of Teams) is another thing and is asked first: a task he stopped is not started by a resume.

`agentResumed(agentId, ...args): Promise<void>`, called by the listener of `onPause` with `paused: false`, and once for each agent that is not paused by `recover`:
- each task with `waiting.on` `paused` and `who` this agent, **except the main task of a lead whose last turn was cut, which is of the next line**: `todo` → `settle` `waiting: null`; `in_review` → the start of the review again (item 5); `blocked` with no `stoppedBy`, and something waits for it → `tellNow` with one message, in the form of slice 5B of Teams, with the first line `You were paused and go on now.` and then `This waited for you while you were paused, in the order it was said:`, and the id `task-message-<id of the last row told>`; `blocked`, and nothing waits → the private path of `retry`, with `by: "program"`. `attempts` stay as they are;
- each lead of this agent whose last turn was cut and that has no text of a cut after it: its open main task, when it waits for the pause, → `settle` `in_progress`, `waiting: null`, or its end would never be read; then one turn, with the text of the cut (the step of "The leads" of `recover`, the same private method) and, after it, what waited for it in the form above;
- then `next()`, then `wake` of every requester that has a notice `due` and whose agent is this one.
A task is claimed by one conditional write, so two calls start each thing once.
Wire the listener in `initialize`, undone with the others.

The turn of a person in a main conversation, or in the one of a lead, does not pass here: he is answered.

## Part 3: the routes

`plugins/agents/src/backend/agents.controller.ts`: `@Post(":id/pause")` with `{ reason? }` and `@Post(":id/resume")`, both with `assertAgentsComputerOnly(headers)`. `AgentProfileServiceLike` in `contracts.ts` gains the two methods. `SessionsApiService.agentConversations` (slice 1) fills `paused`.

## Part 4: the screen

| Part of the base | Region | Component, and its props | Classes | Text | Delivered screen that draws it |
| --- | --- | --- | --- | --- | --- |
| `studio-agents`: name and state at the head ("published · v4") | the head of the agent, the line of the state | the `<p>` that is there, `data-testid="agents-state"`: while paused its text is the pause, in place of the publication | `stateText` | `agents.state.paused` or `agents.state.pausedWhy` | `plugins/agents/src/ui/components/pane/pane.component.html:8-22` |
| `studio-agents`: the actions at the right of the head | the `...` menu that is there | two items of `menuItems`: `pause`, icon `player-pause`, or `resume`, icon `player-play`, before "Delete" | - | `agents.pause.action`, `agents.resume.action` | `pane.component.ts:179-198` |
| asking the reason | a window | `DcfHarnessModalComponent` (`ngx-decaf-harness-modal`, `size="small"`) inside `pane.component.html`, with `ngx-decaf-harness-modal-section`, `ngx-decaf-label`, `ngx-decaf-input` `type="text"`, and `<div dcfModalFooter>` with no class: Cancel `fill="outline"`, then Pause `color="primary"` | none | keys below | the window of `plugins/agents/src/ui/components/notes/notes.component.html` |
| the mark in the side menu | `statusSlot` of the row (slice 2) | `ngx-decaf-icon name="player-pause" [size]="14" aria-hidden="true"`, before the other states | `forkIcon` | hidden text `harness.sessionsList.agents.paused` | `plugins/workspaces/src/ui/components/row/row.component.html:140-151` |
| the mark in the menu that chooses an agent | its row | `disabled` stays false; `title` is the text of the pause | - | the same | slice 2 |
| the card of a task that waits for a paused agent | the badge "waits for" | `ngx-decaf-badge`, `data-testid="board-card-waiting"` | - | `harness.board.waiting.paused` | `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html` |
| the actions of that card, in the drawer (Teams, slice 11) | the button Approve | no new markup: its condition "`waiting.on` is `person`" becomes "`person` or `paused`", for a review that waits for a paused reviewer | - | exists | the drawer of the board |

After Pause or Resume the pane shows the answer at once; a refusal goes to `agents-action-error`, as Publish. The list of the settings (`agents-row-state`) shows `agents.listState.paused` while paused.

| Key | en | pt |
| --- | --- | --- |
| `agents.state.paused` | Paused since {when} | Pausado desde {when} |
| `agents.state.pausedWhy` | Paused since {when}: {reason} | Pausado desde {when}: {reason} |
| `agents.listState.paused` | Paused | Pausado |
| `agents.pause.action` | Pause | Pausar |
| `agents.pause.title` | Pause this agent? | Pausar este agente? |
| `agents.pause.text` | It ends what it is doing now and starts nothing else until you resume it. You can still write to it. | Ele termina o que está fazendo agora e não começa mais nada até você retomar. Você ainda pode escrever para ele. |
| `agents.pause.reason` | Reason (optional) | Motivo (opcional) |
| `agents.resume.action` | Resume | Retomar |
| `harness.board.waiting.paused` (`plugins/board/src/ui/i18n`) | Waits for a paused agent | Espera por um agente pausado |
| `harness.sessionsList.agents.paused` (`src/frontend/src/assets/i18n`) | Paused | Pausado |

`{when}` is the date and hour in the language of the page, by the pipe the versions window uses (`plugins/agents/src/ui/components/versions`).

## Tests first

`tests/integration/core/task/task-paused.test.ts` (new; the fake `runs` of `task-flow.test.ts`): "starts nothing while paused", a table with one row for each start: a ready task, a retry, a continuation after a failure, a wake of an agent, a wake of a lead, a review, a call from a conversation, a finding told to a lead, a lead that was cut (0 calls of `runs.start`, `continueRun`, `consults.spawn` and `runTurn` in each); "the present turn ends and nothing follows"; "resumed twice starts each thing once" (a lead that was cut too: 1 turn, its main task `in_progress` and then ended by that turn); "a subtask of a paused agent holds back no other result"; "a restart while paused keeps everything waiting"; "a message kept while paused is told after the resume, once" (also after a restart; `tellNow` answered `kept`; a row with `told: true` written after it is not told again); "a review that waited for a paused reviewer starts once and counts no round"; "Start by the person is refused with the reason".
`tests/integration/server/agent-pause.test.ts` (new): "the person is answered by a paused agent"; "a goal, a schedule and a webhook call no model while paused, and the message stays"; "a workflow with a paused agent is refused with 409, and one that began goes on"; "a pause is no change of the agent" (`state`, versions, `updatedAt`); "paused again keeps the hour and takes the reason"; "every route asks who calls" (`401`, `403`, `404`, `400`).
`pane.component.spec.ts` (add): "pauses and says since when"; "resumes"; "a refusal is shown". `list.component.spec.ts` of the agents, `row.component.spec.ts` and `harness-board-page.component.spec.ts` (add): "shows a paused agent"; for the board also "a card whose reviewer is paused can be approved".

## Checks

```bash
npm run build && npm --prefix plugins/agents run build && npm --prefix plugins/board run build && npm --prefix plugins/workspaces run build
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/server/agent-pause.test.ts tests/integration/server/agent-conversations.test.ts tests/integration/server/agents-plugin.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/workspaces/src/ui/components/row/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts   # all pass
grep -nE 'continueRun\(|runs\.start\(|consults\.spawn\(|runTurn\(' src/backend/core/task/*.ts   # each one is reached only after heldByPause: list them in the report
git diff --diff-filter=A --name-only <base>..HEAD | grep "component.ts$"   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`studio/`, `task/`); README of the pane, of the list of agents and of the board page; `plugins/agents/README.md`; door 2 to `STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

`workdocs/ai/specs/features/teams/SCREENS.md` holds whole; read it before the first line. In short:
- The base decides what is there, in which order and where. Colour, font, size and components are the ones that exist. This slice makes **no new component**: it uses, or gives one more input to, the ones of the map. A part you cannot draw with them is `STATUS: BLOCKED - <the part>`.
- Never a native `<input`, `<select`, `<textarea` or `<button` in a line you add. Never a class name of your own as a styling hook. Classes only in `theme.ts`, as Tailwind utilities and `var(--dcf-harness-*)` tokens copied from the slot the map names, with the `dark:` pair where that slot has one. No colour literal, no size of your own, no `style` attribute, no `styles:`.
- Action buttons at the right, the main one last. Every action works by keyboard. Text contrast of 4.5:1 or more in light and dark. It holds at 390 px.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- Stopping the turn that runs when an agent is paused.
- A pause kept in the settings, or in the content that is published.
- A limit of money for an agent: spec `usage-budgets`.
- A second model, table, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A copy of code of another project. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone, so write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-agents-talk-3.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
