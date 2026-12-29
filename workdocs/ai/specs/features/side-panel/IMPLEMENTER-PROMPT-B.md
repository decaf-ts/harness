# Implementer: the side panel, step B: the switch

You make `plugins/side-panel` the only side panel of the application, with three settings, and delete `src/ui/harness/right-panel`. Nothing a person does today may stop working.
Root of the repository, branch `refactoring`, in place: no worktree, no other branch. **You work alone and nobody answers questions.** Others work in the same tree at the same time.

Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md`; in this folder `plan.md` (what and why), `checks.md` (the proofs), `REPORT.md` (the part of step B), the section "Re-review 2" of `REVIEW.md`; `plugins/side-panel/` whole; `src/ui/harness/right-panel/` by `git diff --no-index` against it.
Search with CodeGraph (`codegraph explore "<names>"`) or `graphify query` before `grep`.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`)

1. `harness-plugin`, with `references/decorators.md` and `references/persistence.md`
2. `harness-settings`, with `references/model.md` and `references/saving.md`
3. `harness-ui-components`
4. `decaf-angular`, `decaf-angular-component`, `decaf-angular-testing`
5. global, when your harness has them: `spec-lean` (`references/build.md`), `vitest`, `typescript`

## Steps of the playbook (refactoring)

1. Commit the pin first; it passes on the base.
2. Subtraction commit: delete what the list names.
3. Reshape in small behaviour-preserving steps, the pin green after each. For an API reshape, migrate every caller and delete the old API in the same wave: no shims, no parallel old and new paths. Spot-check each rename against the files (strings, prose, back-references).
4. Equivalence proof on the real artifact: the pin, plus for a larger reshape a script that diffs old and new outputs or a recorded baseline replayed against the new code.
5. Report in `REPORT.md`: the structure that changed, the pin, the equivalence proof, what got simpler (fewer layers, fewer branches, smaller mutable scope), `## Tokens`.

Here: the pin exists (the specs), and the only one missing, C4, is the first test of slice 1. The subtraction is inside the switch: the owner wants it in **one** commit. The equivalence proof is C15 and C21. Every new behaviour has its test written before the code and seen failing for the right reason.

## Before the first edit

- `git status --short`. What others changed is not yours: do not touch, stage, format, restore or commit it.
- `git log --oneline 4819db4c..HEAD -- src/ui/harness/right-panel plugins/side-panel`. It was empty of anything to bring when this was written; if the old folder changed since, bring the change to the plugin, with its test, in slice 1.
- Write your `HEAD` as the base commit in `REPORT.md`, run the baseline named there and write its results.

## Slice 1 - a tab belongs to its page (C1 to C4)

Only `plugins/side-panel/src/ui`.

- **C4 first**, on the code as it is: `dragstart` on a tab, `dragover` with `clientX` in the right part of a panel whose `getBoundingClientRect` answers 400 by 300, `drop`. One `dataTransfer` object for the three (`types`, `getData`, `setData`), put on plain events with `Object.defineProperty`. Two strips; then a drop on a strip: one again. It passes at once: it is the pin.
- **Whose tab it is**: one public method in `services/state.service.ts`, for an open tab's `context` and for a closed tab, both with `workspaceId` and `page`. With a workspace, the workspace decides; with none, the page, which must exist and be the same object. `ofWorkspace` of the component leaves; its callers use it.
  `ClosedRightPanelTab` gets `page`, `remember` fills it, `mapClosed` uses the method. Do not leave a second comparison.
- **`fillPath`**: the last clause stays; the effect that calls it also reads `this.store.key()`. In the contract, `RightPanelPage.workspacePath` says: the folder of the session on screen, `undefined` until it is known.
- **Guests**: in `showGuests`, before `addTo`: a guest whose key is not the one on screen, and whose session has no tab yet, waits. The effect already reads the key and runs again. A session that has a tab lends its context, as today. Then `addTo` never guesses: simplify what is left without use.

Commit: `DECAF-895 fix(side-panel): tell whose tab it is by its page`

## Slice 2 - the settings (C5 to C13, without C10)

Only `plugins/side-panel`, `package-lock.json` and `evidence/lock.mjs`. C10 comes with the switch: until then the shell reads the old state service. The plugin is still a reference, so nobody uses this yet.

