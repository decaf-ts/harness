# Implementer, part 2: the rest of the Workspace goes to its plugin

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `workdocs/ai/reports/REPORT-src-ui-move-1.md` ends in `STATUS: DONE`, `REVIEW.md` of this folder has `APPROVED` for part 1, and steps 5 and 6 of `connections` are approved. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`. The server half of `conversation-menu` may run beside you: it does not touch `src/ui`, and you do not touch `src/backend`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md`; in this folder `plan.md`, `checks.md`, `REPORT.md`, `evidence/MAP.md`, `evidence/TRIAL.md`, and the reports of the parts before (`workdocs/ai/reports/REPORT-src-ui-move-*.md`).
The code may have moved since 2026-12-26: search again (CodeGraph, or `graphify query`, before `grep`) and trust the code.

Nothing a person sees or does changes: same look, texts, shortcuts, test ids, behaviour.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`)

1. `harness-plugin`, with `references/decorators.md`
2. `harness-ui-components`, with `references/which-component.md` and `references/transport.md`
3. `harness-settings`
4. `decaf-angular`, `decaf-angular-component`, `decaf-angular-providers`, `decaf-angular-testing`
5. global, when your harness has them: `typescript`, `vitest`, and `spec-lean` (its `references/build.md`)

## Steps of the playbook (refactoring)

1. Commit the pin first; it passes on the base.
2. Subtraction commit: delete what the list names.
3. Reshape in small behaviour-preserving steps, the pin green after each. For an API reshape, migrate every caller and delete the old API in the same wave: no shims, no parallel old and new paths. Spot-check each rename against the files (strings, prose, back-references).
4. Equivalence proof on the real artifact: the pin, plus for a larger reshape a script that diffs old and new outputs or a recorded baseline replayed against the new code.
5. Report in `REPORT.md`: the structure that changed, the pin, the equivalence proof, what got simpler (fewer layers, fewer branches, smaller mutable scope), `## Tokens`.

The pin of this part is every spec that exists, green at your base, and `evidence/compare-ui.mjs`; there is nothing to delete first. Your report goes to `workdocs/ai/reports/` (see End), not to `REPORT.md`.

## Before the first edit

- `git status --short`: what others changed is not yours. `git rev-parse HEAD > workdocs/ai/specs/features/src-ui-move/evidence/part-base` (not committed). `evidence/meant.txt` starts empty for this part.
- Build the client to `build/part-before`: `cd src/frontend && npx ng build --configuration production --output-path ../../build/part-before --stats-json`. `build/` is ignored by git.
- Run once, and write the numbers in the report: `npm run test:frontend`; `npx vitest run tests/unit/structure tests/unit/frontend`. What fails now is not yours; compare by name.
- Read `evidence/move-ui.mjs`, `evidence/move-table.mjs` and `evidence/wire-entry.mjs` whole.

## Commit 1 - the contract of the page

`node workdocs/ai/specs/features/src-ui-move/evidence/prepare-2.mjs --root .` writes `workspace-page.ts` (`HARNESS_WORKSPACE_PAGE`) and `workspace-composer.ts`, puts the token in files, git, terminal and in the specs of the core, and binds it in `app.config.ts`. Read its result line by line: this is the one part of the move that is not only a move.

- The members of `HarnessWorkspacePage` are what files, git and terminal read today. When one of them reads another member now, add it; when a member has no reader, take it out.
- `inject(WorkspaceService, { optional: true })` always found the service, which is given in the root. The token is found only where somebody binds it. Look for every place that builds an injector without `app.config.ts` (stories, specs, the mock application) and see that the optional ones do not become silent `null`s: `pull-request.service.ts` closes its dialog on a change of conversation, and `terminal.component.ts` knows by it whether it is on screen. Write the missing test for each of the two if none fails when the token is not bound.
- The four type checks and `Run page` of `checks.md`.

`DECAF-895 refactor(workspaces): plugins ask the open page by a contract`

## Commit 2 - what the script writes

```bash
E=workdocs/ai/specs/features/src-ui-move/evidence
node $E/move-ui.mjs --root . --part 2 && node $E/wire-entry.mjs --root . workspaces/undrawn
```

`move-ui` refuses a file with edits that are not committed: wait for their author. A line `look:` is a thing it could not decide: solve it in commit 3. When the table names a file that is no longer there, correct the table and say it. The four type checks pass; commit these files and nothing else.

`DECAF-895 refactor(workspaces): move the page of the Workspace to its plugin`

## Commit 3 - what the script leaves

