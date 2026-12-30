# Report: the session info opens from an icon in a floating box

**Base commit:** b900ee18f395f6e12a2e9f3571bf00ce2189edc1

## Playbook

feature. Route: spec, because it touches far more than 10 product files and adds routes. Source: `workdocs/ai/artifacts/TICKET-26-12-2026-05-session-info-leaves-the-right-panel.md`, archived with this folder at the end.

## What the code says today

| Question | Answer |
| --- | --- |
| Who draws the two buttons | the shell: `src/frontend/src/app/components/shell/root-shell.component.html`, block `topToggle`. No slot between them; the actions of the top bar (`registerWorkspaceTopbarEntry`) come before both |
| Agents | `SubagentService` keeps the running ones in memory (`active`), with parent and name; `cancel` stops one; the log keeps all of them. Missing: when the present turn started (`createdAt` is of the first), somebody to tell of a change, and a route |
| Commands | `HarnessJobService` has list, kill and events. `list` also returns the commands of no conversation, and reading the output without `from` moves the cursor of the model, so the box never reads it |
| Connectors | the manager knows the state of each. `registerMcpBundle` stops at the first that fails and `base.bundle.ts` swallows it. The text of the error may hold a command, an address or the answer of a server. "Off" cannot happen: `enabled` is not passed on |
| Instructions | `registerContextLoaders` reads them once, when the server starts, from the folder of the server, and puts them in the prompt of every conversation; the list is thrown away |
| Floating box | table in `plan.md`: `[dcfOverlayPanel]` of the library, used by nobody here yet |
| Updates | `HARNESS_UPDATES` exists only in the injector of a plugin; what the page mounts does not get it. So the groups of the workspaces plugin are panels too, as those of the others |
| Saved tabs | none: `DcfHarnessRightPanelStateService` lives in the memory of the page |
| The reference application | shows commands as rows with running, stopping, done, cancelled and failed, and keeps a finished one in the list. Here a finished one is only counted, as the owner showed |

## Data shape

A box is an ordered list of entries `{ id, order, labelKey, pluginId, settingsKey?, loadComponent?, injector?, hostInputs? }` in two places, `group` and `environment`. A task is `{ id, kind, label, startedAt, stopping }`, whatever runs it. A connector is `{ name, state, reason?, status? }`.

## Throughput

- Blocking first steps: S1 to S3 (server) before S5; S4 (icon, box, slots) before S5, S6 and S7.
- Independent workstreams: S1 to S3 touch no screen and can go while other front-end work ends; S6 and S7 touch different plugins.
- Shared mutable state: the two registries of the box, owned by the workspaces plugin; the running tasks, owned by the two services that run them.
- Smallest safe decomposition: one implementer, one commit for each slice, in the order S1 to S7. The parts share files (`slots.ts`, texts, `base.bundle.ts`), so two implementers would wait for each other.

## Decision

One obvious shape for the box (the way the right panel and the bottom part already take panels), so no three proposals. The two points with an alternative:

- Tasks joined in the server, not in the page: one place decides owner and stop. Rejected: the page joining two lists.
- Groups as panels of each plugin, the workspaces one included. Rejected: a box with fixed groups that imports the other plugins.

## Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: the box shows the instructions the conversation really received, which are those of the folder where the server started vs also loading those of the folder of each conversation - the second changes what every model receives; it deserves its own task (open question of the plan). It is a defect to be filed: this run may write only in this folder.
2. DECISION FLAGGED FOR REVIEW: a new conversation without its first message keeps the icon off vs turning it on - nothing of it is saved, so four of the seven groups would have nothing to say.
3. DECISION FLAGGED FOR REVIEW: an instruction file outside the folder of the conversation (the ones of the home folder, for example) is shown and does not open vs giving Files a way out of the workspace - Files refuses it today for safety. The ticket says "each one opens in Files"; this holds for the files Files can open.
4. DECISION FLAGGED FOR REVIEW: a conversation on a program installed on this computer shows no connectors and no instructions vs asking that program - it does not receive ours, so showing them would be false; asking it is work of the providers plugin.
5. DECISION FLAGGED FOR REVIEW: `enabled: false` in the setting of a connector now turns it off vs never showing "off" - the request names that state, and today the field is ignored in silence.
6. DECISION FLAGGED FOR REVIEW: a failure of a connector is one of six fixed reasons vs the text of the error - that text may hold a key or an address.
7. DECISION FLAGGED FOR REVIEW: git off or usage off draws nothing; memory off draws "Off" and the way to its settings vs the same for the three - memory is asked as "on or off", the others as data.
8. DECISION FLAGGED FOR REVIEW: the lines added and removed are read when the box opens and when the branch or a commit changes vs on each edit of a file - no source tells of an edit today, and the box is open for seconds.
9. DECISION FLAGGED FOR REVIEW: "connected" means that the connector started vs asking each one again when the box opens - the manager does not tell of a connector that dies later, and asking means a call to each server on every opening.
10. DECISION FLAGGED FOR REVIEW: stopping a task asks nothing vs a confirmation - as the stop of the chat.

