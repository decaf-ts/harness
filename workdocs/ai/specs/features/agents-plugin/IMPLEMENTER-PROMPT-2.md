# Implementer, slice 2: the plugin, its routes and its settings, server side

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it.
Start only when slice 1a, the server half of `conversation-menu` and step 5 of `connections` are committed and approved. It is meant to end **before** part 4 of `src-ui-move` starts: that part then takes the screens straight to this folder. When part 4 already ran, the slice still holds: the folder is renamed with its `src/ui`, and the selectors, paths, `@source`, texts and `plugins.generated.ts` that carry the old name follow, with the specs of its screens as the pin. The orchestrator may open this gate in the message that dispatches this page. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.
It may run beside slices 1b, 1c, B05 and B11, and beside parts 1 and 2 of `src-ui-move`. Never beside its parts 3 and 4, nor beside step 6 of `connections` while both have a change in `package.json`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` (C32 to C36) and `REPORT.md`. Build only this slice.
The code may have moved since 2026-12-26: query CodeGraph, or `graphify query`, before `grep`, and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`; global ones by the Skill tool)

1. `harness-plugin`, with `references/{decorators,persistence,feature-end-to-end}.md`
2. `harness-settings`, with `references/{model,saving}.md`
3. global: `typescript`, `vitest`, `security-check`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once, for the right reason.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice in `checks.md` (C32 to C36) and its `Build` line, and the existing tests of the area that `checks.md` names. The live scenario is the test named there, on the real server; the browser is the owner's.
4. Write the report.

## What the code has today

- `plugins/studio-agents`: `src/index.ts` and `src/contracts.ts`, 190 lines that announce four screens nobody draws. No `src/ui`, no `AGENTS.md`.
- `plugins/dummy` is the layout to copy; `plugins/side-panel` is a locked plugin with one settings model: its bundle, service and controller are the nearest example.
- `src/backend/core/config.ts`: `DEFAULT_ENABLED_PLUGINS`, `RENAMED_PLUGINS`, `LOCKED_PLUGINS`, each with a documentation comment that lists the names.
- The controllers of the core are mounted before those of the plugins (`src/backend/server/module.ts:218-255`), and `AgenticRunController` answers `/agents/runs*`: it stays there.
- `AgenticRunService.initialize` and `AgentProfileService.configureTestBenchLimits` have no caller in the product.
- A built plugin cannot import the core: it reaches the services by key (`Service.get("harness-agent-profiles")`), with the few types it needs written in `src/backend/contracts.ts`, as `plugins/commands/src/backend/contracts.ts` does.

## What to build

1. `git mv plugins/studio-agents plugins/agents`; package `@decaf-ts/harness-agents`, id `agents`; layout of the dummy, without `src/ui`, which part 4 of the move and slice 3 bring. The old bundle and its announcements go away, with `tests/unit/plugins/studio-bundles.test.ts` for its half.
2. `config.ts`: the package in the default list and in the locked one, the old name in `RENAMED_PLUGINS`; the comments, root `AGENTS.md` and `README.md` say so.
3. Every place that names the old package or id: search `studio-agents` and `studio.agents` in `src`, `plugins`, `tests`, `bin`, `package.json`, `workdocs/plugin-catalog.md` and `PARITY.md`. **Not** `workdocs/ai/specs/features/src-ui-move`: tell the orchestrator, in the report, that `evidence/move-table.mjs` (line of `studio`), the command and the lists of `IMPLEMENTER-PROMPT-4.md` have to say `agents`.
4. The controller moves to the plugin with its guard and checks, with `settings` and `tools` before `:id`; it leaves `module.ts`. The routes of the core that the device list names keep their addresses.
5. `AgentsSettings` (door of the plan, table `harness_agents_settings`, `@expose("never")`), its service and controller; at the start and after each save the values go to `AgenticRunService.initialize` and `configureTestBenchLimits`. `initialize` learns `maxOutputTokens` in slice 1c: send it anyway, and do not change that file. Over the ceiling of the environment is `400` with the field.
6. The `package-lock.json` changes only in the lines of this package: write them by hand, run no install, and say so.

Traps: the link of the package in `node_modules` still has the old name, and only an install makes the new one: when a test needs it, use the discovery by folder (`pluginDirs`) that the other tests use, and tell the orchestrator that the owner has to run an install: until then the server may not find the package by its new name, and `/agents`, which left the core, does not answer. Slice 3 waits for that install. The tests that count the locked or default plugins change by one name. `live-route-coverage.test.ts` and `remote-device-routes.test.ts` ask every route of the running server. When `agents` is turned on for who had the old one off, that is the word of the owner.

## Working rules

- The owner refuses excess: no option, class or file the plan does not name. He also refuses a caller that goes around the owner of a decision: here `AgentProfileService.runtimeOf` is the only one that says what an agent is when it runs.
- Others work in the same tree. Part 3 of `src-ui-move` asks for the tree alone: while it runs, do not start, and if it starts while you work, finish the commit you are in and wait. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file with a change that is not yours (today `PARITY.md`, `src/backend/core/AGENTS.md`, `workdocs/ai/specs/STATE.md`, among others): do not edit it, since a commit by path takes the whole file. Write in the report the exact lines it needs, for the orchestrator to apply once that work is committed. When it is a code file you cannot do without, stop at it and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start (`ps`), and wait. Between commits run only what you touched.
- Never loosen a rule of a structure test nor add to its table of pending work. After each commit that touches a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- A failure that was there before you: prove it at your base in a copy made with `mktemp -d` outside the repository (never write through a link to `node_modules`), and say it. It is not yours to fix.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`. Services take trailing contextual arguments and `logCtx`. State only through the decaf persistence.
- Update the documentation comments of what you touch, and give each new public symbol its own. Update `PARITY.md` and the `AGENTS.md` of each folder whose rules change.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm`), opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`.
- The repository is public: no private name, token, path outside it, or name of a reference application in a committed file, and no recipe of a security fault: say what now holds, never how it was passed. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first, then the doors of the plan that this slice makes true go to `workdocs/ai/specs/STATE.md` with the next free number (or to the report, when that file has the work of another). Then write `workdocs/ai/reports/REPORT-agents-plugin-2.md` (ignored by git): base commit and commits; each file and why; the output line of each check (C32 to C36), of `Build` and of the area; the documented symbols; the flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed.
Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- plugins/agents/
- plugins/studio-agents/
- src/backend/core/config.ts
- src/backend/server/module.ts
- src/backend/server/controllers/agents.controller.ts
- src/shared/constants/plugin-icons.ts
- src/ui/harness/shell/harness-destinations.ts
- src/frontend/src/assets/i18n/{en,pt}.json
- plugins/extensions-marketplace/src/catalog.ts
- package.json
- package-lock.json
- tests/integration/server/agents-plugin.test.ts
- tests/unit/plugins/studio-bundles.test.ts
- tests/unit/server/boot-config.test.ts
- tests/integration/server/live-route-coverage.test.ts
- tests/integration/server/remote-device-routes.test.ts
- tests/integration/server/saa-3804-background-flows.test.ts
- tests/integration/server/fixtures/p9v-plug-rows.ts
- tests/e2e/harness-p9v-server.mjs
- workdocs/plugin-catalog.md
- AGENTS.md
- README.md
- PARITY.md