Server and model, copied from `plugins/dummy` (`src/shared/models/DummySettings.ts`, `src/backend/settings.{service,controller}.ts`, `src/backend/bundle.ts`, `tests/unit/bundle.test.ts`) and cut to what is needed:

- `src/shared/constants/tables.ts`: `SIDE_PANEL_SETTINGS_TABLE = "harness_side_panel_settings"`. `src/shared/models/SidePanelSettings.ts`: `DEFAULT_SIDE_PANEL_SETTINGS` = `{ id: "side-panel", closedTabs: 8, openInNewConversation: false, closeWithLastTab: true }`; the model with
  `@panel({ id: "side-panel.settings", slot: "sidebar", title: "sidePanel.settings.title", description: "sidePanel.settings.description", order: 55 })`; `closedTabs` with `@required() @min(0) @max(50)` and `type: "number"`; the other two with `switcher: true`; a label and a `helperText` each, by key. `src/shared/index.ts` exports both.
- `src/backend/settings.service.ts` (`@service("harness-side-panel-settings")`): the table of rules, one change at a time, the default for a field an older row lacks, `400` with the name of the field. `settings.controller.ts`: `@Controller("side-panel")`, `GET` and `PUT` `settings`. Both exported by `src/backend/index.ts`; `src/index.ts` also exports `./shared/index.js`.
- `src/backend/bundle.ts`: `expose("never")(SidePanelSettings)`, the model and the controller, each inside `ctx.effect`. No `registerAlways`: the plugin is never off.
- `package.json`: `exports` gets `./shared`, and `./ui` points to `./dist/shared/index.js`, as in the dummy; `capabilities` `["panels", "models", "services", "controllers"]`; `decaf.plugin.settings` repeats the `@panel`; `scripts` `test` and `test:unit` as the chat;
  the new peers with the versions of the dummy, all optional (`@decaf-ts/core`, `db-decorators`, `decoration`, `decorator-validation`, `for-nest`, `harness-plugin-sdk`, `ui-decorators`, `@nestjs/common`). Only peers: the script of the lock writes only them.
- `src/ui/i18n/{en,pt}.json`, under `sidePanel.settings`: title "Side panel" and "Painel lateral", the texts of the plan, and a sentence of help for each. Plain words, for who uses it.

Screen:

- `services/state.service.ts`: a signal `settings` with the three values, the defaults until they are read. `PANEL_RECENTLY_CLOSED_MAX` leaves; `remember` and the list "New tab" shows are both cut by `settings().closedTabs`.
- **Open in a new conversation**, an effect in the same service: with the setting on, when the key starts with `draft:`, is not `draft:` alone (the shell reads that as "still loading") and its stored `open` is `undefined`, it stores `open: true`. Do not change `isOpen()` for this: every old conversation would open.
  Stored, it makes `showPanel` give the "New tab" and `adopt` take the open state into the conversation. It reads the setting, so one that arrives late works.
- **Close with the last tab**, in `shutIfEmpty` of the component: on, as today. Off: leave a panel whose stored `open` is `false` alone; else store `open: true` (one opened only by its tabs has nothing stored and would close by itself) and, when it is the one on screen, call `handleAddTab()`.
- `plugin.ts`: `settings`, `texts`, and `start()` with one effect. It reads `store.key()` **before** any `return`, or it stops listening; with the key not `draft:` alone and nothing read yet, it calls `loadSettings` once with the address and token of the application; a failure lets the next key ask again. `loadSettings` and `saveSettings` hand the answer to the state service.
  `saveSettings` turns `closedTabs` into a number and leaves a blank one and the `id` out, as the dummy does.
- `shell.ts` still reaches no component.

`evidence/lock.mjs`: make it write, and `--check` compare, the entries of `package-lock.json` for the root and for every plugin whose manifest this work changes (`dependencies`, `devDependencies`, `peerDependencies`, `peerDependenciesMeta`), keeping the order of keys of the file. Run it after each change of a manifest. `git diff --stat -- package-lock.json` must show only those entries.
`tests/unit/bundle.test.ts` of the plugin: C5, C6, C7. New `src/ui/plugin.spec.ts`: C12.