Lines for `workdocs/ai/specs/STATE.md`, which the implementer adds with the slice that closes each door: door 1 (region `actions`) and door 2 (slots of the box) in S4; doors 3 and 4 (routes, `SessionTasks`) in S2.

## Where other work meets this

| Work | Files in common | Safe order |
| --- | --- | --- |
| side menu styles | `root-shell.component.*`, `theme.ts` of the shell; committed in `b900ee18`. Still open in the tree at the time of this report: `DESIGN.md`, `menu-footer/theme.ts`, `shell-menu-actions/theme.ts`, two specs | S1 to S3 any time. S4 when `git status` shows none of the files S4 changes, or the commit would take the work of others |
| the menu of Settings | the texts of the application, perhaps the shell | after S4 or before it, not at the same time |
| connections, step 1 (Git) | the git plugin; it deletes `subscribeChanges` and creates `GIT_WORKSPACE_UPDATES` | S6 after it, and only then: without `GIT_WORKSPACE_UPDATES` it waits. Never `subscribeChanges` |
| side panel, step B | `WorkspacePageModel.ts`, `slots.ts` and `plugin.ts` of the workspaces plugin, `inspector-panel.registration.ts`, `public-api.ts` | all of this first. Its item 4 then has one file less to change |
| `TICKET-26-12-2026-02`, move of `src/ui` | the old component | nothing left of it here: it is deleted, the new one is born in the plugin |

## Baseline gates

Not measured, by order of the request: other sessions were running their suites. **The first step of the implementer** is to run, at its base, `Build:` and the `Run` lines of `checks.md` whose files exist, and write the results here before the first edit.

| Gate | Result |
| --- | --- |
| `validate_plan.py` | 0 errors |
| `validate_checks.py`, without `--execute` | 0 errors |

Implementer baseline, measured at `d4ad391e` on 2026-12-26 before the first edit (S1 to S3 only):

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | exit 0 |
| `npx eslint src/shared src/backend/core src/backend/server src/backend/plugins plugins/core/src plugins/workspaces/src plugins/git/src plugins/usage/src plugins/memory/src` | exit 0 |
| `npx vitest run tests/unit/core/info tests/unit/core/subagent tests/unit/core/context tests/integration/core/mcp tests/integration/jobs --reporter=verbose` | 13 files, 50 tests passed (`tests/unit/core/info` does not exist yet) |
| `npx vitest run tests/unit/structure --reporter=verbose` | 33 files, 421 tests passed |

## Complexity

6 - four services of the core and four plugins, a stop that must never reach another conversation and an answer that must never hold a secret; each part is small and has a model to copy, and nothing is stored.

## Regression test

