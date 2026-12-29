# Implementer, slice 5B: an agent asks for code

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5 of this spec is approved and merged in your base, and so are slices 8 to 13 of Teams (`src/backend/core/task/delivery.ts` and `review.ts` exist). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** An agent that has the permission asks for a change of code from its main conversation or from a talk. The change is a card of Teams, with its folder, checks, review and approval. Who asked rests and is woken when it ended.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`, `references/persistence.md` and `references/updates.md`; the global skill `typescript`. For part 5: load first, as step one, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit.

1. `workdocs/ai/specs/features/agents-talk/plan.md`: doors 5, 5b and 5c, criteria 70 to 74. `workdocs/ai/specs/features/teams/SCREENS.md`.
2. `src/backend/core/task/TaskFlowService.ts`: `talk`, `plan`, `finished`, `reviewed`, `approveNow`, `ended`, `conversationClosed`; `wake.ts`; `talk.ts`; `TaskService.plan` and `createTalk`; `src/backend/core/tools/builtin/task.tools.ts`.
3. `src/shared/agents/`: `models.ts`, `types.ts` (every place of `useMemory`), `fill.ts` (121); `src/backend/core/studio/AgentProfileService.ts`: every place of `useMemory` (88, 886, 915, 1061, 1273, 1556, 1852).
4. Before part 5: `workdocs/ui-ux-proposal/images/studio-agents.png` and `workdocs/ui-ux-proposal/mockups/studio-agents.html`, the card "Tools & permissions"; then `plugins/agents/src/ui/components/pane/pane.component.html`, the rows around `agents-use-memory` (247 to 270).

## Part 1: the permission (door 5b)

`AgentProfile`: `@column("ask_code") askCode?: boolean;` ("Whether the agent may ask for a change of code. Absent: it may when it leads others in a team"). It is content of the agent, as `approvalMode`: it goes in the snapshot, in the filling, in `create`, `update`, `publish` and `restore`, in each place where `useMemory` is, with two differences: absent **stays absent** (`fillAgentProfile` gives no value for it), and `null` in an update takes the value away. A change is of the draft and holds after it is published, as every other field.
`AgentProfileView` answers `askCode?: boolean` as stored. `AgentRuntime` has it too.

**`src/backend/core/task/talk.ts`**, pure, the only place of the rule:
```ts
/** The value the person chose; else whether the agent leads others in one of these teams. */
export function mayAskCode(agentId: string, askCode: boolean | undefined, teams: readonly TeamRules[]): boolean
```
Leading others is `rules.under(agentId).length > 0`: the lead of a team, and an agent in the middle of its tree. `teams` are the ones `talkReachOf` reads for that conversation.

**`plan`** (Teams, slice 5), in its step 3: a request with a subtask of kind `code` from an agent for which `mayAskCode` is false → refused with `You may not ask for code: the person turned it off for this agent.`. With no value stored it is always true there, for only an agent with others under it has `task_plan`: the tests of Teams pass unchanged.

## Part 2: `askCode`

```ts
/** A change of code an agent asks for. */
export interface CodeRequest {
  title: string;          // 1 to 200 characters
  description: string;    // 1 to 20,000 characters
  acceptance?: string[];  // up to 20, of 1 to 500 characters
  /** Who does it; absent is the agent that asks. */
  agentProfileId?: string;
}
askCode(caller: { sessionId: string }, request: CodeRequest, ...args): Promise<{ taskId: string; agentId: string; existing: boolean }>
```
In the queue of `talk`, by the session of the caller. In this order; each refusal is a `TaskTransitionError` with its text, and stores nothing:
1. the bounds above, with the name of the field; the closed conversation and the task with `answerOnly`, as steps 2 and 3 of `talk`;
2. the caller is a main conversation, a talk, or a talk of a room (it exists from slice 8); any other → `Only an agent in a conversation of its own or in a talk may ask for code this way.`. A lead and an agent on a card use `task_plan`;
3. `mayAskCode` is false → `You may not ask for code. Tell who asked you what has to change.`;
4. the agent that does it: itself, or one of `talkReachOf`, else `You may ask: <names>, or yourself.`; paused → the text of `heldByPause`;
5. a card with the same title, kind `code` and this `requesterSessionId`, neither `done` nor `cancelled` → that one, `existing: true`;
6. store it, by one new method of `TaskService`, `createCode(input, ...args)`: `kind: "code"`, `title`, `description`, `acceptance`, `agentProfileId`, `status: "todo"`, `priority: "medium"`, `source: "local"`, `requesterSessionId`, `workspaceId` and `projectId` as in `createTalk`, and:
   - **`parentId`**: go up from the task of the caller, by `requesterSessionId` and `Session.taskId`, over the talks, to the first task that is not a talk and is not ended. When that is of kind `code` or `work` and has a `teamId` → it is the parent, and the card takes its `teamId` and `worktrees`; a parent of kind `work` becomes `code`, by the same rule `TaskService.plan` has. None → no `parentId`: a **main task**;
   - `teamId` of a main task: the first team, in the order of `hierarchies.list()`, of which both agents are members; the agent alone when it asks itself; none → absent;
   - `worktrees` of a main task: `settings().worktrees`;
7. `next()`, not awaited.
The start is by the program with a `requesterSessionId`: its conversation is a child of the one that asked, and never has a wider mode.

## Part 3: the way of the card

Everything after the start is of Teams and is not written again: folder, setup, checks, review, rounds, approval, merge, restart, stall, budget, notes. One rule is made exact, for a requester no longer means "a subtask":
- in `finished`, `reviewed`, `approve` and the text of a conflict, **a task is a subtask when it has a `parentId`**, and a main task when it has none. Find each test of `requesterSessionId` in these with `grep -n requesterSessionId src/backend/core/task/TaskFlowService.ts` and correct the ones that ask for that. So a card asked by an agent, with no card above, is approved by the person, or by the reviewer where `approveMain` of its team says so; and never on a protected branch by the program. The notice of a finished one is still by `requesterSessionId`.
- a main task with a `runId` is of its own agent: `tell`, `retry` and `start` go to that run. The rule "the main task never gets a second lead" holds only for one with no `runId`, as Teams wrote it.

## Part 4: who asked rests

- The test *below* of slice 4 already sees the card by its `requesterSessionId`: a talk that asked for code and ended its turn stays `in_progress` and rests, also while the card waits for the person. The stall does not count it, for it has no run. A main conversation only waits.
- The notice of the card and its line are the ones of slice 5W of Teams (`DONE`, `CANCELLED`, `BLOCKED - ...`, `QUESTION - ...`, `FAILED - ...`), in the same wake as the answers of talks. A blocked one wakes at once. The wake of a main conversation takes `source: { kind: "consult", taskId }` as for a talk.
- A card that waits for its pull request (`in_review`, `waiting: { on: "external", who: "pull-request" }`, spec `pull-request-follow`, slice 2) cannot move by itself: it holds back no other answer. That rule is already in the wake; the test below proves it for a card asked by an agent.
- **The conversation that asked is archived or deleted**: `conversationClosed` cancels talks only. The card goes on, for the person sees it on the board. When it ends, `wake` finds a main conversation or a room that is archived, or a conversation that is gone, and starts nobody (slice 4).
- **The person stopped it**: the conversation is there and is not archived, and the card may end hours later, so what he did is stored. `Task` gains `@prop() quiet?: boolean;` ("The person stopped who asked: its end wakes nobody"), in `TaskSettlePatch` too (`null` clears). `conversationClosed` called by a Stop sets it on each open card of that requester, **only when the conversation has neither `orchestration` nor `taskId`**; its `due` notices of cards become `sent` under the same condition. The Stop of a lead stops its turn alone: its subtasks go on and wake it, as in Teams. The one place that gives `notice: "due"` gives `"sent"` to a card with `quiet`.
  The next message of the person there (a `user/message` with no `source`, by the listener that slice 5W of Teams has for a lead that goes on) clears it on the cards that are still open: their end wakes the conversation again. A card that ended meanwhile is not told by itself; the board has it, and `task_list` answers it.
- A talk that is cancelled leaves its cards as they are, by the same rule.

## Part 5: the tool and the switch

`TaskCodeTool`, name `task_code`, in `task.tools.ts`: `title`, `description` (required), `acceptance?`, `agent?` with an `enum` made for each turn: the call name of the agent itself, then the ones of `talkReachOf`. `additionalProperties: false`. Answer: `{ "asked": "<name>", "agent": "<call name>", "taskId": "<id>", "note": "It is a card on the board now. You are woken when it is merged, refused or blocked. End your turn, or go on with what does not need it." }`; an open one: `"note": "You already asked for this. You are woken when it ends."`. In a turn that a limited device began: refused as `task_plan` is.
Description, literal: "Ask for a change of code. It becomes a card with a folder and a branch of its own, checks, a review and an approval. You do not edit the files of the person yourself. Say what has to change, how to know that it is done, and what must not be touched. Without `agent` you do it yourself, in that folder."
`teamTurn.ts`: with `mayAskCode`, `task_code` enters the tools of a main conversation and of a talk without `answerOnly`, also when there is nobody else to ask. `talkText` gains the line `- To change code, use task_code: the change is made in a folder of its own, checked and reviewed. Do not edit files here.`, only with it.

| Part of the base | Region | Component, and its props | Classes | Text | Delivered screen that draws it |
| --- | --- | --- | --- | --- | --- |
| `studio-agents`, "Tools & permissions": a row with its name and a switch at the right | Settings, Agents, the body of the agent, in the card that has "Memory", right after that row | `ngx-decaf-harness-settings-item` `[theme]="rowTheme()" label helperText`, with `ngx-decaf-checkbox` `[name] [switcher]="true" data-testid="agents-ask-code" [checked] (changeEvent)` | `row`, by `rowTheme` | keys below | `plugins/agents/src/ui/components/pane/pane.component.html:247-255` |

`[checked]` is `agent.askCode ?? leads(agent)`; `leads` is a `computed` over the teams that `state` already has: the agent is in a place with another place under it (`parentNodeId`). The change sends `{ askCode: true | false }`. Saving, failure and the state "Changes to publish" are the ones of the other rows; with the teams not read yet the switch is `[disabled]`.

| Key (`plugins/agents/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `agents.field.askCode` | May ask for code | Pode pedir código |
| `agents.field.askCodeHelp` | From a conversation, it may open a card with a folder, checks and a review. On by itself for who leads others in a team. | A partir de uma conversa, pode abrir um cartão com pasta, verificações e revisão. Já vem ligado para quem lidera outros em uma equipe. |