- Specs and READMEs the structure rules ask for: a spec for the approval selector, the top bar and the workspace card (`harness-workspaces-card.component.ts` goes to a folder of its own, or keeps its spec beside it: the rule accepts one spec for each file); a README for the approval selector, the top bar and the undrawn conversation page. The card is exported by `public-api.ts`. The specs prove what the component does today, not its classes.
- A README in `plugins/workspaces/src/ui/undrawn`: what each part was for, that nothing draws it, why the `package.json` says `sideEffects: false`, and that the owner decides whether it goes.
- `plugin-list.test.ts`: `app.config.ts`, `AppRoutes.ts`, the two transports, Home and the Workspace page take names of the workspaces plugin. Widen the two contracts of that plugin by exactly these names.
- `settings-empty-state.test.ts`: the list of workspaces, as the list of conversations in part 1.
- `own-texts.test.ts`: `workspace.service.ts` and `workspace-session-model.ts`; the approval modes are declared in `workspace-composer.ts` now.
- `chat-split.test.ts` C25 forbids the chat to name `WorkspaceService`: a comment of `workspace-composer.ts` or `chat-engine.ts` must not, before they move in part 3.
- `b1` to `b18`: `baselineOf` already reads `moved-folders.json`; see that no folder counts zero.
- `ui-homes.test.ts`: "only the workspaces plugin and the application name WorkspaceService".

`DECAF-895 refactor(workspaces): give the moved page its tests and its rules`

## Before the end

C1 to C5, C9, C10, the whole `npm run test:frontend` once, `Build`, `ng build` to `build/part-after` and `first-load.mjs`. The integration tests that start the client side: `tests/integration/frontend/session-follow.test.ts`, `session-list-live.test.ts`, `harness-agent-chat-transport.test.ts`. Then `AGENTS.md` (module map), `plugins/workspaces/{AGENTS.md,README.md}`, `plugins/{files,git,terminal}/AGENTS.md`, `src/frontend/AGENTS.md`,
`workdocs/ai/skills/harness-plugin/SKILL.md` (it names `src/ui/harness/workspaces/bottom`), `workdocs/ai/skills/harness-ui-components/references/transport.md`, `workdocs/ai/specs/STATE.md` (a new `AD-` row for door 2, with the next free number), `PARITY.md`, and the documentation comments of what moved.

## Working rules

- The owner refuses excess: no option, class or file the plan does not name. A rename that no structure rule asks for is not made.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file with a change that is not yours: leave it out, or commit only your part, and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start (`ps`), and wait. Between commits run only what you touched.
- Never loosen a rule of a structure test nor add to its table of pending work; the exceptions named above are the only ones. After each commit run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- What failed before you is in `evidence/TRIAL.md`, "What fails without the move": compare by name, and run it at your base when a failure is not there.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm`), `amend`; opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; editing `src/ui/agent` beyond the import lines the script writes.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-src-ui-move-2.md`: base commit and commits, and which one is only the scripts; what moved; every edit by hand, with its reason; the full output of `compare-ui.mjs` and `first-load.mjs`; the output line of each check (C1 to C5, C9, C10) and of `Build`; number of specs and tests before and after; what got simpler; what the owner must look at
(a conversation opened, started, archived and left; two tabs; change of workspace; draft, queue and attachments after a reload; approvals; the files, git and terminal panels following the conversation; the Home page; the new workspace dialog; not opened in a browser by you); documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged. The scripts print the files they change; what they move is in `evidence/move-table.mjs`.

- src/ui/harness/workspaces/*
- src/ui/harness/public-api.ts
- src/frontend/src/app/app.config.ts
- src/frontend/src/app/AppRoutes.ts
- src/frontend/src/app/pages/home/HomePageModel.ts
- src/frontend/src/app/pages/workspace/WorkspacePageModel.ts
- src/frontend/src/app/transport/harness-agent-chat.transport.ts
- src/frontend/src/app/transport/harness-agent-command.transport.ts
- plugins/workspaces/src/ui/shell.ts
- plugins/workspaces/src/ui/public-api.ts
- plugins/workspaces/src/ui/{services,helpers,components,undrawn}/*
- plugins/files/src/ui/services/chat.service.ts
- plugins/git/src/ui/helpers/host.service.ts
- plugins/git/src/ui/helpers/pull-request.service.ts
- plugins/git/src/ui/components/worktree-toggle/worktree-toggle.component.ts
- plugins/terminal/src/ui/panel/terminal-panel.service.ts
- plugins/terminal/src/ui/components/terminal/terminal.component.ts
- plugins/core/src/ui/plugin/provide.spec.ts
- tests/unit/structure/{plugin-list,settings-empty-state,own-texts,ui-homes}.test.ts
- tests/unit/frontend/harness-ui/moved-folders.json
- AGENTS.md
- PARITY.md
- src/frontend/AGENTS.md
- plugins/{files,git,terminal,workspaces}/AGENTS.md
- plugins/workspaces/README.md
- workdocs/ai/skills/harness-plugin/SKILL.md
- workdocs/ai/skills/harness-ui-components/references/transport.md
- workdocs/ai/specs/STATE.md
