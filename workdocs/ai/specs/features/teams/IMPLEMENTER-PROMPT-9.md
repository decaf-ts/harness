# Implementer, slice 9: the checks: setup before the work, verification after it

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 6 and 8 are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** When a code task says it is done, the program runs the commands that prove it, in its folder. A failure goes back to the agent with the last lines. No model decides it.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

0. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S9: read its "Rules for who copies" too.
1. `workdocs/ai/specs/features/teams/plan.md`: criteria 59 to 63, 135, 136 and 191, door 5. `src/backend/core/task/TaskFlowService.ts`, `delivery.ts`.
2. `src/backend/core/tools/SubprocessService.ts`: `run(argv, context, options)` (186), its result and the isolation.
3. `src/backend/plugins/builtin/base.bundle.ts`, lines 660 to 680: the service `harness-subprocess`; and how the hooks plugin asks for it (`plugins/hooks/src/backend/bundle.ts`, `resolveService`).
4. `workdocs/ai/skills/harness-plugin/references/persistence.md`.

## Literal shapes

**`src/backend/core/task/checks/models.ts`** (new):

```ts
/** One command that proves the work of a task. */
export interface WorkspaceCheck { name: string; run: string; minutes: number }

@table("harness_workspace_checks")
@model()
export class WorkspaceChecks extends Model {
  constructor(data?: ModelArg<WorkspaceChecks>) { super(data); }
  /** Id of the workspace. */
  @pk() id!: string;
  @prop() setup?: string;
  @prop() setupMinutes?: number;
  @prop() @list([Object]) checks!: WorkspaceCheck[];
  /** SHA-256 of the file of the repository that the person approved. */
  @prop() approvedFileHash?: string;
  @prop() updatedAt!: number;
}
```
(`@list([Object])` is how `plugins/session-auto-resume/src/models/auto-resume.models.ts`, line 158, stores a list of objects.) No generated route: the three places of slice 2 (`module.ts` twice, `expose("never")` in the controller).

The file of the repository, `.harness/checks.json`, has the same three fields and `"version": 1`:
```json
{ "version": 1, "setup": "npm ci", "setupMinutes": 30, "checks": [{ "name": "types", "run": "npx tsc --noEmit", "minutes": 10 }] }
```
Limits, for both: at most 10 checks; `name` `/^[a-z0-9-]{1,40}$/`, unique; `run` and `setup` 1 to 2,000 characters; `minutes` 1 to 60 (10 when absent), `setupMinutes` 1 to 120 (30 when absent); an unknown key is refused. The file is read only when it and its folder are real (no link), and up to 64 KiB.

**`src/backend/core/task/checks/TaskChecksService.ts`** (new), `@service("harness-task-checks")`:

```ts
export type ChecksSource = "file" | "stored" | "none";
export interface ChecksView {
  workspaceId: string; source: ChecksSource;
  setup?: string; setupMinutes: number; checks: WorkspaceCheck[];
  /** The file exists and was not approved, or changed since. */
  file?: { hash: string; approved: boolean; error?: string; setup?: string; checks: WorkspaceCheck[] };
}
view(workspaceId: string, ...args): Promise<ChecksView>
save(workspaceId: string, body: unknown, ...args): Promise<ChecksView>          // 400 with the field
approveFile(workspaceId: string, hash: string, ...args): Promise<ChecksView>    // 409 when the hash is not the one of the file in the folder of the workspace
resolve(workspaceId: string, folder: string, approved?: readonly string[], ...args): Promise<ChecksView>   // reads the file of `folder`; `approved`: hashes the person approved for this request
setup(view: ChecksView, folder: string, context: ToolExecutionContext, ...args): Promise<CheckResult | undefined>
useSubprocess(subprocess: SubprocessService): () => void
run(folder: string, checks: readonly WorkspaceCheck[], context: ToolExecutionContext, ...args): Promise<CheckResult[]>
export interface CheckResult { name: string; result: "pass" | "fail" | "timeout"; seconds: number; tail: string }
```
Which one runs: the file when it exists and its hash is the approved one; the file not approved → nothing runs, and the task waits; no file → what is stored; nothing → no checks. **A subtask that changed the file is not approved by that**: the hash is compared with the content in the folder of the task.
Approving, `TaskFlowService.approveChecks(taskId, hash)`: the hash must be the one of the file in the folder of the task, else `409`. When the file in the folder of the workspace has the same hash, it is stored with `approveFile`. Else a task changed the file: the hash is kept in the thread of the main task, a `status` row with `facts: { checksHash }`, and holds for the tasks of that request only; the row of the workspace does not change, or the tasks that have the old file would stop. `resolve` always receives the id of the workspace of the task (`task.workspaceId`), never the one of its folder. A wrong file (`error`) cannot be approved.
Setup when none is configured: with a `package.json` beside a lock file, by the first that exists: `pnpm-lock.yaml` → `pnpm install --frozen-lockfile`; `yarn.lock` → `yarn install --frozen-lockfile`; `package-lock.json` → `npm ci`. Else none. It runs only in a folder of a task, never in the folder of the person. The lock files and the reading of the file are in the map.
The service `harness-subprocess` cuts every command at 10 minutes (`base.bundle.ts`, line 666, and `limit` in `SubprocessService.ts` takes the smaller number). So the same bundle makes a second `SubprocessService`, with the same `processes` and `sandbox`, `timeoutMs: 7_200_000` and the same `maxOutputBytes`, and gives it to this service with `useSubprocess`. With none, every command is a `fail`.
A command runs with `subprocess.run(["bash", "-lc", command], { sessionId, workspaceRoot: folder, workingDirectory: folder, signal }, { cwd: folder, timeoutMs, toolName: "task_checks", env })`. `env` puts the caches of the package managers in the temporary folder, which a confined command may write and the home it may not: `npm_config_cache`, `npm_config_store_dir` and `YARN_CACHE_FOLDER`, each a folder below `/tmp/harness-checks` (`os.tmpdir()` on Windows). The session is `task.sessionId`, else `task.requesterSessionId` (the setup comes before the agent has a conversation), else `task-<id>`, which has the default mode; `PermissionPresetService.apply(sessionId)` comes first for a session that exists, since the isolation of a session lives in memory. A command past its time makes `run` throw `ProcessTimeoutError` (compare the `name`), with what it printed in `output`: that is `timeout`. A refused or absent isolation is a `fail` whose `tail` says so. Checks run one after the other, all of them, also after a failure. `tail` is the last 20 lines, each cut at 500 characters, passed through `scrubSensitivePatterns` (`src/backend/core/llm/redaction.ts`). On Windows with no `bash`: `fail`, "bash was not found".

**In `TaskFlowService`** (dependency `checks`):
- The setup and the checks take minutes: they never run inside the queue of the task, or Cancel would wait for them, nor inside the request of a route. The rule takes the task (`holder: "checks-<uuid>"`), settles what it waits for and leaves the queue; the result enters the queue again and is used only when that holder still holds the task. `cancel` aborts them by an `AbortController` kept by task. **While the task has a holder that is not of its agent** (setup, checks, and from slice 10 a review), `tell` of a message stores the row and answers `when its turn ends`: the agent never writes in a folder that is being checked or read. When that work ends, before its result is used, the messages that wait are told, and a result that asks for changes goes in the same text; the checks and the review run again after that turn.
- When `waiting.who` is `person`, the badge of the card is `harness.board.waiting.person`, whatever `waiting.on` is.
- `start`: after the folder is made and before the agent: `setup`. When the file of the repository has a `setup` and is not approved, nothing runs: `blocked`, with the waiting of the file not approved below; Retry starts again. Failure or time → row `check` with `facts: { name: "setup", result, seconds }` and the tail; the task goes to `blocked`, `waiting: { on: "folder", who: "person", why: "The setup of the folder failed" }`; the agent does not start; Retry runs it again. A folder that already had its setup pass (a `check` row `setup` with `pass`) does not repeat it. The folder of a main task has no agent, so nobody prepared it: its setup runs before its checks. While it runs: `waiting: { on: "folder", who: "program", why: "Preparing the folder" }`.
- `finished`, after the commit and the change of slice 8 and before the approval, for a code task that changed something (with no delivery the change is not known: run them): `waiting: { on: "checks", who: "program", why: "Running the checks" }`, status `in_review`; run them; one row `check` for each, author `program`, `facts: { name, result, seconds }`, text = tail.
  - all pass → goes on (slice 10 puts the reviewer here; until then it waits for the person);
  - one fails → `failed(task, "Checks failed: <names>", text)`: `failed` gains the text for who works, given by `tell`, in place of its own sentence. The text is `These checks failed. Fix the cause, never the check.` and, for each, its name and its tail; its id is the one of the last failed `check` row, by the rule of slice 5W. `attempts` counts these with the other failures, three in a row at most: it goes back to 0 only at the end of `finished`, when everything passed, and no longer when the run says `done`;
  - file not approved → `waiting: { on: "checks", who: "person", why: "The checks of the repository changed. Look at them and approve." }`, or `"The file of the checks is wrong: <error>"`; `retry` runs the checks again without starting the agent. The step to go on from is kept in `facts: { step: "checks" }` of a `status` row; `retry` uses it only when no `report` came after it.