## Tests first

`tests/unit/core/task/talk.test.ts` (add): "who may ask for code": a table of root, middle, leaf, no team, each with the three stored values.
`tests/integration/core/task/task-code-ask.test.ts` (new; real services, the fakes of `task-delivery-flow.test.ts` and `task-review.test.ts`): "a talk asks for code and rests until the merge" (no status line asked, no failure counted, the first conversation woken once at the end); "who may ask for code"; "a subtask under a card, else a main task that waits for the person", with a team whose `approveSubtasks` is `reviewer`: 0 merges before the person; "who asked is woken once, or nobody" (merged, cancelled, blocked, deleted, archived); "after a Stop a card that ends later wakes nobody, until the person writes again" (also over a restart; and a lead that was stopped is still woken by its subtask); "a card that waits for its pull request holds back no answer of a talk"; "the same title is one, and what refuses a talk refuses it"; "with no agent named it is done by who asked, in its own folder, and its main conversation can be used meanwhile"; "a restart while the card runs, and while who asked rests, gives one wake"; "with no git it runs in the folder of the workspace, one at a time, and waits for the person".
`tests/integration/core/task/task-review.test.ts` and `task-decision.test.ts`, `task-delivery-flow.test.ts`: pass unchanged.
`tests/integration/server/agents-plugin.test.ts` (add): "the permission of code is kept, published and taken away".
`pane.component.spec.ts` (add): "the switch of code is on for who leads, and sends what the person chose".

## Checks

```bash
npm run build && npm --prefix plugins/agents run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/core/studio tests/integration/server/agents-plugin.test.ts tests/integration/server/orchestration-lead.test.ts tests/integration/server/cli-team-tools.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/components/pane/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts   # all pass
grep -rn "mayAskCode(" src/backend --include=*.ts   # talk.ts, TaskFlowService.ts and teamTurn.ts only
git diff --diff-filter=A --name-only <base>..HEAD | grep "component.ts$"   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`, `studio/`); `plugins/agents/README.md` and the README of the pane; the section of slice 5 in `workdocs/5-HowToUse.md`, at most 6 lines more; doors 5, 5b and 5c to `STATE.md`; `PARITY.md`.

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

- A second way to a folder, a check, a review or a merge.
- A permission of code for all agents in the settings of the plugin.
- A merge into the base branch that no person, nor a rule of the team, approved.
- A second model, table, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A copy of code of another project. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone, so write it in the report and go on. This slice touches the path of the first one: run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-agents-talk-5B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