Commit: `DECAF-895 feat(side-panel): let a person choose how the panel opens and closes`

## The door of the switch

Go on only when the three are true; look again every 10 minutes, for at most 2 hours, doing nothing else in the repository meanwhile. After that finish slice 4 with what there is, and end with `STATUS: BLOCKED - <what is missing>`.

1. `src/frontend/src/app/plugins/inspector-panel.registration.ts` does not exist and the commit that deleted it is in the branch (slice S4 of the session info).
2. `git status --short` shows nobody else's work in a file the switch changes.
3. `git diff 4819db4c HEAD -- src/ui/harness/right-panel` has nothing the plugin lacks.

## Slice 3 - the switch, in ONE commit (C10, C14 to C22)

The list of files is in the plan, made on 2026-12-26. **The search you run now is the truth**, with what others added meanwhile:

```bash
git grep -nE "harness/right-panel|right-panel\.registry|HarnessRightPanel(Component|StubComponent)|DcfHarnessRightPanelStateService|ngx-decaf-harness-right-panel" -- . ":!graphify-out" ":!workdocs/ai/specs" ":!workdocs/ai/tasks" ":!workdocs/ai/artifacts" ":!workdocs/ai/reports" ":!workdocs/ai/analisys"
git grep -nwE "(acknowledge|clear|forget|mayLeave|on|pending|register|request|set|update)RightPanel[A-Za-z]+|rightPanel(Entries|Guests|Request)|RightPanel(Entry|Guest|Instance|Request|RestoredTab|Tab|TabAction|TabContext|TabMatch|Update)|SessionPanelState" -- src plugins tests ":!plugins/side-panel" ":!src/ui/harness/right-panel"
```

1. **Move**, with `git mv` and their specs: `lazy-component` and `plugin-activity` to `src/ui/harness/plugins/`; `leave-workspace.guard` to `src/ui/harness/workspaces/`. `@harness/ui` goes on exporting the same names. Correct who imports them by path (`test-setup.ts`, the registries of `src/ui/harness/workspaces/`, `bottom/`).
2. **Turn on.** `plugins/side-panel/package.json`: `reference` and `private` leave. `src/backend/core/config.ts`: last of `DEFAULT_ENABLED_PLUGINS` and of `LOCKED_PLUGINS`, and the two comments that list the plugins. Root `package.json`: `"@decaf-ts/harness-side-panel": "^0.1.0"` in `dependencies`, `plugins/side-panel` in `build:plugins`, both in order.
   An optional peer `^0.1.0` of it in browser, files, git, terminal and workspaces. Then the script of the lock.
3. **Resolve.** `/ui`, `/ui/shell` and `/ui/registry` (`src/ui/public-api.ts`, `shell.ts`, `registry.ts`) in `paths` of `src/frontend/tsconfig.json`, `tsconfig.spec.json` and `src/app/plugins/tsconfig.browser-app.json`, the last one with its `include` (`src/ui`, `src/shared`) and `exclude` of specs; the same three as aliases in `vitest.config.ts`;
   the `@source` line in `src/frontend/src/tailwind.css`. Then `npm run plugin-list`. No link in `node_modules` is needed: do not make one.
4. **The Workspace gives its page**, in `start()` of `plugins/workspaces/src/ui/plugin.ts`, beside what is there:

```ts
const injector = inject(Injector);
// Built by the first reading, as before; untracked, as the service creates effects and a `computed` may be who reads.
const workspaces = (): WorkspaceService => untracked(() => injector.get(WorkspaceService));
destroyRef.onDestroy(
  registerRightPanelPage({
    sessionId: () => workspaces().activeSessionId(),
    draftSessionId: () => workspaces().draftSessionId(),
    workspaceId: () => workspaces().activeWorkspaceId(),
    workspacePath: () => workspaces().activeWorkspace()?.path,
    hasSession: (id) => workspaces().sessions().some((session) => session.sessionId === id),
  })
);
```