- `promptOf` of a code task adds, when `resolve` answers checks that would run (approved, or stored): `When you say you are done, the program runs these checks in this folder: <name>: <command>; ... Run them before that.`. With none, or with a file not approved, nothing is added. The setup is not named.
- The main task: when its lead ended it, its checks run in its own folder, where every subtask was merged. A check that fails there goes to the lead by `tell`, which adds a subtask.
- A restart in the middle is slice 13.

**Routes**, new `src/backend/server/controllers/workspace-checks.controller.ts`, `@Controller("workspaces")`: `GET :id/checks`, `PUT :id/checks`, `POST :id/checks/approve-file` `{ hash }`. The card uses two of the task, in `tasks.controller.ts`: `GET /tasks/:id/checks` (the view of its folder) and `POST /tasks/:id/checks/approve` `{ hash }`, which calls `approveChecks` and then `retry`. Each of the five asks the registry for the workspace, or for the task (`404`), refuses a limited device (`403`), and the writes ask `personCheck(headers)` as a widening does, because they decide what runs. Add the controller to `harnessControllers`.

**Board**: in the drawer, when `waiting.on` is `checks` and `waiting.who` is `person`, a button `data-testid="board-approve-checks"` opens the window of the map below. The commands are the ones of `file`, the setup included; with `file.error` the window shows it and has only Cancel. `HarnessUiApi`: `taskChecks(id)`, `approveTaskChecks(id, hash)`.

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.checks.review` | See the checks | Ver as verificações |
| `harness.board.checks.title` | Checks of the repository | Verificações do repositório |
| `harness.board.checks.about` | These commands come from the file .harness/checks.json. They run in the folder of each task. | Estes comandos vêm do arquivo .harness/checks.json. Eles rodam na pasta de cada tarefa. |
| `harness.board.checks.approve` | Approve and run | Aprovar e rodar |
| `harness.board.checks.setup` | Before the work ({n} min at most) | Antes do trabalho (até {n} min) |
| `harness.board.checks.check` | {name} ({n} min at most) | {name} (até {n} min) |
| `harness.board.checks.failed` | The checks could not be read: {reason} | Não foi possível ler as verificações: {reason} |

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/board.png`, the drawer and its row of buttons; `mockups/board.html`. The window is in no image; the closest is the card of a decision of `images/chat-decisions.png`: what it is about, the content, and the actions at the right with the main one last.

