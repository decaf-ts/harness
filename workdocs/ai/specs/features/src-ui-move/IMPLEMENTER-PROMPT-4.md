# Implementer, part 4: each other screen goes to its plugin, and the old place ends

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for part 3. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`. Nobody else works in `src/ui`, `src/frontend` or the documents during this part.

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

## Commit 1 - what the scripts write

```bash
E=workdocs/ai/specs/features/src-ui-move/evidence
node $E/move-ui.mjs --root . --part 3b && node $E/wire-entry.mjs --root . \
  board evals runners projects memory agents studio-workflows session-auto-resume files/undrawn
npm run plugin-list
```

`connections` step 4 deleted `studio/harness-agentic-sse.ts` and changed `workflow` and `recovery`: the rows are of folders and follow. The four type checks and `ng build` pass. `package-lock.json` changes only in `peerDependencies` of the eight plugins: see it with `git diff`, and run no install. Commit these files and nothing else.

`DECAF-895 refactor(plugins): move each screen to the plugin of its capability`

## Commit 2 - what the scripts leave

- **Eight plugins now have a screen.** Seven had no `AGENTS.md`: write it for board, evals, projects, runners, agents, studio-workflows and session-auto-resume (copy the form of `plugins/dummy/AGENTS.md`): what it owns, its boundaries, its tests, and that no route or slot draws its screens today. The class of `plugin.ts` that `wire-entry` writes has the id only: when the plugin has a settings model or a `@panel` in the browser already, use it.
  `./ui` of a plugin with no `./shared` points to its root entry, which exports the server: give it a `src/shared/index.ts` with its contracts when the root reaches Node, as `plugins/dummy` has.
- The list of `plugin-list.test.ts` gains the seven new names, in the order of the folders. A plugin that is off gains nothing on the page: see `provide.ts`, and prove with the spec of the Settings menu that no new section shows.
- Selectors the rules refuse: `ngx-decaf-graph-canvas`, and the four `ngx-decaf-at-file-*` become `ngx-decaf-harness-...`; each a line of `evidence/meant.txt`. READMEs for the folders of evals, runners, integrations and the two pages of studio, each page in a folder of its own only if the rule asks.
- `at-file-composer` is listed in `src/ui/agent/UNUSED.md`, step 1: correct its place there, and `chat-unused.test.ts` must say the truth. It draws the composer of the chat: the link from files to chat goes in the list of `plugin-links.test.ts` with this reason.
- `src/frontend/src/app/services/harness-recovery.*` and `transport/recovery.stream.ts`, when they are still there, take the types of recovery from the plugin: a named exception in `plugin-list.test.ts`, for types only.
- `own-texts.test.ts`: evals, studio, runners and recovery. `at-file-migration.test.ts`, `b1` and `b2`: the folders, and the one spec that the old list left out by its place.

`DECAF-895 refactor(plugins): give the moved screens their rules and guides`

## Commit 3 - the old place ends

- `git rm` `src/ui/harness/{public-api.ts,ng-package.json,README.md}` and `src/ui/files/{index.ts,public-api.ts,ng-package.json}`, once empty of exports; what the README still teaches goes to the plugin that has it.
- `@harness/ui` and `@harness/files` leave the three tsconfigs, the `paths` of `.storybook`, `vitest.config.ts`, `src/frontend/src/vitest.config.ts`, the `@source` of `src/ui/harness` in `tailwind.css`, and every text: comments, READMEs, skills. The `@source` of the stories in `.storybook/tailwind.css` stays.
- `eslint.config.js`: the blocks of `src/ui` keep what still has a file: `agent` (with the chat), `stories` and `testing`. The ones of `src/ui/harness` and `src/ui/files` go with their messages. The rules that held `src/ui` away from back ends hold each `plugins/*/src/ui`: `plugin-rules.ts` has them, see that nothing is lost.
  `chat-move.test.ts` C12, `import-boundaries.test.ts` C11c, `chat-plugin-structure.test.ts` C2 and C4, `src-boundaries.structure.test.ts`, `commands-ownership.test.ts` and `persistent-connections.test.ts` probe the old place: each claim is asked of the place that has the code now. A test that would pass because its folder is empty is corrected, never left.
- `ui-homes.test.ts`: "src/ui holds only what belongs to no plugin", "nothing names the entries of the old place".
- Rules and guides, saying what is true now and nothing of the past: root `AGENTS.md` (decision 7, module map, Frontend, Module boundaries), `src/frontend/AGENTS.md`, `workdocs/ai/project/{instructions,STRUCTURE,CONVENTIONS,CONCERNS}.md` (the decision "A plugin owns its UI" says the move is done), the skills `harness-plugin`, `harness-ui-components` ("What has not moved yet" leaves), `harness-settings`, `README.md`, `PARITY.md`,
  `workdocs/{4-Description,5-HowToUse,architecture,plugin-catalog,plugin-development}.md`, and the skills of `plugins/creator`. `slots-entry.test.ts` and `chat-docs.test.ts` read some of them.
- The ticket stays where it is: the orchestrator closes it.

`DECAF-895 refactor(ui): end the old place of the screens`

## Before the end

C1 to C5, C13 to C17, the whole `npm run test:frontend` once, `npm run test:unit` once (this part changes rules everybody uses), `Build`, `ng build` to `build/part-after`, `first-load.mjs`, `npm run build:plugins` (nothing it makes is committed).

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

Commit everything first. Then write `workdocs/ai/reports/REPORT-src-ui-move-4.md`: base commit and commits, and which one is only the scripts; what moved; every edit by hand, with its reason; the full output of `compare-ui.mjs` and `first-load.mjs`; the output line of each check (C1 to C5, C13 to C17) and of `Build`; number of specs and tests before and after; what got simpler; what the owner must look at
(every page once; Settings: the same sections as before, in the same order; Storybook opens the stories of board, evals, projects, runners, studio and workflow; not opened in a browser by you); documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged. The scripts print the files they change; what they move is in `evidence/move-table.mjs`.

- src/ui/harness/{board,chat,evals,graph,integrations,memory,projects,recovery,runners,studio,workflow,ai}/*
- src/ui/harness/{public-api.ts,ng-package.json,README.md}
- src/ui/files/*
- src/ui/agent/UNUSED.md
- src/ui/testing/{eval-fixtures.ts,fallback-pipe.spec.ts}
- plugins/{board,evals,memory,projects,runners,session-auto-resume,agents,studio-workflows}/{package.json,tsconfig.json,AGENTS.md,README.md}
- plugins/{board,evals,memory,projects,runners,session-auto-resume,agents,studio-workflows}/src/ui/**
- plugins/core/src/ui/undrawn/*
- plugins/files/src/ui/undrawn/*
- plugins/usage/src/ui/transport/cost-client.ts
- src/frontend/src/app/plugins/plugins.generated.ts
- src/frontend/src/app/plugins/tsconfig.browser-app.json
- src/frontend/tsconfig.json
- src/frontend/tsconfig.spec.json
- src/frontend/src/tailwind.css
- src/frontend/src/vitest.config.ts
- src/frontend/src/stories.spec.ts
- vitest.config.ts
- eslint.config.js
- package-lock.json
- tests/unit/structure/*.test.ts
- tests/unit/frontend/harness-ui/*.test.ts
- AGENTS.md
- README.md
- PARITY.md
- src/frontend/AGENTS.md
- workdocs/ai/project/{instructions,STRUCTURE,CONVENTIONS,CONCERNS}.md
- workdocs/ai/skills/{harness-plugin,harness-settings,harness-ui-components}/**
- workdocs/{4-Description,5-HowToUse,architecture,plugin-catalog,plugin-development}.md
- plugins/creator/skills/creator/*/SKILL.md
