# Implementer, slice 16B: copy a team, keep a folder, instructions from a folder, and a notice outside the page

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 16 is approved and merged in your base. `workdocs/ai/reports/TEAMS-CODE-MAP.md` is there. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Four things that the owner already had. He copies a team; he chooses what happens to the folder and the branch after a merge; an agent may read its instructions from a folder of files; and he is told by the system, when he wants, that a task waits for him and the page is not in front.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

The four parts do not depend on each other. Do them in this order, one commit each.

## Read first

1. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S16B.
2. `src/backend/core/hierarchy/AgentHierarchyService.ts`, `create` (327) and `get` (302); `src/backend/server/controllers/` where `@Controller("hierarchies")` is; `plugins/agents/src/ui/components/teams/pane.component.ts`, `menuItems` (98) and `handleMenuItem` (310).
3. `src/backend/core/task/TaskFlowService.ts`: `approveNow`, `recover` (rule 4); `delivery.ts`; `plugins/git/src/backend/services/GitTaskDeliveryService.ts`, `close`, and `GitBranchService.removeWorktree` (its option `deleteBranch`).
4. `src/backend/core/studio/AgentProfileService.ts`: `runtimeOf` (1349), `runtimeOfSession` (1403), `runtimeForRun` (1431), `runtimeFrom` (1524); `src/shared/agents/{models,types,fill,prompt}.ts`; `src/backend/core/workspace/paths.ts`, `isForbiddenWorkspaceRoot`, `isSameOrInside`.
5. `plugins/core/src/ui/api/page-updates.ts` (`observe`, the option `hidden`); `plugins/board/src/ui/plugin.ts`; `services/orchestration.service.ts`, `waitingTasks` (slice 12).
6. `desktop/src-tauri/src/window.rs`, `Permission` and `permission_answer`; `app.rs`, the two places with `on_permission_request`.

## Part 1: copy a team

`AgentHierarchyService.copy(id: string, ...args): Promise<AgentHierarchyView>`: reads the team and calls `create` with every field that `CreateAgentHierarchyRequest` takes (rules, phases, criteria, times, limits, description, namespace, owner) and its places, a parent always before its children, each with its instructions, label and rules. The name is `<name> (copy)`, then `<name> (copy 2)`, `(copy 3)`, the first that no team has; the name is cut so that the whole has at most 160 characters. The agents are the same ones, never copies of them. A team at work may be copied. An unknown one is `404`; an agent that is gone is the refusal of `create`.
Route `POST /hierarchies/:id/copy`, `201`, `401`, `404`, `422`; in `device-routes.ts` beside `POST /hierarchies`. `HarnessUiApi.copyHierarchy(id)`.
In the menu of the team, before Delete: `{ id: "copy", icon: "copy", label: "agents.tree.action.copy" }`. `teams.service.ts`: `copyTeam()`: with something not saved, the same question that changing to another team asks; then it calls the route, reads the list again and chooses the new team.

## Part 2: the folder after a merge

- `AGENTS_SETTINGS_CHOICES` gains `afterMerge: { kind: "option", values: ["remove", "keep-branch", "keep"], fallback: "remove" }`: remove both, keep the branch, keep both. A folder cannot go with its branch checked out in it, so there is no fourth. `AgentsSettings` has the field as `talk` has it, and `TASKS_FIELDS` has it after `worktrees`.
- `Task` gains `@prop() afterMerge?: "remove" | "keep-branch" | "keep"` (absent is the setting; a subtask with none takes the one of the main task, and then the setting) and `@prop() folderKept?: "folder" | "branch"`, both in `TaskView`. `afterMerge` enters `UpdateTaskRequest` (`null` clears), refused to a limited device as the caps are (slice 14), and with `409` for a task that ended.
- `TaskDelivery.close(worktree, workspaceId, options?: { keepBranch?: true })`: with it, `removeWorktree` receives `deleteBranch: false`.
- One private `afterMerge(task)` in the flow, called by `approveNow` and by rule 4 of `recover` where each calls `close` today: `remove` as today; `keep-branch` → `close` with `keepBranch`, `folderKept: "branch"`; `keep` → no `close`, `folderKept: "folder"`, and a row `status` with the path. The choice is read at the merge. A cancel does not look at it.
- `TaskFlowService.removeFolder(taskId, order)`: only for `folderKept: "folder"`, else `409` "There is no folder to remove"; `close` whole; removed → `folderKept: null`; refused → `409` with its reason, and the folder stays. Route `DELETE /tasks/:id/folder`, `personCheck(headers)`, `200`, `401`, `403` to a limited device, `404`, `409`. `HarnessUiApi.removeTaskFolder(id)`.