| Part, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| in the drawer, in the row "waits for": the button | `ngx-decaf-button` | `type="button" fill="outline" size="small"`, `data-testid="board-approve-checks"` | `theme.waiting` | `harness.board.checks.review` | `plugins/agents/src/ui/components/pane/pane.component.html`, a button of `fill="outline"` |
| window | `ngx-decaf-harness-modal` | `[(isOpen)]`, `title`, `size="medium"` | - | `harness.board.checks.title` | `plugins/board/src/ui/components/new-task/new-task.component.html` |
| about | `p` | `data-testid="board-checks-about"` | `theme.drawerText` | `harness.board.checks.about` | the drawer |
| setup, when there is one | `span` + `ngx-decaf-harness-chat-code-block` (`@decaf-ts/harness-core/ui`) | `[code]`, `language="bash"`, `[wrapToggle]="true"`, `data-testid="board-checks-setup"` | `theme.fieldLabel` | `harness.board.checks.setup` | `plugins/core/src/ui/components/code-block/README.md` |
| one block for each check | the same two | `data-testid="'board-checks-item-' + name"` | `theme.fieldLabel` | `harness.board.checks.check` | the same |
| Cancel | `ngx-decaf-button` in `dcfModalFooter` with no class | `type="button" fill="outline"`, `data-testid="board-checks-cancel"` | - | the key of Cancel of the window of a new task | `new-task.component.html` |
| Approve and run, last | the same | `type="button" color="primary"`, `[loading]` while it sends, `data-testid="board-checks-approve"` | - | `harness.board.checks.approve` | the same |

| State | What is drawn |
| --- | --- |
| reading | `ngx-decaf-spinner name="crescent" color="primary"` in the place of the commands |
| reading failed, or the approval refused | `ngx-decaf-alert color="danger" [closable]="false" [animated]="false"` over the commands, with a `ngx-decaf-button fill="outline" size="small"` "Retry" (`settings.retry`) that reads again; a `409` reads the file again and says it |
| the file is wrong (`file.error`) | the same alert with `file.error`, and only Cancel |
| limited device | the button of the drawer is there and the server answers `403`, said in the alert |

## Tests first

`tests/integration/core/task/task-checks.test.ts` (real commands in a temporary folder, sandbox resolver as in the tests of `SubprocessService` in `tests/unit/core/tools`): "a file not approved runs nothing"; "a change of the file needs a new approval"; "approving an old hash is refused with 409"; "every check runs, also after a failure, and the tail has the last 20 lines"; "a check past its time is a timeout and its process is gone"; "a wrong file says why and runs nothing"; "a link in the place of the file is refused"; "the setup comes from the lock file, and is not run in the folder of the person"; "a command may take more than ten minutes" (fake runner: it receives the whole time).
`tests/integration/core/task/task-checks-flow.test.ts` (fake checks): "the agent starts only after the setup"; "a failed check goes back to the agent, three times at most"; "passes and goes on"; "a task with no change and a task that is not code run none"; "cancel stops the checks and does not wait for them"; "a done with failed checks does not start the count again"; "a message during the checks waits for their end"; "the folder of the main task is prepared before its checks"; "a file changed by a task is approved for its request only".
`tests/integration/server/workspace-checks.test.ts`: the statuses of the five routes, `200`, `201`, `400`, `404`, `409`, and `401` with a credential configured and none sent.
`harness-board-page.component.spec.ts` (add): "shows the commands before approving them"; "the window of the checks has the parts of its map in order", with a wrong file too.
`task-checks-flow.test.ts` also has "the request names the checks" (two checks, none, and a file not approved).
Structure: add to `NO_CONVERSATION` of `tests/unit/structure/session-owners.test.ts`: `WorkspaceChecks: "the checks of a workspace, not a conversation"`.

## Checks

```bash
npx vitest run tests/integration/core/task tests/integration/server/workspace-checks.test.ts tests/unit/structure/session-owners.test.ts tests/unit/structure/child-environment.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rnE "from \"node:child_process\"" src/backend/core/task   # prints nothing: the commands go through SubprocessService
grep -nE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html   # prints nothing
```

## Documentation in the same change

`workdocs/5-HowToUse.md`: a short section "Checks of a repository" with the file; `src/backend/core/AGENTS.md`; README of the board page; door 5 to `STATE.md`; `PARITY.md`.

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

- Starting a process by yourself.
- Running what is in the repository before the person approved it, also in a test mode.
- A screen to edit the checks: it is of the spec `workspace-checks-screen`. The routes are here.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S9), or a block it marks as of a third party. The rules you need are written in this page.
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
3. Write `workdocs/ai/reports/REPORT-teams-9.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