5. **Change the imports**, and the two class names (`DcfHarnessSidePanelTabsComponent`, `DcfHarnessSidePanelStateService`): `src/ui` from `@decaf-ts/harness-side-panel/ui/registry` only; plugins and application from `/ui/shell`; `WorkspacePageModel` from `/ui`, with `registrant: "harness-side-panel"`. The selector in `src/frontend/src/global.scss` becomes `ngx-decaf-harness-side-panel-tabs`.
   `panel-stubs.registration.ts`: `component: DcfEmptyStateComponent` with `data: { showIcon: false, title: 'harness.workspace.rightPanel.stub.title', subtitle: 'harness.workspace.rightPanel.stub.hint' }`.
6. **Specs of the users.** Imports and names. The ones that mount the panel give a page: by the workspaces plugin when they start it (`provide.spec.ts`, `plugin-panels.spec.ts`), else with `registerRightPanelPage` over the signals they already have, and its disposer at the end. A mock of the Workspace that lacks a member is completed. **No expectation changes**; one that has to is a regression of yours, or a decision to flag.
   New: C20 in `plugins/workspaces/src/ui/plugin.spec.ts`, and C10 in `root-shell.component.spec.ts`.
7. **Node tests.** `plugin-list.test.ts`: the new package in the list, in order; `references` back to the dummy; one contract, `SIDE_PANEL_CONTRACT`, for imports from `@decaf-ts/harness-side-panel/ui` and `/ui/shell`, beside the others and in the same chain. `boot-config.test.ts`: the default lists and the locked one. `settings-manifests.test.ts` and `settings-number-required.test.ts`: one row each.
   `tests/unit/plugins/browser/structure.test.ts`: allow the two entries, as it does the core. New `tests/integration/server/side-panel-plugin.test.ts`, on the model of `chat-plugin.test.ts`: C16 and C17, the restart with the `fs` adapter on a temporary folder. No other rule gets looser, and nothing enters a table of pending work.
8. **Delete** the rest of `src/ui/harness/right-panel/` with `git rm`, and its lines in `public-api.ts`.
9. **Documents that would say something false**, in this commit: root `AGENTS.md` (the map, the default and the locked plugins, the one entry `src/ui` may take, the constants of the panel), `PARITY.md`, `src/backend/plugins/AGENTS.md`, `src/ui/harness/README.md`, `README.md`, `AGENTS.md` and `components/tabs/README.md` of the plugin (the context comes from the page registered), the comment of `menu-actions.registry.ts`,
   `workdocs/architecture.md`, the skill `harness-plugin` (where the README of the panel is).

Before the commit: every search of item 0 gives nothing outside the plugin and its users' new imports, and C14 passes. Commit: `DECAF-895 feat(side-panel): make the side panel a plugin that is always on`

## Slice 4 - the record

- `workdocs/ai/specs/STATE.md`: one row for each new door (2, 3 and 4 of the plan) with the next free `AD-` numbers, and the line added to the contract in `AD-099`.
- The other documents of the list of the plan that still name the right panel as a part of `src/ui`; `instructions.md`: the panel **is** a plugin, in the entries "Right panel" and "A plugin owns its UI"; `DESIGN.md`: the section Side panel among the settings.
- `workdocs/ai/artifacts/TICKET-26-12-2026-01-*.md`: the part of the right panel is done, with the shas; it stays open for "Open with". Do not move it.
- `checks.md`, `## Handoff`; `REPORT.md`: the results.
- `workdocs/ai/reports/REPORT-side-panel-b.md`: the final report, below.

Commit: `DECAF-895 docs(side-panel): record the switch of the side panel`

## Gates

- After each slice: the `Run` lines of its checks and the `Build:` line. At the end of slice 3, every proof of `checks.md`. After it, once, `npm run test:unit` and `npm run test:frontend` whole, since what changed is shared; a failure the base also has is recorded, not corrected.
- **One test run at a time on the machine.** Before each, `ps -ef | grep -E "vitest|ng test" | grep -v grep`; when somebody is running, wait.
- Builds allowed: `npm run build` and `npm --prefix plugins/side-panel run build`, before `Run server`, and `npm --prefix plugins/<id> run build` for a plugin whose server code changed. After a build look at `git status --short`: `src/frontend/src/environments/environment.ts` may have been rewritten. Put your copy of the file back, taken before the build; it is never committed.
- A proof of `checks.md` may name a test by other words than the ones you gave it: correct the line of the file, never what it asks.

