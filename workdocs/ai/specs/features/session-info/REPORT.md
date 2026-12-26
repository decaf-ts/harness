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

## Tokens

- planner: not available