required: `tests/integration/core/mcp/mcp-guard-pipeline.test.ts` and `tests/unit/core/subagent/` (existing), which guard the start of a connector with a filtered environment and the life of an agent; and `root-shell.component.spec.ts` (existing), which guards the two buttons of the top bar. They are check C34.

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`. No product code, no commit.


## Implementer report: S1, S2 and S3 (server only)

Server-only run. Nothing under `src/frontend`, `src/ui` or `plugins/*/src/ui` was touched; S4 to S7 stay for the screen run.

### Commits

| Slice | Commit |
| --- | --- |
| S1 | `a181c75e` DECAF-895 feat(core): say which connectors a conversation has |
| S2 | `46571b1b` DECAF-895 feat(core): list and stop what a conversation runs in the background |
| S2 doors | `cb8958fa` DECAF-895 docs(specs): record the session info task routes and update item |
| S3 | `e5817d0e` DECAF-895 feat(core): say which instruction files entered |

### What was built

- **S1 — connectors.** `McpToolBridge.ts`: `registerMcpBundle` tries each configured server by itself, goes on after a failure, keeps the last error in `lastError()` and exposes `connectors(): SessionConnectorsAnswer` (the setting's servers in their order, joined with the live manager views). `enabled: false` registers the server off (`off`) and never connects. `describeConnectorFailure` maps `mcpCode` and, for an HTTP answer, only its number to the closed reason list (`timeout`, `connection`, `protocol`, `refused` for 401/403, `unavailable` when the manager cannot load, `unknown` otherwise); messages never leave. `onFailure` reports `{ name?, reason, status? }`; `connectorFailureMessage` is the log line (name and reason only). `base.bundle.ts` logs one line per failure instead of the silent catch. New `SessionInfoService` (`harness-session-info`) answers `GET /sessions/:id/connectors` through new `SessionInfoController` (`@Controller("sessions")`, `RemoteMethodGuard`), checking the conversation exists first (`SessionNotFoundError` 404).
- **S2 — tasks.** `SubagentService`: `ActiveChild.startedAt` set in `start` and `continue`; `onChange(listener)` returns a disposer and fires at the two `active.set`, the two `active.delete` and in `cancel`; `activeDescendantTasks` gives `{ id, label, startedAt, stopping }` (stopping = abort signal aborted). `SessionInfoService.tasks` lists running commands whose `owner` is the conversation (never commands of none), then active descendants; `ended` counts ended commands kept by the registry plus durable descendants not active. `stopTask` reads the command first, goes only when its owner is this conversation, then `kill(id, sessionId)`; an agent stops only after `assertDescendant`; every refusal is the same 404 `SessionTaskNotFoundError` and stops nothing; `output` is never called. New `SessionTaskSource` (`name = SESSION_TASKS_UPDATES`, id = conversation id) checks the session exists, subscribes `{ owner: id }` ignoring `output` and `progress`, and `SubagentService.onChange`; it is registered in `bootstrap.ts` after `updateSources.adapter()` and unregistered on close. Routes `GET /sessions/:id/tasks` and `POST /sessions/:id/tasks/:taskId/stop` (`200`).
- **S3 — instructions.** `registerContextLoaders` returns `instructionFiles` (the loader's `included` files, prompt order). New `SessionInstructionsSource` part `{ files, workspaceRoot, homeDir? }` and `SessionInfoService.instructions`: real paths (`realTarget`) of the conversation folder and of each file; a file really inside the folder (links followed) gets `{ name: basename, path: relative }`; every other file gets only a name: `~/...` under the home folder, or the real absolute path (posix separators). The base bundle hands `{ connectors, instructions, subagents, jobs, sessions, folderOf }` to `SessionInfoService.initialize` inside `ctx.effect`; `folderOf` resolves the conversation's `workspaceId` through `WorkspaceRegistry.requireRoot`, falling back to the boot `workspaceRoot`.

**Data shape** (`src/shared/session/info.ts`, re-exported from `@decaf-ts/harness/shared`): `SessionConnectorsAnswer { connectors: SessionConnectorInfo[]; failed?: "configuration" }`; `SessionConnectorInfo { name; state: "connecting"|"connected"|"failed"|"off"; reason?; status? }`; `SessionTasksAnswer { running: { id; kind: "command"|"subagent"; label; startedAt; stopping }[]; ended: number }`; `SessionTaskStopAnswer { stopped: boolean }`; `SessionInstructionsAnswer { files: { name; path? }[] }`; `SESSION_TASKS_UPDATES = "SessionTasks"`.

### Deviations, difficulties and flagged decisions

- DECISION FLAGGED FOR REVIEW: `SubagentService.activeDescendants` keeps its exact `{ id, label }` shape and the new details come from a sibling method `activeDescendantTasks` vs adding `startedAt`/`stopping` to `activeDescendants` — `tests/unit/core/subagent/archive-admission.test.ts` asserts `activeDescendants` with `toEqual([{ id, label }])` and C34 says the existing tests are not changed, so the extra fields live in the new method.
- DECISION FLAGGED FOR REVIEW: `SessionInfoParts` also accepts `sessions` and `folderOf` besides the four named parts `connectors`, `instructions`, `subagents`, `jobs` vs only those four — the service needs the session log to check existence and to resolve the conversation folder (`workspaceId` -> `requireRoot`); the base bundle still hands everything inside `ctx.effect`.
- DECISION FLAGGED FOR REVIEW: the HTTP number of a connector failure is read from `status`/`statusCode`/`response.status` or, failing those, from the manager's message pattern `responded NNN` vs never reading the message — the packaged manager exposes the HTTP status only in its `McpError` message; only the number is kept, the message is discarded and never logged or answered. `status` is reported for any known HTTP number (reason stays `connection`), `refused` for 401/403.
- DECISION FLAGGED FOR REVIEW: non-HTTP, non-MCP errors (for example a plain `Error` from a custom transport) map to `unknown` vs `connection` — C2 says "unknown for the rest"; the packaged manager wraps unknown transport errors into `MCP_CONNECTION_ERROR`, which maps to `connection`.
- Difficulty: the first S1/S2 build had the `SessionInfoService` class unregistered in `lib` ("No Service found for harness-session-info") because TypeScript elided the value import used only in a generic type position; fixed with side-effect imports (`import "../../core/info/SessionInfoService"`) in `base.bundle.ts` and `session-info.controller.ts` (in the S3 commit). Source typecheck did not catch it.
- `npm run build` was run to refresh `lib` before the route test (the lib was older than `src/backend`). No plugin was built.

### Proof results (final head, verbatim lines)

Build gates (exit 0):

- `npx tsc -p tsconfig.json --noEmit`: exit 0
- `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`: exit 0
- `npx eslint src/shared src/backend/core src/backend/server src/backend/plugins plugins/core/src plugins/workspaces/src plugins/git/src plugins/usage/src plugins/memory/src`: exit 0

Run core (`npx vitest run tests/unit/core/info tests/unit/core/subagent tests/unit/core/context tests/integration/core/mcp tests/integration/jobs --reporter=verbose`, 14 files, 62 tests passed):

```
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C1 a connector that fails does not stop the next 53ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C2 every failure has a reason of the list 2ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C3 neither the answer nor the log holds a secret 2ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C4 a connector that is off never starts 153ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C5 a setting that is not valid is said 1ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C6 lists what the conversation owns 78ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C7 a continued agent counts from the continuation 50ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C8 stops only a task of the conversation 75ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C9 tells what changes the list and not the output 38ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C10 refuses an unknown conversation 2ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C11 lists what entered the prompt and nothing else 10ms
 ✓ |main| tests/unit/core/info/session-info.test.ts > session info service (unit) > C12 gives a path only inside the folder 4ms
```

Run routes (`NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/session-info.test.ts --reporter=verbose`, 3 tests passed):

```
 ✓ |main| tests/integration/server/session-info.test.ts > session info routes (real server) > C13 answers, refuses and does not find 117ms
 ✓ |main| tests/integration/server/session-info.test.ts > SessionTasks updates by sse > C14 the page is told 142ms
 ✓ |main| tests/integration/server/session-info.test.ts > SessionTasks updates by websocket > C14 the page is told 95ms
```

Run rules (`npx vitest run tests/unit/structure --reporter=verbose`, 33 files, 387 tests passed at this head; the baseline of this tree had 421 before other agents' committed movement of structure tests):

```
 Test Files  33 passed (33)
      Tests  387 passed (387)
```

Regression C34 in this run's scope (existing tests, unchanged, passed in Run core):

```
 ✓ |main| tests/integration/core/mcp/mcp-guard-pipeline.test.ts > MCP tool bridge across the ToolRegistry guard pipeline > starts a configured stdio MCP server with the filtered environment and its configured entries 28ms
 ✓ |main| tests/unit/core/subagent/subagent.test.ts > SubagentService cancellation (RAM session log) > cancels an active child and settles the run as cancelled 19ms
```

(The top-bar regression line `root-shell.component.spec.ts` belongs to S4 and was not touched here.)

### Changed files

- `src/shared/session/info.ts`, `src/shared/index.ts`
- `src/backend/core/tools/McpToolBridge.ts`, `src/backend/core/info/SessionInfoService.ts`, `src/backend/core/info/SessionTaskSource.ts`
- `src/backend/core/subagent/SubagentService.ts`, `src/backend/core/context/wiring.ts`
- `src/backend/plugins/builtin/base.bundle.ts`
- `src/backend/server/controllers/session-info.controller.ts`, `src/backend/server/module.ts`, `src/backend/server/bootstrap.ts`
- `tests/unit/core/info/session-info.test.ts`, `tests/integration/server/session-info.test.ts`
- `workdocs/ai/specs/STATE.md` (AD-104, AD-105), `workdocs/ai/specs/features/session-info/checks.md` (`## Handoff`), `workdocs/ai/specs/features/session-info/REPORT.md`

### Documented symbols

- `src/shared/session/info.ts`: `SessionConnectorState`, `SessionConnectorReason`, `SessionConnectorInfo`, `SessionConnectorsAnswer`, `SessionTaskKind`, `SessionTaskInfo`, `SessionTasksAnswer`, `SessionTaskStopAnswer`, `SessionInstructionFile`, `SessionInstructionsAnswer`, `SESSION_TASKS_UPDATES` (all new, TSDoc).
- `McpToolBridge.ts`: `McpServerConfigLike.enabled`, `McpConnectorFailure`, `describeConnectorFailure`, `connectorFailureMessage`, `McpToolBridge.addServer` (updated), `registerMcpBundle` (updated for per-server failures, `onFailure` and `connectors()`).
- `SessionInfoService.ts`: `SessionInfoParts`, `SessionInstructionsSource`, `SessionInfoService` (`initialize`, `connectors`, `tasks`, `stopTask`, `instructions`).
- `SessionTaskSource.ts`: `SessionTaskSourceDependencies`, `SessionTaskSource` (`check`, `open`).
- `SubagentService.ts`: `onChange`, `activeDescendantTasks`; `ActiveChild.startedAt` documented on the interface field.
- `wiring.ts`: `RegisteredContextLoaders.instructionFiles` and `registerContextLoaders` return doc.
- `SessionInfoController`: class and four route methods.

### Frontend report

Not applicable to S1 to S3: no screen or frontend file was changed; visual verification belongs to S4 to S7.

### Implementer feedback

- The instructions route shows what entered the prompt today: the files loaded once from the server boot `workspaceRoot`, for every conversation; the conversation folder only decides `path`. This is the open question of `plan.md` and should stay visible to the owner.
- `status` is included for HTTP failures other than 401/403 as well; the screen can show the number with the `connection` reason.
- `ended` counts commands from the whole process lifetime (the job registry lives in memory) and durable agents of the conversation; a restart clears the command count, as recorded in the plan assumptions.

## Tokens

- planner: not available
- implementer: not available

## Screen run (S4 to S7)

Baseline at `caf3a5c2`, before the first edit of the screen run (other agents' work is in the tree):

| Gate | Result |
| --- | --- |
| Run shell (`npm run test:frontend -- '**/components/shell/*.spec.ts' '**/pages/workspace/*.spec.ts' '**/services/page-slots.contract.spec.ts'`) | 4 files, 45 tests passed |