## Rules

- Commit only your own paths: `git add` the new files, then `git commit -- <paths>`, and look at `git show --stat HEAD`. Subject exactly `DECAF-895 kind(scope): summary`. No line that names an AI, a model or a tool, whatever your harness suggests. If no hook updates graphify, run `graphify update .` before the commit and take its changes in it.
- **Forbidden:** push; any install (`npm install`, `npm ci`, `npx` of what is not installed); `rm -rf`; `git stash`, `reset`, `rebase`, `commit --amend`, `checkout` or `restore` of a file of others, `git add -A`; another branch or worktree; a browser; `npm start` (it ends the servers of others); stopping the ports 3080, 3480, 4210, 4270 and 6007 or a process you did not start; opening `.env*`, `.npmtoken` or `.token`; writing in `node_modules`.
- A denied command is reported, never worked around. You do it yourself: no subagent, no other harness.
- In the files: English; no private name, no path outside the repository, no secret. The words on the screen in both languages.
- Update the documentation comments of what you touch; each new public symbol gets its own. Do not rewrite those of code you did not change.
- No new class, option or file beyond the plan. The owner refuses excess, and refuses a caller that goes around the owner of a decision.
- On a doubt decide, go on, and write in `REPORT.md` `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`. Something broken outside this work becomes a `BUG-*.md` in `workdocs/ai/artifacts/` (`handoff` skill), and you go on.
- The same gate fails three times, or passing it needs something forbidden: leave no half commit, write it in the report, and end `BLOCKED`.

## Files to change

