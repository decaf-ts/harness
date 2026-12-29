# Implementer, workflow-triggers slice 8: the command runs

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 7B of this spec is approved and merged in your base, and `TaskChecksService` has `useSubprocess` (Teams 9). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The block "Command" runs its command, isolated, in the right folder, with the values of the run as data; it ends with its code and its last lines.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/studio.png` with `workdocs/ui-ux-proposal/mockups/studio.html` (the blocks DETERMINISTIC) and `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html` (the inspector). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/workflow/executor.ts`, the kind `command` and `interpolate`; `WorkflowService.execute`.
2. `src/backend/core/task/checks/TaskChecksService.ts`, `run` and `useSubprocess`, and where `src/backend/plugins/builtin/base.bundle.ts` gives it the runner of long commands; `src/backend/core/tools/SubprocessService.ts`, `run`; `ProcessTimeoutError`.
3. `src/backend/core/llm/redaction.ts`, `scrubSensitivePatterns`. `src/backend/server/auth/limited-device.ts`.
4. `tests/integration/core/workflow/support.ts:113` and `workflow-rest-journey.test.ts:69`: the blocks `command: "echo"` of the tests.

## Server

**`src/backend/core/workflow/commandBlock.ts`** (new): `runCommandBlock(deps, request): Promise<{ output: string }>`, with `request = { runId, block, folder, values, lastOutput, input, minutes, signal }`.
- **The values.** Each `{{path}}` of the command becomes `${WF_<n>}` and the value goes in the environment as `WF_<n>`: the same path gives the same name. `input` and `last` are `WF_INPUT` and `WF_LAST`, always given. A value over 32,000 characters is cut. Nothing of a value is ever written in the text of the command. Inside single quotes the shell does not read a variable: the help of the field says so.
- The command: `subprocess.run(["bash", "-lc", text], { sessionId: "workflow-<runId>", workspaceRoot: folder, workingDirectory: folder, signal }, { cwd: folder, timeoutMs, toolName: "workflow_command", env })`, by the runner of long commands. The isolation is the one of a conversation with the default mode; refused or absent → the block fails with its text.
- `minutes`: `config.timeoutMinutes`, 1 to 60, 10 when absent.
- Output: the standard output, the last 20,000 characters, masked. Exit 0 → that. Another code → `WorkflowRunError` `The command ended with <code>` and the last 20 lines of the standard error, or of the output when it is empty, each cut at 500 characters, masked. The time → `The command took more than <n> minutes`. With no `bash` → `bash was not found`.

**The folder**, in `WorkflowService.execute`, once for each run, only when the document has a block with a command: the `worktree.path` of the card of the run (the task named by the variable `taskId` of the run, which Teams 17 gives; for a run of a trigger, `event.card.id`) when it has one; else the folder of the workspace of that card; else of the workspace of the project of the workflow (`ProjectService.get(projectId).workspaceId`, `WorkspaceRegistry`). None, or a folder that does not exist → the block fails: `Choose a project with a workspace`.

**`WorkflowExecutorOptions.runCommand?(block, context)`**: the kind `command` with a text in `command` calls it when it is given. With no `command`, it answers `message` as today. Without `runCommand` (the tests of the executor) it does what it does today. `WorkflowService` always gives it. `overrides.commands` goes on winning by its name.

**Who may.** A document with a block that has `command`: `POST /workflows/:id/run`, `POST /workflows/:id/publish` and `resume` of a run of it refuse a limited device with `403`. A person at the computer who runs it passes `personCheck` as for a wide agent: `WorkflowService.run` calls `overrides.approve` once also for a command.

## Map of the inspector, block `command` (at the right of the page)

| Part of the base | Component and exact props | Text (`harness.workflow.inspector.*`) | Drawn today at |
| --- | --- | --- | --- |
| "node run test:unit && test:e2e" | `ngx-decaf-text-area [rows]="4"` in place of the input of one line | `command` | `harness-block-inspector.component.html:226` |
| - | the help under it, as text in the slot `empty` of the theme | `commandHelp` | `:6` |
| "timeout 20m" | `ngx-decaf-label` + `ngx-decaf-input type="number"`, writes `config.timeoutMinutes` | `timeoutMinutes` | `:113` |
| "retry 1" | slice 9 | - | - |
| "0 tokens · byte-for-byte · audit" | text in the slot `empty` | `commandFacts` | `:6` |
| last run: command, code | the result of the block of the open run: state, and its output or reason; new input `result = input<WorkflowBlockResult \| undefined>()` | `lastResult` | `harness-workflow-canvas.component.html:626` |
| folder | text: the name of the project, or `noFolder`; new input `projectName = input("")` | `folder`, `noFolder` | - |

In the canvas, the block shows its command cut in one line in `nodeIo`, where the agent shows its id (`harness-workflow-canvas.component.html:252`).
Where a workflow gets its project: over the canvas, after the name, `ngx-decaf-label` + `ngx-decaf-select`, "No project" (`field.noProject`) and each one of `HarnessUiApi.projects()`; it is sent by Save as `projectId`. `UpdateWorkflowRequest` takes `projectId: null` to clear it.
States: a list of projects that cannot be read leaves only the present one; no run open: no last result.

| Key (application catalogue, under `harness.workflow`) | en | pt |
| --- | --- | --- |
| `inspector.commandHelp` | Runs with bash in the folder of the card, or of the project. Write a value of the run as {example}; not inside single quotes. | Corre com bash na pasta do cartão, ou do projeto. Escreva um valor da execução como {example}; não entre aspas simples. |
| `inspector.commandFacts` | No model is called. The code and the last lines are kept with the run. | Nenhum modelo é chamado. O código e as últimas linhas ficam com a execução. |
| `inspector.timeoutMinutes` | Most minutes | Máximo de minutos |
| `inspector.lastResult` | In the open run | Na execução aberta |
| `inspector.folder` / `inspector.noFolder` | Folder of {name} / No project: a command has no folder to run in. | Pasta de {name} / Sem projeto: o comando não tem pasta onde correr. |
| `field.project` / `field.noProject` | Project / No project | Projeto / Sem projeto |

`commandHelp` is translated with the value `{ example: "{{last}}" }`.

## Tests first

`tests/integration/core/workflow/workflow-command.test.ts` (new, with the real `SubprocessService` and the logical sandbox of the tests of `task-checks.test.ts`): "runs isolated in the right folder"; "a value never becomes part of the command" (a table: `$(...)`, backticks, quotes, a line break, `; `, inside double quotes); "a failure has its code and last lines"; "without a folder it says what is missing"; "a cancel or the time ends the command and what it started"; "a block with only a message answers it".
`tests/integration/server/workflow-triggers.test.ts` (add): "a limited device cannot run a command", publish included.
The two tests with `command: "echo"` keep their meaning with `message` in place of `command`: list them.
`harness-block-inspector.component.spec.ts` (add): "shows the command, its time, its folder and its last result". `harness-workflow-canvas.component.spec.ts` (add): "saves the project of the workflow".

## Checks

```bash
npm --prefix plugins/studio-workflows run build
npx vitest run tests/integration/core/workflow tests/unit/core/workflow tests/integration/core/task/task-checks.test.ts tests/integration/server/workflow-triggers.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

README of the inspector; `plugins/studio-workflows/README.md`: what a command may do and where; `src/backend/core/AGENTS.md`; `PARITY.md`.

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

- A value of a run inside the text of a command. A command with no isolation. A list of allowed commands.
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-8.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