### Commits

| Slice | Commit |
| --- | --- |
| S4 | `17d349bc` DECAF-895 feat(workspaces): open the session info from an icon in a floating box |
| S5 | `bd95c5d9` DECAF-895 feat(workspaces): show and stop background tasks, connectors and instructions |
| S6 | `9adaf2d3` DECAF-895 feat(git): give the branch and the changes to the session info |
| S7 | `77278af4` DECAF-895 feat(usage): give the account to the session info |
| S7 | `d7f2fc4b` DECAF-895 feat(memory): say whether memory is on |

### What was built

- **S4.** Region `actions` (shell, `HarnessPageModel`, `PageSlotsService`), shared group `ngx-decaf-harness-info-group`
  (core), registry and box in the workspaces plugin (slots `workspace.info.group` and `workspace.info.environment`),
  groups Environment, Conversation and Cost; the old card, its registration and its texts deleted.
- **S5.** `transport/` (token and client), groups Connectors and Background tasks, instruction files in Environment.
- **S6.** One `DcfHarnessGitInfoService` for the branch line and the Changes group.
- **S7.** Account group (usage); memory line with no component.

**Data shape.** An entry is `{ id, order, labelKey, pluginId, settingsKey?, loadComponent?, injector?, hostInputs? }` in
`group` or `environment`.