## Part 3: the instructions of an agent, from a folder

- The agent gains `instructionsFolder?: string` (absolute path, up to 4,096 characters) and `instructionsFile?: string` (a name inside it, up to 255; absent is `AGENTS.md`), in every place that has `projectInstructions` (`grep -rn projectInstructions src plugins harness-plugin-sdk`), versions included. An absent one is stored as absent: the hash of an agent without them does not change. `null` clears.
- The save refuses with `400` and the field: a path that is not absolute; one that `isForbiddenWorkspaceRoot` refuses, asked of the real path when it exists; a file that is absolute or leaves the folder. A limited device that sends one of the two gets `403` (`ComputerOnlyError`): it would read files of the computer.
- **`src/backend/core/studio/instructionsFolder.ts`** (new), from the map: `readInstructionsFolder(folder, file): Promise<{ soul?: string; entry?: string }>`. It reads `SOUL.md` and the file, both as UTF-8; each only when it is a regular file whose **real** path is inside the real folder, a link that leaves it included, and is not in a place that `isForbiddenWorkspaceRoot` refuses. With neither, it throws `AgentProfileError` `The instructions folder of "<agent>" has neither SOUL.md nor <file>`, with no path in the text.
- The text of the agent becomes `SOUL.md`, the text of the form, the file, with an empty line between them, cut at 50,000 characters at the end, never in the middle of a pair of code units. `composeAgentSystemPrompt` does not change: it receives this as `persona`.
- **When it is read**: in `runtimeForRun`, when a run starts: a folder that cannot be read refuses the start with that text, and the card says it. In `runtimeOfSession`, at each turn: a folder that cannot be read leaves the text of the form alone, with one `log.warn` for each conversation, and the work goes on. `runtimeOf` never reads files, since the saves and the lists call it. A change in a file holds from the next turn: a version keeps the path, not the content, and the help says so.
- `publish` accepts an empty text when there is a folder.

## Part 4: a notice outside the page

Nothing in the application shows a notice of the system today; the inbox is a page of a plugin that is off by default. So it is the notice of the browser, which the desktop app shows as one of the system.
- `AGENTS_SETTINGS_CHOICES` gains `taskNotices: { kind: "switch", fallback: false }`; field of `AgentsSettings`, last of `TASKS_FIELDS`.
- `plugins/agents/src/ui/handlers/settings.handler.ts`: when a person turns it on, and before anything waits, `Notification.requestPermission()`. With no `Notification`, or an answer that is not `granted`: a toast with `agents.settings.taskNotices.refused`, and the switch stays on, since another browser may allow it. Nothing else ever asks for the permission.
- **`plugins/board/src/ui/services/waiting-notices.service.ts`** (new), `DcfHarnessBoardWaitingNoticesService`, started and stopped by `BoardPlugin.start()`, so it holds in every page of the application:
  - it does nothing while the page is in front (`document.visibilityState === "visible"` and `document.hasFocus()`);
  - when the page leaves the front (`visibilitychange`, `blur`): no `Notification`, or its `permission` is not `granted` → nothing. Else it reads `GET /agents/settings`; `taskNotices` false → nothing. Else it reads `HarnessUiApi.board()`, keeps what waits for the person already (by `<task id>:<messageId or why>`), and observes `HARNESS_PAGE_UPDATES.observe(BOARD_UPDATES, "all", ..., { hidden: true })`;
  - at each change it reads the board again, one reading at a time and one more when others came meanwhile; each task that waits now, by the same test of `waitingTasks`, and did not before gives one notice: `new Notification(<title of the task>, { body: <harness.board.waiting.* text>, tag: "task-" + id })`. More than three at once give one, `harness.board.notice.many`, with `tag: "tasks"`. Never the text of a question, of a report or of a message;
  - a click: `window.focus()`, and `/orchestration/<workspace>?sessionId=<of the main task>&task=<id>`, without the session when it has none;
  - the page in front again: it stops observing. So no connection is held for who does not use it. A constructor that throws (some phones) ends it until the page is loaded again.