- plugins/side-panel/package.json
- plugins/side-panel/README.md
- plugins/side-panel/AGENTS.md
- plugins/side-panel/src/index.ts
- plugins/side-panel/src/shared/index.ts
- plugins/side-panel/src/shared/constants/tables.ts
- plugins/side-panel/src/shared/models/SidePanelSettings.ts
- plugins/side-panel/src/backend/index.ts
- plugins/side-panel/src/backend/bundle.ts
- plugins/side-panel/src/backend/settings.service.ts
- plugins/side-panel/src/backend/settings.controller.ts
- plugins/side-panel/src/ui/plugin.ts
- plugins/side-panel/src/ui/plugin.spec.ts
- plugins/side-panel/src/ui/shell.ts
- plugins/side-panel/src/ui/registry.ts
- plugins/side-panel/src/ui/public-api.ts
- plugins/side-panel/src/ui/i18n/en.json
- plugins/side-panel/src/ui/i18n/pt.json
- plugins/side-panel/src/ui/services/state.service.ts
- plugins/side-panel/src/ui/services/state.service.spec.ts
- plugins/side-panel/src/ui/components/tabs/tabs.component.ts
- plugins/side-panel/src/ui/components/tabs/tabs.component.spec.ts
- plugins/side-panel/src/ui/components/tabs/tabs.hooks.spec.ts
- plugins/side-panel/src/ui/components/tabs/README.md
- plugins/side-panel/tests/unit/bundle.test.ts
- src/ui/harness/right-panel/ (6 files moved, 15 deleted)
- src/ui/harness/plugins/ (new: the moved files)
- src/ui/harness/public-api.ts
- src/ui/harness/README.md
- src/ui/harness/workspaces/leave-workspace.guard.ts
- src/ui/harness/workspaces/leave-workspace.guard.spec.ts
- src/ui/harness/workspaces/workspace.service.ts
- src/ui/harness/workspaces/workspace.service.spec.ts
- src/ui/harness/workspaces/composer-mic.registry.ts
- src/ui/harness/workspaces/workspace-branch.registry.ts
- src/ui/harness/workspaces/workspace-worktree.registry.ts
- src/ui/harness/workspaces/bottom/bottom.registry.ts
- src/ui/harness/workspaces/bottom/bottom.component.ts
- src/ui/harness/workspaces/bottom/bottom.component.spec.ts
- src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.ts
- src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.spec.ts
- src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.ts
- src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.spec.ts
- plugins/browser/package.json
- plugins/browser/src/ui/panels.ts
- plugins/browser/src/ui/plugin.spec.ts
- plugins/core/src/ui/plugin/provide.spec.ts
- plugins/dummy/src/ui/plugin.spec.ts
- plugins/files/package.json
- plugins/files/src/ui/panels.ts
- plugins/files/src/ui/plugin.spec.ts
- plugins/files/src/ui/services/chat.service.ts
- plugins/files/src/ui/services/chat.service.spec.ts
- plugins/files/src/ui/services/tabs.ts
- plugins/git/package.json
- plugins/git/src/ui/helpers/host.service.ts
- plugins/git/src/ui/plugin.spec.ts
- plugins/terminal/package.json
- plugins/terminal/src/ui/plugin.spec.ts
- plugins/terminal/src/ui/panel/terminal-panel.service.ts
- plugins/terminal/src/ui/panel/terminal-panel.service.spec.ts
- plugins/terminal/src/ui/panel/terminal-tabs.ts
- plugins/workspaces/package.json
- plugins/workspaces/AGENTS.md
- plugins/workspaces/src/ui/plugin.ts
- plugins/workspaces/src/ui/plugin.spec.ts
- plugins/workspaces/src/ui/slots.ts
- src/frontend/src/app/app.config.ts
- src/frontend/src/app/components/shell/root-shell.component.ts
- src/frontend/src/app/components/shell/root-shell.component.spec.ts
- src/frontend/src/app/components/shell/root-shell.panel-state.spec.ts
- src/frontend/src/app/components/shell-menu-actions/menu-actions.registry.ts
- src/frontend/src/app/pages/workspace/WorkspacePageModel.ts
- src/frontend/src/app/plugins/panel-stubs.registration.ts
- src/frontend/src/app/plugins/plugin-panels.spec.ts
- src/frontend/src/app/plugins/plugins.generated.ts
- src/frontend/src/app/plugins/tsconfig.browser-app.json
- src/frontend/src/global.scss
- src/frontend/src/tailwind.css
- src/frontend/src/test-setup.ts
- src/frontend/tsconfig.json
- src/frontend/tsconfig.spec.json
- src/backend/core/config.ts
- src/backend/plugins/AGENTS.md
- package.json
- package-lock.json
- vitest.config.ts
- tests/unit/structure/plugin-list.test.ts
- tests/unit/structure/settings-manifests.test.ts
- tests/unit/structure/settings-number-required.test.ts
- tests/unit/plugins/browser/structure.test.ts
- tests/unit/server/boot-config.test.ts
- tests/integration/server/side-panel-plugin.test.ts
- AGENTS.md
- PARITY.md
- README.md
- workdocs/4-Description.md
- workdocs/5-HowToUse.md
- workdocs/architecture.md
- workdocs/plugin-catalog.md
- workdocs/plugin-development.md
- workdocs/ai/design/DESIGN.md
- workdocs/ai/project/instructions.md
- workdocs/ai/skills/harness-plugin/SKILL.md
- workdocs/ai/skills/harness-ui-components/references/which-component.md
- workdocs/ai/artifacts/TICKET-26-12-2026-01-move-the-right-panel-and-open-with-to-th.md
- workdocs/ai/specs/STATE.md
- workdocs/ai/specs/features/side-panel/ (REPORT.md, checks.md, evidence/lock.mjs)
- workdocs/ai/reports/REPORT-side-panel-b.md

The list guides, it does not restrict: a file outside it is named in the report, with the reason.

## Final report

`workdocs/ai/reports/REPORT-side-panel-b.md`, and the same in short in your answer:

- the sha of each slice, and the files created, moved, changed and deleted;
- each proof, C1 to C22, with its line of output; the baseline beside it; the two whole suites;
- what got simpler; deviations; each flagged decision; documented symbols; bugs filed;
- what the owner must try, after starting the server again: open, close and reopen a tab; drag a tab to split; right click on a tab; Ctrl+P with the terminal focused; an unsaved file on Close and on leaving; a new conversation with a tab open; archive a conversation with a terminal; a terminal of the agent; the detached window; the bottom part; a narrow window; the three settings in "Painel lateral"; Sites and Side conversation;
- "not looked at on a screen", since there is no browser here;
- tokens: what your harness shows, or `not available`; never an estimate.

Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
