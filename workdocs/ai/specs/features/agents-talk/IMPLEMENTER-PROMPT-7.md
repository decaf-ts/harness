# Implementer, slice 7: what the person sees of a talk

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 6 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** When one agent asks another the conversation shows whom and what, the approvals the other needs, how long it has worked, and the answers. Stop stops everything.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit. Load first, as step one: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`, `references/persistence.md` and `references/updates.md`; the global skill `typescript`.

1. `workdocs/ai/specs/features/agents-talk/plan.md`: criteria 48 to 52. `workdocs/ai/specs/features/teams/SCREENS.md`.
2. The base, before the first line: `workdocs/ui-ux-proposal/images/chat-decisions.png` and `workdocs/ui-ux-proposal/mockups/chat-decisions.html`: the answer of an agent with its tool row, and the head of the conversation.
3. `plugins/chat/src/ui/components/tool/tool.component.ts` (58, 105, 389 to 421) and `.html` (1 to 30, 85 to 110); `plugins/chat/src/ui/services/turn-trigger.controller.ts`.
4. `src/backend/server/controllers/sessions.controller.ts`, `approvals` (347); `src/backend/core/workspace/WorkspaceRegistry.ts`, `waitingCounts` (1885); `src/backend/core/info/SessionInfoService.ts`, `tasks` and `stopTask` as Teams left them (slice 18); `src/backend/core/session/liveState.ts`.
5. `src/backend/core/task/wake.ts`, `TaskFlowService.conversationClosed`.

## Map of the screen

| Part of the base | Region | Component, and its props | Classes | Text | Delivered screen that draws it |
| --- | --- | --- | --- | --- | --- |
| `chat-decisions`: the tool row ("search · src/server/...", with its result at the right) | the answer of the agent, in the transcript | `ngx-decaf-harness-chat-tool` `variant="row"`, the kind `subagent`: icon, name of the asked agent, what was asked, state | `subagentRow`, `subagentIcon`, `subagentName` | the state is `harness.workspace.tools.status.asked` | `plugins/chat/src/ui/components/tool/tool.component.html:3-30` |
| the same row, opened | under it | the body the kind `subagent` has: the message whole, then the answer of the tool | the same | - | `tool.component.html:85-110` |
| `chat-decisions`: what another one said, in the transcript | a notice where the answers arrive | the turn-trigger notice of the chat, which folds and has the text of the wake | the ones of the notice | `message.trigger.consult`, made by Teams (slice 18): "Answer of an agent"; in the conversation of a lead, `message.trigger.task` | `plugins/chat/src/ui/components/chat/chat.component.html:80-113` |
| `chat-decisions`: "Decision needed" with its buttons at the right | over the composer | the dock of approvals that exists; no change of markup | - | the reason begins with the name of the agent | the approval of a tool of the conversation itself |
| `chat-decisions`: "running" in the head, and "Run · Elapsed" in the inspector | the box of the conversation, at the top bar | `ngx-decaf-harness-workspaces-tasks`, no change | - | the label is `<name of the agent>: <title>` | `plugins/workspaces/src/ui/components/tasks/tasks.component.html` |
| `workspace-light`: the mark of a session that needs you | its row in the side menu | `statusSlot`, state `waiting`, no change | `statusDotWarning` | `harness.sessionsList.status.waiting` | `plugins/workspaces/src/ui/components/row/row.component.html:123-138` |

States: the asked agent works → the row says "Asked" and the box has it; it failed or was stopped → the notice says so with the reason; the tool refused → the row is `failed` with the reason, as any tool; loading, empty and no permission are the ones of the conversation.

## Server

1. **The notice** of a talk is the one Teams made for the answer of an agent. Nothing to build: prove that a wake of a main conversation draws it.
2. **Approvals.** `GET /sessions/:id/approvals` already lists the ones of the conversations below. For a request whose session is not `id` and has an `agentProfileId`, answer a copy with `reason: "<name of the agent>: <reason>"`, or only the name when there is no reason. The stored request does not change.
3. **Waiting in the list.** The flow keeps in memory `talkAskers: Map<string, string>`, from the work conversation of an open talk to the one that asked: set when its run starts or goes on, also by `recover`; removed when it ends. `talkAskerOf(sessionId): string | undefined`. `WorkspaceRegistry.waitingCounts` counts a request also for each conversation above it by this map (at most 32 steps), read with `readLive` under the key `harness-task-flow`. The listener the flow has on `SESSION_LIVE_CHANNEL`: a change of a conversation that has an asker → `notifySessionLive(bus, asker)`.
4. **The box.** `SessionInfoService.tasks` lists, after what Teams lists, the open rows of kind `talk` with this `requesterSessionId`: `id` of the task, `kind: "subagent"`, `label: "<name>: <title>"`, `startedAt`, `stopping: false`. `stopTask` with the id of one of them → `flow.cancel(taskId, { by: "person", reason: "stopped by the person" })`, `{ stopped: true }`; who asked is told by the rules of slice 4. A task of another conversation → the `404` of today. The update item `SessionTasks` of the conversation is told when a talk of it begins and ends: the source follows `TaskService.onChange`.
5. **Stop of the conversation.** `SessionsApiService.cancelTurn` already calls `conversationClosed(sessionId)` (slice 4) when it stopped a turn: `silent`, no wake after. Prove it with a real server.
6. **Only its own rows.** `TaskService.list` takes `requesterSessionId` in its filter, as a condition of the query; `wake`, `talk`, `conversationClosed`, `tasks` and `talkReachOf` use it. The last report of a row is read by the id of the task. None of them lists every task.

## Screen

- `tool.component.ts`: `SUBAGENT_TOOL_NAMES` gains `task_talk` and `task_code`. `subagentTask` reads `prompt`, else `message`, else `title`. `subagentName` of a `task_code` with no `agent` is `agent` of its answer. `subagentStatusKey`: for the two that succeeded, `harness.workspace.tools.status.asked`. A call of `subagent_spawn` stays as Teams draws it.

| Key (`src/frontend/src/assets/i18n`) | en | pt |
| --- | --- | --- |
| `harness.workspace.tools.status.asked` | Asked | Perguntado |

## Tests first

`tests/integration/server/agent-talk.test.ts` (new; a real server and a mock model that calls `task_talk`): "an agent asks another and the person reads the answer" (one request of the person, three turns in all); "an approval of the asked agent waits in the conversation that asked" (name in the reason, `liveState.waiting`, answered there, and the talk goes on); "the box lists it and stops it"; "the stop of the conversation stops what it asked"; "the server closes while the other works: after the start one answer and one wake"; "a long conversation reads only its own rows" (200 ended talks and 5,000 events; a spy on the queries of the tasks); "a limited device answers no approval of a talk" (as `tests/integration/server/orchestration-lead.test.ts` signs a device in; the rule of today for an approval of a conversation that is not of the device).
`tool.component.spec.ts` (add): "a talk names the agent and what was asked"; "a refused talk shows the reason".

## Checks

```bash
npm run build && npm --prefix plugins/chat run build
npx vitest run tests/integration/server/agent-talk.test.ts tests/integration/server/agent-call.test.ts tests/integration/server/approval-broker-http.test.ts tests/integration/core/task tests/unit/core/task   # all pass
npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts' '../../../plugins/workspaces/src/ui/components/tasks/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts   # all pass
git diff <base>..HEAD -- plugins | grep -E '^\+.*<(input|select|textarea|button)[ >]'   # prints nothing
git diff --diff-filter=A --name-only <base>..HEAD | grep "component.ts$"   # prints nothing
```

## Documentation in the same change

README of the tool component; `src/backend/core/AGENTS.md` (`task/`, `workspace/`, `info/`); `PARITY.md`.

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

- The window that opens the conversation of the two agents: slice 7B.
- Live pieces of the text of the asked agent in the conversation that asked.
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
3. Write `workdocs/ai/reports/REPORT-agents-talk-7.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