### Proof results (final head)

- One `ng test` call with Run shell, box, git and others plus the bottom part: `Test Files 38 passed (38)`, `Tests 291 passed (291)`, 11.8 s.
  It ran with a temporary `tsconfig.spec` that left `plugins/side-panel` out (removed after): the uncommitted specs of
  another agent did not compile then.
- `tsc` of the root and of the application: exit 0. `eslint` of the `Build:` line: exit 0.
- Run rules: `Test Files 33 passed (33)`, `Tests 515 passed (515)`.
- C25: the `git grep` finds nothing; the catalogue check exits 0.
- C15 ✓ draws the actions between the two buttons · C16 ✓ regions of the routed pages (WorkspacePageModel) ·
  C17 ✓ is off without a conversation and says why · C18 ✓ opens with the focus inside · C19 ✓ closes and gives the focus back ·
  C20 ✓ closes when the person leaves · C21 ✓ follows the conversation · C22 ✓ keeps what the old card showed (conversation
  and environment specs) · C23 ✓ one failure stays in its group · C24 ✓ an entry that is off · C26 ✓ rules ·
  C28 ✓ opens an instruction file · C29 ✓ shows the connectors · C30 ✓ follows and stops a task ·
  C31 ✓ says nothing of a program of this computer · C32 ✓ branch and changes from one read ·
  C33 ✓ account of the provider · C33 ✓ memory gives a line and no component · C34 ✓ the two top bar tests, unchanged.