- The test that `waitingTasks` uses goes to `plugins/board/src/ui/helpers/waiting.ts`, `waitsForPerson(task)`, and both call it.
- **Desktop app**: `Permission` gains `Notifications`, answered as the microphone: allowed to the page of the app, refused to any other. `app.rs` maps `PermissionKind::Notifications` to it in each `on_permission_request`. The permission here is the one of the program; the choice of the person is the switch.

## Map of the screen

Bases: the menu and the form of `workdocs/ui-ux-proposal/images/studio-agents.png` (`mockups/studio-agents.html`), and the drawer of `images/board.png` (`mockups/board.html`). No region is new and no component is new.

| Part, in its place | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| menu of the team: "Copy", then Delete | `ngx-decaf-harness-menu`, the one that is there | item written above; test id `hierarchy-copy` | - | `agents.tree.action.copy` | `plugins/agents/src/ui/components/teams/pane.component.html`, `hierarchy-menu` |
| settings, tab "Limits", card of the tasks: "After the merge", after the worktrees | `ngx-decaf-harness-settings-item` | `type: "select"`, `options: parseSelectOptions(...)`, as `talk` | - | `agents.settings.afterMerge.*` | the field `talk` of `plugins/agents/src/shared/models/AgentsSettings.ts` |
| the same card, last: the notice | `ngx-decaf-harness-settings-item` | as `worktrees` | - | `agents.settings.taskNotices.*` | the field `worktrees` |
| agent, section of the instructions, after the row of the project instructions: the folder | `ngx-decaf-harness-folder-field` (`@decaf-ts/harness-core/ui`) | `testId="agents-instructions-folder"`, `label`, `helperText`, `[value]`, `[errorText]`, `(changeEvent)` | `resolvedTheme().section` | `agents.field.instructionsFolder`, `...Help` | `plugins/core/src/ui/components/folder-field/README.md` |
| under it, only with a folder: the file | `ngx-decaf-label` + `ngx-decaf-input` | `placeholder="AGENTS.md"`, `[translatable]="false"`, `data-testid="agents-instructions-file"` | the ones of `agents-name-input` | `agents.field.instructionsFile` | `plugins/agents/src/ui/components/pane/pane.component.html`, `agents-name-input` |
| drawer, before the message to the agent, for a code task with a folder of its own that is not ended: "After the merge" | `ngx-decaf-label` + `ngx-decaf-select` | four options, the first is "As in the settings"; `[disableClear]="true"`, `data-testid="board-after-merge"` | `theme.drawerSection` | `harness.board.folder.*` | `board-drawer-agent-select` |
| drawer, in the summary of a finished task: what was kept | `p` | `data-testid="board-folder-kept"` | `theme.drawerText` | `harness.board.folder.kept`, `branchKept` | `board-summary-files` |
| menu of the drawer, for `folderKept: "folder"`: "Remove the folder" | item of the menu, by `taskActions` | `danger: true`, test id `board-actions-menu-remove-folder` | - | `harness.board.action.removeFolder` | slice 11 |

States: a refused save shows in the field (`fieldError`), as the others of the pane; a refused removal is the alert of the page with its reason; a limited device gets `403`, said in the same places; with the plugin off, the fields of the settings are off as today.

