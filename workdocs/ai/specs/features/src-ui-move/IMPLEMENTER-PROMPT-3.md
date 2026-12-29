# Implementer, part 3: what many plugins use goes to the core

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for part 2 and `conversation-menu` is committed and approved. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`. **Nobody else works in the tree during this part**: it changes imports in 23 plugins. When `git status --short` shows a product file changed by somebody, wait; after 30 minutes, `STATUS: BLOCKED`.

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
node $E/move-ui.mjs --root . --part 3a \
  && node $E/wire-entry.mjs --root . core/common core/undrawn && node $E/finish-3a.mjs --root .
```

- `finish-3a` belongs to this commit: without it the build finds no styles, and the first load gains what nobody draws. It throws when the text it looks for is not there: then do by hand what its comments say.
- `src/ui/harness/live` is gone after `connections` step 4: `nothing at src/ui/harness/live` is expected. So may others be; correct the table and say it.
- What `conversation-menu` and `connections` added since the trial is moved by the row of its folder. Look in the output for a new file of the Workspace that stayed in `src/ui`.
- The four type checks and `ng build` pass. Commit these files and nothing else.

`DECAF-895 refactor(core): move what many plugins use to the core plugin`

## Commit 2 - what the scripts leave

- **The resize handle**: `app-shell-resize-handle` becomes `ngx-decaf-harness-resize-handle`, with `@Dynamic()` and a spec of what it does (keys, drag, limits, names); five templates draw it (shell right and footer, side panel, chat, git). `ngx-decaf-run-graph-mini` becomes `ngx-decaf-harness-run-graph-mini`. Each is a line of `evidence/meant.txt`.
- `public-api.ts` of the core exports the four components of `ui/common` too, since the rule reads that file: `export *` from `./common` at its top, and no name twice.
- A README in `plugins/core/src/ui/undrawn`, as in part 2.
- `harness-scoped-panel-contrast.spec.ts` reads its files by its own place. `composer.component.spec.ts` of the chat wants the helpers of mentions, and not an entry: the claim is now that they come from `ui/common`. `theme-palette.service.spec.ts` reads `tokens.css`. `tokens-css.test.ts` C1 (the styles of `angular.json`), and C30 reads the variables in the old commit through `baselineOf`.
- `own-texts.test.ts`: `api/types.ts` and `ai/types.ts` (`cost-types.ts`). `at-file-migration.test.ts`: only the helpers moved.
- `chat-split.test.ts` C25: no comment of the two files that went to the chat names the service.
- `slots-entry.test.ts`, `file-preview-markdown.test.ts` and `chat-plugin-structure.test.ts` name entries of the core: the light ones stay light. `ui/common` imports no settings component, and `ui/slots`, `ui/menu` and `ui/markdown` still import nothing of the core outside their folders.
- `plugins/creator` scaffolds a plugin with `@harness/ui` in its text (`src/backend/console/scaffold.ts`, its skills and `creator-console-scaffold-runtime.test.ts`): a new plugin takes `@decaf-ts/harness-core/ui/common`.
- A new `tests/unit/structure/plugin-links.test.ts`, "no plugin takes a new one": the links of `evidence/MAP.md`, read from the imports of product files (specs and stories apart), type-only ones included. It fails on a link that is not in the list, and on a listed one that is gone. The core has none.
- `eslint.config.js`: `src/ui/stories/pages/mock-app.spec.ts` takes `HARNESS_CHAT_ENGINE` from `@decaf-ts/harness-chat/ui/shell` now. The mock application mirrors the real one, which reads that entry: allow it in the block of the stories and the test support, and nowhere else.
- `src/frontend/ui` is a link to `src/ui` that only the icons used: `git rm` it when nothing else reads it.

`DECAF-895 refactor(core): give what moved its rules and its tests`

## Before the end

C1 to C5, C11, C12, the whole `npm run test:frontend` once, `Build`, `ng build` to `build/part-after`, `first-load.mjs`, `diff -r` of the two `browser/assets`, `npm run build:plugins` (nothing it makes is committed), `npx vitest run tests/unit/plugins/creator-scaffold.test.ts plugins/creator/tests`. Then the module map of `AGENTS.md`, `plugins/core/{AGENTS.md,README.md}`, the `AGENTS.md` of each plugin that names a moved thing,
`DESIGN.md` and the styles documents that name `src/ui/harness/styles`, the skills `harness-ui-components` (where a component goes, tokens, transport), `harness-plugin` and `harness-settings`, `workdocs/architecture.md`, `workdocs/plugin-development.md`, `workdocs/5-HowToUse.md`, `workdocs/ai/specs/STATE.md` (doors 1 and 4), `PARITY.md`, and the documentation comments of what moved. `DESIGN.md` and `bin/` read paths of styles: `tests/unit/design-md.test.ts`.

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

Commit everything first. Then write `workdocs/ai/reports/REPORT-src-ui-move-3.md`: base commit and commits, and which one is only the scripts; what moved; every edit by hand, with its reason; the full output of `compare-ui.mjs` and `first-load.mjs`; the output line of each check (C1 to C5, C11, C12) and of `Build`; number of specs and tests before and after; what got simpler; what the owner must look at
(every page once in light and dark; the palettes; each dialog; the side panel dragged by its edge; Settings of each plugin; the icons of the chat and of the providers; an image attached; a file added to the chat; dictation; not opened in a browser by you); documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged. The scripts print the files they change; what they move is in `evidence/move-table.mjs`.

- src/ui/harness/{api,modal,path-input,plugins,settings,shell,theme,command-palette,attachments,styles,assets,live}/*
- src/ui/harness/{evals/types.ts,ai/types.ts,memory/harness-memory.types.ts,types.ts,public-api.ts}
- src/ui/harness/workspaces/*
- src/ui/harness/projects/harness-scoped-*
- src/ui/harness/graph/{run-graph-mini,graph-layout.ts}
- src/ui/files/{utils,types}.ts
- plugins/core/src/ui/{common,public-api,shell}.ts
- plugins/core/src/ui/{api,attachments,components,directives,mentions,plugin,preferences,styles,theme,undrawn,workspace}/*
- plugins/chat/src/ui/services/{chat-engine,workspace-composer}.ts
- plugins/gen-ui/src/ui/components/node/node.component.ts
- plugins/*/src/ui/**/*.ts (imports)
- src/frontend/src/app/**/*.ts (imports)
- src/frontend/src/assets/harness/icons/*
- src/frontend/angular.json
- src/frontend/tsconfig.json
- src/frontend/tsconfig.spec.json
- src/frontend/src/app/plugins/tsconfig.browser-app.json
- vitest.config.ts
- eslint.config.js
- .storybook/main.ts
- .storybook/setup.ts
- plugins/creator/src/backend/console/scaffold.ts
- plugins/creator/skills/creator/*/SKILL.md
- tests/unit/structure/*.test.ts
- tests/unit/frontend/harness-ui/*.test.ts
- tests/unit/design-md.test.ts
- AGENTS.md
- PARITY.md
- plugins/*/AGENTS.md
- workdocs/ai/design/DESIGN.md
- workdocs/ai/skills/{harness-plugin,harness-settings,harness-ui-components}/**
- workdocs/{architecture,plugin-development,5-HowToUse}.md
- workdocs/ai/specs/STATE.md