- C27: **not visually verified** (the owner's). No browser; `npm run build` and the live walk were not run.

### Reference Map

- Target: `src/frontend/src/app/components/shell/root-shell.component.html` (block `topToggle`), `plugins/workspaces/src/ui/`.
- Analog, open and close: `plugins/gen-ui/src/ui/components/popover/popover.component.ts:124,130,147`.
- Analog, what a plugin gives with loading, failure and off: `src/ui/harness/workspaces/bottom/bottom.component.html:3,12`.
- Primitives: `DcfOverlayPanelDirective` (`for-angular`), `ngx-decaf-icon`, `ngx-decaf-tooltip`, `ngx-decaf-progress`.
- Look: `panel` in `plugins/core/src/ui/components/menu/theme.ts:90`, `topToggleButton` in `shell/theme.ts:58`.
- Rules: structure test, tokens only, texts in en and pt, `HARNESS_UPDATES` for what arrives by itself.
- Gap: `ngx-decaf-button` has no `aria-disabled`.

The map was not printed before the first edit (run with no reader); it is written here.

### Quality checklist

- Decoration: none added (verified by reading). States: loading, empty, failed, data (verified by specs).
- Keyboard, names, focus, Escape (verified by specs). Contrast, 390 px, dark, targets, cursor, text cut: **not checked**.

### Flagged decisions

- DECISION FLAGGED FOR REVIEW: `tests/unit/structure/slots-entry.test.ts` (outlets and title, five to six) and `usage-plugin-structure.test.ts` (`account` in the component list) were changed vs only the one line of `plugin-list.test.ts` - both list exactly what this delivery adds.
- DECISION FLAGGED FOR REVIEW: files outside the list: those two tests, `components/info-entries/` (one renderer for both places), `components/info/info.registry.ts`, `transport/use-transport.ts`, `memory/src/ui/plugin.spec.ts`.
- DECISION FLAGGED FOR REVIEW: the box draws one new list of entries for each conversation vs a sequence number in each group - a late answer goes to a destroyed component.
- DECISION FLAGGED FOR REVIEW: the icon that is off has 90% opacity and `not-allowed` vs a lighter colour - a lighter one falls under 4.5:1; the difference is small, look at it.
- DECISION FLAGGED FOR REVIEW: the order in Environment is folder, branch, memory, instruction files vs memory last - the lines of the plugins are one block.
- DECISION FLAGGED FOR REVIEW: the changes summary draws nothing until the first answer vs a waiting group - it cannot know there is a repository before it.
- DECISION FLAGGED FOR REVIEW: `AGENTS.md` and `README.md` of the git, usage and memory plugins were not updated vs updating them - git's were being edited by another agent.
- DECISION FLAGGED FOR REVIEW: `package-lock.json` was not updated for the optional peer `@decaf-ts/harness-files` of the workspaces plugin vs updating it - another agent had the lock open and installs are forbidden.

### For `workdocs/ai/design/DESIGN.md` (held by the owner, not edited)

> Top bar of the Workspace page, at the end: bottom part, **session info** (`info-circle`), side panel. The session info
> opens a floating box (320px, look of the menu) with groups separated by a thin line: Environment, Connectors, Changes,
> Background tasks, Conversation, Cost, Account. It is no longer a tab of the right panel.

### For the owner to look at (C27)

Light and dark, wide and 390 px: the icon off (no conversation) and on; the box beside the icon and whole in the window;
a long folder, title and command cut, with the whole text on hover; scroll in a short window; contrast of faded text and of
the icon that is off; Escape, Tab out, click outside; a command of five minutes (`POST /jobs` with `argv` and `sessionId`):
its time goes on, Stop, it leaves and the ended count goes up; an instruction file opening in Files; memory off showing
"Off"; branch and changes after a commit; the account of a provider with a reader.

### Tokens

- implementer (S4 to S7): not available