| Key (`plugins/agents/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `agents.tree.action.copy` | Copy | Copiar |
| `agents.settings.afterMerge.label` | After the merge | Depois do merge |
| `agents.settings.afterMerge.help` | What happens to the folder and the branch of a task when it is merged. A folder with something to lose always stays. | O que acontece com a pasta e a branch da tarefa quando ela é incorporada. Uma pasta com algo a perder sempre fica. |
| `agents.settings.afterMerge.options.remove` | Remove the folder and the branch | Remover a pasta e a branch |
| `agents.settings.afterMerge.options.keep-branch` | Remove the folder, keep the branch | Remover a pasta, manter a branch |
| `agents.settings.afterMerge.options.keep` | Keep both | Manter as duas |
| `agents.settings.taskNotices.label` | Tell me when a task waits for me | Avisar quando uma tarefa espera por mim |
| `agents.settings.taskNotices.help` | A notice of the system, only while this page is not in front. The browser asks for your permission when you turn it on. In another browser, turn it off and on there. | Um aviso do sistema, só quando esta página não está na frente. O navegador pede a sua permissão quando você liga. Em outro navegador, desligue e ligue por lá. |
| `agents.settings.taskNotices.refused` | This browser does not allow notices. Allow them in its settings. | Este navegador não permite avisos. Permita nas configurações dele. |
| `agents.field.instructionsFolder` | Instructions folder | Pasta de instruções |
| `agents.field.instructionsFolderHelp` | SOUL.md is read before the text above and the file below after it, at each turn. A change in them holds at once, also for a published version. | SOUL.md é lido antes do texto acima e o arquivo abaixo depois dele, a cada turno. Uma mudança neles vale na hora, também para uma versão publicada. |
| `agents.field.instructionsFile` | File of the folder | Arquivo da pasta |

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.folder.after` | After the merge | Depois do merge |
| `harness.board.folder.setting` | As in the settings | Como nas configurações |
| `harness.board.folder.remove` | Remove the folder and the branch | Remover a pasta e a branch |
| `harness.board.folder.keep-branch` | Remove the folder, keep the branch | Remover a pasta, manter a branch |
| `harness.board.folder.keep` | Keep both | Manter as duas |
| `harness.board.folder.kept` | The folder was kept: {path} | A pasta foi mantida: {path} |
| `harness.board.folder.branchKept` | The branch was kept: {branch} | A branch foi mantida: {branch} |
| `harness.board.action.removeFolder` | Remove the folder | Remover a pasta |
| `harness.board.notice.many` | {n} tasks wait for you | {n} tarefas esperam por você |

## Tests first

`tests/integration/core/studio/hierarchy.test.ts` (add): "a copy has every field and place, and the original does not change" (three levels, phases, rules of a place; compare field by field, so that a field added later and forgotten fails); "the names of the copies do not repeat, and a name of 160 characters is cut".
`tests/integration/core/task/task-delivery-flow.test.ts` (add): "the folder and the branch follow the choice of the task, then of the main task, then of the setting" (table); "a kept folder is removed when the person asks, and stays when it would lose something"; "after a restart the choice still holds". `tests/integration/plugins/git/task-delivery.test.ts` (add): "closes the folder and keeps the branch".
`tests/unit/core/studio/instructions-folder.test.ts` (new): "reads the two files in their order and cuts the end"; "never reads out of the folder" (`../x`, an absolute name, a link of `SOUL.md` to a file outside, a forbidden place).
`tests/integration/core/studio/agent-instructions-folder.test.ts` (new): "a start with no file is refused, and a turn that goes on uses the text of the form"; "a change in the file is in the next turn"; "an agent with no folder keeps its hash"; "a limited device cannot set the folder".
`plugins/board/src/ui/services/waiting-notices.service.spec.ts` (new; `Notification` and the visibility are faked): "tells once of a new task that waits, only with the page not in front"; "off, or with no permission, it reads and observes nothing"; "what waited before gives no notice"; "four at once give one"; "a click opens the card"; "the notice has no text of a question".
`plugins/agents/src/ui/handlers/settings.handler.spec.ts` (add, or new): "asks for the permission only when it is turned on".
`pane.component.spec.ts` of the teams and of the agent, `harness-board-page.component.spec.ts` (add): "the new parts are in the places of the map".
`desktop/src-tauri/src/window.rs` (add to its tests): `Notifications` is allowed to the page of the app and refused to another.
`orchestration-lead.test.ts`: the rows of the two new routes in "every route of the orchestration asks who calls".

## Checks

```bash
npm run build:plugins && npm run build
npx vitest run tests/integration/core/studio tests/unit/core/studio tests/integration/core/task tests/integration/plugins/git/task-delivery.test.ts tests/integration/server/orchestration-lead.test.ts tests/integration/server/agents-plugin.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
(cd desktop/src-tauri && cargo test --offline window)   # all pass; when a crate is missing offline, write it in the report and do not install
grep -rn 'requestPermission' plugins/agents plugins/board plugins/core src --include=*.ts | grep -v spec   # one line, in settings.handler.ts of the agents
```

## Documentation in the same change

README of `components/teams`, of the pane of the agent and of the board page; `plugins/agents/README.md`, `plugins/board/README.md`, `plugins/git/README.md`; `src/backend/core/AGENTS.md`; `workdocs/5-HowToUse.md`, eight lines; `desktop/README.md` when it lists the permissions; doors 1, 4 and 6 of `STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A notice with the text of a question or of a report: it shows on a locked screen.
- Asking for the permission of the browser at the start, or by a click that is about something else.
- Reading a file that is not `SOUL.md` or the named one, or listing the folder.
- A component for any of the four.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S16B), or a block it marks as of a third party. The rules you need are written in this page.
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
3. Write `workdocs/ai/reports/REPORT-teams-16B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
