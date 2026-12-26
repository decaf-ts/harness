# Report: the side panel becomes a plugin, step B

**Base commit:** 4819db4c3181df72b1e05724661f9af9a8f3db30

Others commit in this branch: the implementer writes here its own `HEAD` when it starts, and the reviewer judges only the commits listed in `## Step B implementer`.

## Playbook

refactoring. Route: spec, the one of step A, updated: far more than 10 files, and a contract many plugins use. One part is a feature, the three settings, whose defaults keep today's behaviour.

- **Pin:** the 46 tests of the copy, the specs of the shell, of the bottom part, of the guard, lazy loading and active plugins, and `terminal-panel.service.spec.ts`. The specs of the users change imports, names and the way they give the page, never an expectation.
- **Target shape:** `## Shape` of the plan.
- **Subtraction:** 15 files of the old folder, the stub, the copy itself (one panel instead of two), the marks `reference` and `private`, one of the two rules that say whose tab it is.

## What the code says today

| Question | Answer |
| --- | --- |
| what changed in the old folder since the copy (`1ca6b9aa`) | three files in two commits: the size of the headings (`0b720e23`), already in both; `plugin-activity.ts` and its spec (`4ead0382`), which the copy never had and which moves as it is. **Nothing to bring** |
| is a link in `node_modules` needed | no. The server loads each built folder of `plugins/` in place (`compiledSourcePluginDirs` in `bootstrap.ts`); the browser and its specs resolve by the paths of the frontend configs; the Node tests by the aliases of `vitest.config.ts`, where three lines are missing |
| does the panel live while its region is closed | yes: the shell always projects it, so a guest that waits for its session enters even with the panel closed |
| who builds `WorkspaceService` today | the first reader of the state service, in the shell. Built by the start of the plugin, the specs that turn it on would need its transport; hence the reading on demand, under `untracked`, as the service creates effects and a `computed` may not |
| what a draft with no workspace is | the key `draft:`, which the shell treats as "still loading": "open in a new conversation" leaves it alone |
| the proof of a drag | the tests cover the tree and the end of a drag, not a drop. C4 adds one, before the switch |

## Throughput

One implementer, in order. Slices 1 and 2 touch only the plugin and the lock file, and may go while the session info is built. Slice 3, the switch, waits for slice S4 of the session info and for clean files. Slice 4 is the record.

## Decision

Refactoring in one wave, as the owner decided for step A. No proposals: the shape was settled there. The three points of the review and the settings are decided in the plan, with the reason of each.

Flagged for the owner:

1. DECISION FLAGGED FOR REVIEW: point 1 of the review keeps the last clause of `fillPath` and reads the key too vs taking the clause out, which no present test refuses - without it, a page whose sessions have different folders would give a hidden tab the folder of another session.
2. DECISION FLAGGED FOR REVIEW: a guest of a session that is not on screen waits for it vs a page answering whose session it is - no new member in the contract, and nothing is guessed.
3. DECISION FLAGGED FOR REVIEW: three settings with today's behaviour as default (8 closed tabs, does not open in a new conversation, closes with the last tab) vs others or none - the owner has not chosen.
4. DECISION FLAGGED FOR REVIEW: with "close with the last tab" off, the panel shows "New tab" vs an empty panel - it is what an empty panel already shows when the person opens it.
5. DECISION FLAGGED FOR REVIEW: a changed setting reaches the other open browser tabs when they load again vs at once by the updates entry - three choices made rarely.
6. DECISION FLAGGED FOR REVIEW: Sites and Side conversation keep their cards, with the empty state of the library at the top of the tab vs keeping the stub component, which centres it - five files less.
7. DECISION FLAGGED FOR REVIEW: the switch goes after the session info vs before it - that work is already being built and takes the card out of the panel.
8. DECISION FLAGGED FOR REVIEW: the Approved line quotes the words the owner said on leaving, not an approval of this plan vs waiting for him - his decision about the panel is in `instructions.md`; the validation of the delivery is his.

To know: before a second page exists, files, git and terminal have to read the page of the panel and not the Workspace. It deserves a ticket; this planner could write only in this folder.

## Risks looked at

- **Two registries for a moment:** if one user keeps the old import, its tabs go to a registry nobody draws. One commit, the old folder deleted in it, and C14.
- **A circle between `src/ui` and the plugin:** `src/ui` takes only the registry, which has a type and nothing else of `@harness/ui` (C19).
- **Specs with half a Workspace:** the page of the plugin reads five members; a mock that lacks one is completed, not the product.
- **The server that is running:** it has to be started again to serve `/side-panel/settings` and to list the plugin. Until then the panel works with the defaults.
- **`npm ci`:** five plugins and the root declare the new package; the lock is written by the script, with no npm (C22).
- **A build rewrites `src/frontend/src/environments/environment.ts`,** which is tracked: it is put back, never committed.

## Baseline gates

Not measured, by order of the request: other sessions were running their tests. The first step of the implementer is to run, at its base, the `Build:` line, `Run screen`, `Run structure`, `Run shell`, `Run users` and the specs of `../ui/harness/right-panel` and `../ui/harness/workspaces`, and to write the results here before the first edit.
A failure that is already there is recorded and is not of this work.

| Gate | Result |
| --- | --- |
| `validate_plan.py` | 0 errors |
| `validate_checks.py`, without `--execute` | 0 errors |
| `titles.sh f960a31c` | old 38, new 46, none lost |
| lock against the manifests of the root, browser, files, git, terminal, workspaces and side-panel | equal |

## Complexity

7 - about 56 files of the product and 24 of tests, one commit that cannot be cut in two, a shell and four plugins that consume it, new routes and a stored row; held by the existing specs, and most of the change is an import.

## Regression test

required: the existing pin (C15, C21) for every behaviour of the table in the plan; new, C1 to C4 and C8 to C11 - the panel has many consumers outside the task, and dropping a dragged tab and the three points of the review have no test today.

## Tokens

- planner, step B: not available
- implementer, step B: not available

## Step A, the copy (approved at `f960a31c`)

Base commit of step A: 4c2ea21e9194855e6703c12f88047f701131ef78

### Playbook

refactoring. Route: spec (step B breaks a contract many plugins use, and the two together touch far more than 10 files).
One line of the playbook does not hold here: "no parallel old and new paths". The owner decided the two steps, and only one of the two is ever in use.

- **Pin:** the 38 tests of the present component, hooks, state and split tree, green at the base commit.
- **Target shape:** `## Shape` of the plan.
- **Subtraction, in the copy only:** the menu written by hand with its keys and focus, the removal of the old storage key, the stub, the guard and the two general tools.

### Throughput

One implementer, four slices in order, one commit each. Nothing to run side by side.

### Decision

The page registers itself in the registry (`registerRightPanelPage`), at the point where the context enters. Rejected: an input of the component (the shell of the application
and the terminal read the state while the panel is not on screen) and a token (one page for the whole application).

### Tried before writing

Slices 1 to 4 were done once in a copy of the repository outside the working tree, then thrown away from the delivery:

| Tried | Result |
| --- | --- |
| mechanical copy (`evidence/copy.sh`), nothing else | 38 of 38 tests pass |
| the page and the shared menu | 41 of 41: the 38, two of the page, one of Close |
| the rule "a draft never passes to another page" taken out | the test of the page fails, as it must |
| the rule "a hidden tab keeps its own folder" taken out | its test fails: the content gets `w1` and `/repo` |
| server side type check and lint of the plugin | exit 0 |
| `tests/unit/structure` | `settings-empty-state` refuses, because of the launcher: hence the exception of slice 2. Two tests of `chat-move` failed there because that copy had no git history: the run in the real tree settles them |
| `npm ci --dry-run --legacy-peer-deps` without the workspace in the lock | refused, `EUSAGE` |
| the same after `evidence/lock.mjs` | exit 0 |

Not tried: a browser, the build, the integration tests, step B. Some integration tests give the server every folder of `plugins/`, and this one has no `dist`: read in `PluginLoaderService.readPackage`,
it reads only the manifest of a plugin that is not enabled, so no `build:plugins` entry is needed in step A.

### Risks looked at

- **Two copies of the state of the module:** harmless while nobody imports the copy (C3). The list of active plugins is not copied, so both read one.
- **Ctrl+P twice:** the second listener sees `defaultPrevented` and does nothing; in step A only one is ever mounted.
- **Stored keys:** none kept.
- **`forgetRightPanelSession` and the guests of the terminal:** they come in the registry of the copy; the terminal and `src/ui` change to it together in step B.
- **First load:** `ui/shell` reaches no component (C10); the page model that mounts the panel is already lazy.
- **Drift:** the old panel may be corrected before step B. Step B starts by the diff of the old folder since the copy.

### Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: the mark `reference` keeps the plugin out in step A vs a new mark of its own — the present one already does it everywhere; it means "example", so it leaves in step B.
2. DECISION FLAGGED FOR REVIEW: the lock file gets two entries by a script, with no npm, vs leaving it for the next install — without them `npm ci` refuses the repository.
3. DECISION FLAGGED FOR REVIEW: the functions keep the names `RightPanel...`; only the component and the service are `SidePanel` vs renaming all — step B then changes imports and little else.
4. DECISION FLAGGED FOR REVIEW: the stub goes; Sites and Side conversation keep their cards with the empty state of the library, not centred, vs moving the stub. Step B.
5. DECISION FLAGGED FOR REVIEW: an exception for the launcher in the test of empty states vs another drawing — the look must not change, and the chat has the same exception.
6. DECISION FLAGGED FOR REVIEW: three tests more than the 38 (two of another page, one of Close in the shared menu) vs none — they cover code written now, not copied.
7. DECISION FLAGGED FOR REVIEW: a page with no workspace gives an id of its own in `workspaceId` vs one more member in the contract — enough while no such page exists. The cost: the content receives that id as if it were a workspace, and files or git would ask the server for it.

To know: the shared menu is a little wider than the present one (16rem against 13rem) and keeps a column for icons. It is the only difference on the screen.

The three settings are in the plan, "Settings, proposed". They do not stop step A.

### Baseline gates

At the base commit. Other sessions had uncommitted changes in the tree, none in the panel.

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx eslint src/ui/harness/right-panel tests/unit/structure plugins/core/src` | exit 0 |
| `npx vitest run tests/unit/structure tests/unit/module-singletons.test.ts tests/unit/test-runner-partition.test.ts` | 35 files, 423 passed |
| `npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts'` | 7 files, 42 passed |
| `validate_plan.py`, `validate_checks.py --execute` | 0 errors |

### Complexity

4 - about 3,800 lines, but moved by a script and held by 38 tests; the new part is the page, the menu and the package, and nobody uses the result yet.

### Regression test

required: the 38 copied tests, which exist, and the three of `checks.md` C13, C14 and C16 - the panel has many consumers outside the task and this copy is what they will use.

### Tokens

- planner: not available
- implementer: not available

### Step A implementer

#### What was built

- `plugins/side-panel/`: the package (`package.json` with `decaf.plugin.reference` and `private`, `tsconfig.json`, `eslint.config.js`, `.gitignore`, `LICENSE.md`, `README.md`, `AGENTS.md`), the server entry (`src/index.ts`, `src/backend/index.ts`, an empty `src/backend/bundle.ts`), the UI entry (`src/ui/plugin.ts`, `src/ui/shell.ts`, `src/ui/public-api.ts`) and the copy of the right panel: `registry.ts`, `services/state.service.ts` and its spec, `helpers/split-tree.ts` and its spec, `components/tabs/` (component, template, theme, specs, README).
- Slice 1: the package out of use. Lock entry written by `evidence/lock.mjs` (52 lines added, 0 removed); `plugin-list.test.ts` references `["@decaf-ts/harness-dummy", "@decaf-ts/harness-side-panel"]`; `agents-module-map.test.ts` 36 -> 37; one `side-panel/` line in the root `AGENTS.md` module map after `session-auto-resume/`. None of the forbidden files was touched (`src/backend/core/config.ts`, root `package.json`, frontend `tsconfig*.json`, `tailwind.css`, `plugins.generated.ts`, `global.scss`).
- Slice 2: `evidence/copy.sh` ran once; imports of `@harness/ui` joined per file; `public-api.ts` exports `./shell`, `DcfHarnessSidePanelTabsComponent` and `IHarnessSidePanelTabsTheme`; `shell.ts` also exports `./registry` and `./services/state.service`; README prose corrected (paths, names, spec command); `settings-empty-state.test.ts` leaves out the tabs template by its own constant.
- Slice 3: `RightPanelPage`, `rightPanelPage` and `registerRightPanelPage` in `registry.ts`; `state.service.ts` and `tabs.component.ts` read `rightPanelPage()` instead of `WorkspaceService`; `enter` remembers the page of the previous key (`previousPage`) and does not adopt a draft across pages; the page is stored before the equal-key return; `inputsFor` keeps a hidden tab's own workspace and folder (`own && (own.workspaceId || own.key !== this.store.key())`); `OLD_STORAGE_KEY` and its `try` removed; specs register a page with `registerRightPanelPage` instead of providing `WorkspaceService`; new tests C13 (state) and C16 (tabs hooks); both proved to fail without their rule and pass with it.
- Slice 4: the hand-written `role="menu"` replaced by `ngx-decaf-harness-menu`; `menuTab` (kept across close) and `menuPoint` (null when closed) signals; `menuItems` is a `computed` reading `menuPoint()`; `menuAnchor()` returns the right-clicked tab's button; `handleMenuSelect` runs the plugin action from the row or handles `close`/`others`/`all`; `handleMenuKeydown`, `handleMenuBlur`, `closeMenu`, the focus effect and `menu`/`menuItem` of `theme.ts` removed; new test "Close of the menu closes the tab right clicked, not the one on screen"; `PARITY.md` section "Side panel plugin"; `STATE.md` rows AD-099 (door 1) and AD-100 (door 2).

#### Slice commits

| Slice | Commit |
| --- | --- |
| 1 | `1243eb32528739fad247d298e6e525a2dd6ad313` |
| 2 | `1ca6b9aaf67d17542ff80e1c8605b2ab39a469e7` |
| 3 | `017d7a02ccfd1812eb36bd1b2807b963d7507fef` |
| 4 | `8e875b1eb9eb9dff50852e31ae9417e85099ef0f` |

Step B compares the old folder from `1ca6b9aaf67d17542ff80e1c8605b2ab39a469e7` (slice 2).

#### Proof results

Build commands:

- `npx tsc -p tsconfig.json --noEmit`: exit 0.
- `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`: exit 0.
- `npx eslint tests/unit/structure`: exit 0.

| Proof | Result |
| --- | --- |
| Structure run (`npx vitest run tests/unit/structure tests/unit/module-singletons.test.ts tests/unit/test-runner-partition.test.ts --reporter=verbose`) | 35 files, 423 passed; C1, C2, C6, C11 pass |
| Screen run (`NO_COLOR=1 npm run test:frontend -- '../../../plugins/side-panel/src/ui/**/*.spec.ts'`) | 4 files, 41 passed; C9, C13, C14, C16 pass |
| Old run (`NO_COLOR=1 npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts'`) | 7 files, 42 passed |
| C3 `! git grep -nE "harness-side-panel\|plugins/side-panel" -- src bin plugins ":!plugins/side-panel"` | exit 0 |
| C4 `git diff --quiet 4c2ea21e9194855e6703c12f88047f701131ef78 HEAD -- src/ui/harness/right-panel` | exit 0 (panel unchanged since the base) |
| C5 `node workdocs/ai/specs/features/side-panel/evidence/lock.mjs --check` | exit 0 (first write: 52 insertions, 0 deletions) |
| C7 `npx tsc -p plugins/side-panel/tsconfig.json --noEmit && npx eslint plugins/side-panel` | exit 0 |
| C8 `bash evidence/titles.sh 4c2ea21e9194855e6703c12f88047f701131ef78` | old 38, new 41, none lost; exit 0 |
| C10 `! grep -nE "components/\|harness-core/ui\"" ... && ! grep -nE "^import \{.*@harness/ui" registry.ts` | exit 0 |
| C12 `! git grep -n WorkspaceService -- plugins/side-panel/src` | exit 0 |
| C15 `! git grep -nE "role=\"menu\|menuItem\b" -- plugins/side-panel/src && git grep -q "ngx-decaf-harness-menu" ...` | exit 0 |
| C16 negative check | with the old `own?.workspaceId` condition: 1 failed, 15 passed for `tabs.hooks.spec.ts`; restored: passes |
| C13 negative check | without `if (page !== previousPage) return;`: 1 failed, 3 passed for `state.service.spec.ts`; restored: passes |

Slice gates before the final run: slice 1 targeted structure 103 passed; slice 2 targeted structure 104 passed and side-panel specs 38 passed; slice 3 side-panel specs 40 passed and old specs 42 passed; slice 4 the numbers above.

#### Deviations

None from the plan or the implementer prompt.

#### Decisions

- `sessionId()` (private in `tabs.component.ts`) returns the page's session id or its draft session id and is used in `inputsFor` and `contextOf`; `addTo` still reads `rightPanelPage()?.draftSessionId?.()` because its key is not necessarily the page on screen.
- The tab-menu rows are typed `TabMenuItem extends IHarnessMenuItem` with an optional `run`, so the shared menu's `selectEvent` gives back the action to run without a second lookup.
- `menuAnchor()` is a method resolving the tab button by its DOM id; the menu's `returnTo` falls back to that button itself.

#### Documented symbols

Full JSDoc comments on `RightPanelPage`, `rightPanelPage`, `registerRightPanelPage` (registry), `TabMenuItem`, `menuPoint`, `menuItems`, `menuAnchor`, `handleMenuSelect`, `handleMenuClose` and `enter`/`previousPage`; `README.md`, `AGENTS.md` and `components/tabs/README.md` of the plugin; `PARITY.md` section "Side panel plugin"; `STATE.md` AD-099 and AD-100.

#### Other sessions

The working tree held other sessions' uncommitted changes (`plugins/chat/src/shared/providerMark.ts`, `tests/unit/ui/provider-mark.test.ts`, untracked `workdocs/ai/specs/features/shell-wrap/`); they were not touched, staged or committed.

### Fix round 1

Fixes the two refusing findings and the planner note of `REVIEW.md`, each with a test seen failing first. Only `plugins/side-panel/src/ui/components/tabs/tabs.component.ts` and `tabs.hooks.spec.ts` changed.

- **Finding 1 (workspace change under the same session):** the first effect reads `rightPanelPage()?.workspaceId()`, so the effect runs again when the workspace changes under the same session and `showPanel` -> `enter` -> `touch` records the workspace as used. Test `keeps the tabs of a workspace when the session stays and the workspace changes` (new describe `the page and the workspace` in `tabs.hooks.spec.ts`): before the fix it failed with `expected [] to deeply equal [ 'k' ]`; it passes after.
- **Finding 2 (hidden tab takes another page's folder):** `fillPath` fills a tab with no workspace only when its own key is on screen, the rule `inputsFor` already has. Test `fills the folder of a tab with no workspace only while its own page is on screen`: before the fix it failed with `expected 't1|/other' to be 't1|'`; it passes after.
- **Planner note (`applyUpdate` and `mayLeave` across pages with no workspace):** `ofWorkspace` compares a tab by its page (its context key against the key on screen) when the workspace is absent; `applyUpdate` and `mayLeave` both go through it, with no contract change. Test `keeps the tabs of a page with no workspace out of the updates and leave question of another page` covers both (a rename through `updateRightPanelTabs` and a `mayLeaveRightPanelWorkspace` question): before the fix it failed with `expected [ 'a', 'b' ] to deeply equal [ 'b' ]`; it passes after.

Gates run after the fix: `npx tsc -p tsconfig.json --noEmit`, `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`, `npx eslint tests/unit/structure`, `npx tsc -p plugins/side-panel/tsconfig.json --noEmit && npx eslint plugins/side-panel`: exit 0 each. Screen run: 4 files, 44 passed. C3, C4, C5, C10, C12, C15: exit 0. C8: old 38, new 44, none lost. Tokens: not available.

### Fix round 2

Fixes refusing finding 3 of `REVIEW.md` (Re-review 1), with two tests seen failing first. Only `plugins/side-panel/src/ui/services/state.service.ts`, `plugins/side-panel/src/ui/components/tabs/tabs.component.ts` and `tabs.hooks.spec.ts` changed.

- **Finding 3 (comparison by session instead of page):** the tab context keeps the page (`RightPanelPage` object) that opened it (`contextOf` sets `page`; `RightPanelTab.context` carries the optional field), and `ofWorkspace`, when there is no workspace, compares `tab.context.page === rightPanelPage()` instead of the key. A tab whose page is gone (or when no page is on screen) matches no other page. `fillPath` and `mapClosed` are unchanged.
- Test `asks and renames every tab of one page with no workspace across its sessions`: before the fix it failed with `expected [ 'b' ] to deeply equal [ 'a', 'b' ]`; it passes after.
- Test `keeps the tabs of two pages with no workspace apart when they share a session`: before the fix it failed with `expected [ 'a', 'b' ] to deeply equal [ 'b' ]`; it passes after.

Gates run after the fix: `npx tsc -p tsconfig.json --noEmit`, `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`, `npx eslint tests/unit/structure`, `npx tsc -p plugins/side-panel/tsconfig.json --noEmit && npx eslint plugins/side-panel`: exit 0 each. Plugin structure tests (`plugin-structure`, `settings-layouts`): 111 passed. Screen run: 4 files, 46 passed. C3, C4, C5, C10, C12, C15: exit 0. C8: old 38, new 46, none lost. Tokens: not available.

STATUS: FIXED 2

## Step B implementer

**Base commit:** 90032492b223f7f5e4723ad5b54cfd8c093f406f (`HEAD` when slices 1 and 2 started).

Baseline at that commit, in a tree that also held other sessions' uncommitted changes:

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `npx tsc -p plugins/side-panel/tsconfig.json --noEmit` | exit 0 |
| `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | exit 0 |
| `npm run lint` | exit 1: 2 errors in `tests/unit/core/info/session-info.test.ts` (lines 36 and 123), a file of another session, 44 warnings |
| Run screen (`plugins/side-panel/src/ui/**/*.spec.ts`) | 4 files, 46 passed |
| Run structure | 77 files, 678 passed |
| Run shell | 13 files, 85 passed |
| Run users | 109 files, 827 passed |
| `../ui/harness/right-panel/**/*.spec.ts` and `../ui/harness/workspaces/**/*.spec.ts` | 25 files, 469 passed |

`git log --oneline 4819db4c..HEAD -- src/ui/harness/right-panel plugins/side-panel` was empty: nothing to bring to the plugin.

### Slice 1 - a tab belongs to its page (C1 to C4)

Commit `0a3d269f9f75f78f41c7bec0c271a670bdaa0199`: `DECAF-895 fix(side-panel): tell whose tab it is by its page`.

- `plugins/side-panel/src/ui/components/tabs/tabs.component.spec.ts`: C4 pin `splits the pane where a tab is dropped` (passes at once on the base: 4 files, 47 passed). Uses one `dataTransfer` object (`types`, `getData`, `setData`) put on plain events with `Object.defineProperty`; panel `getBoundingClientRect` 400 by 300; `clientX` 350 on the right half splits, then a drop on a strip joins again.
- `plugins/side-panel/src/ui/services/state.service.ts`: `belongsTo(tab, workspaceId?)` answers for an open tab's context and for a closed tab; `ClosedRightPanelTab.page` added, `remember` fills it, `mapClosed` uses `belongsTo`.
- `plugins/side-panel/src/ui/components/tabs/tabs.component.ts`: `ofWorkspace` removed; `applyUpdate`, `fillPath` and `mayLeave` call `this.store.belongsTo(...)`. The `fillPath` effect also reads `this.store.key()`; the last clause of `fillPath` stays. `showGuests` holds a guest whose key is not on screen and whose session has no tab until that session comes on screen; `addTo` takes its context as a required argument and no longer guesses.
- `plugins/side-panel/src/ui/registry.ts`: `RightPanelPage.workspacePath` documented as the folder of the session on screen, `undefined` until it is known.
- Tests C1 to C3 written first in `tabs.hooks.spec.ts` and seen failing on the base:
  - C1 `gives a tab the folder of its own session`: failed `expected '' to be '/a'`; passes.
  - C2 `a guest of a session that is not on screen waits for it`: failed `expected [...] to have a length of +0 but got 1`; passes.
  - C3 `renames the recently closed tabs of its own page only`: failed `expected [ 'new-a' ] to deeply equal [ 'a' ]`; passes.
- Gates after slice 1: three typechecks exit 0; `npx eslint plugins/side-panel` exit 0; Run screen 4 files, 50 passed; `plugin-structure.test.ts` and `settings-layouts.test.ts` passed (the 2 failures then in `own-texts.test.ts` were `harness.workspaces.infoBox`, another session's work).

### Slice 2 - the settings (C5 to C13, without C10)

Commit `DECAF-895 feat(side-panel): let a person choose how the panel opens and closes`.

- Server and model: `src/shared/constants/tables.ts` (`SIDE_PANEL_SETTINGS_TABLE`), `src/shared/models/SidePanelSettings.ts` (`DEFAULT_SIDE_PANEL_SETTINGS`, `@panel` `side-panel.settings` order 55, `closedTabs` required 0..50 number, `openInNewConversation` and `closeWithLastTab` switchers, label and hint per field), `src/shared/index.ts`; `src/backend/settings.service.ts` (`@service("harness-side-panel-settings")`, one change at a time, field rules naming the field, default for a field an older row lacks), `src/backend/settings.controller.ts` (`@Controller("side-panel")`, `GET`/`PUT settings`), `src/backend/bundle.ts` (`expose("never")(SidePanelSettings)`, model and controller each inside `ctx.effect`, no `registerAlways`); `src/backend/index.ts` exports them; `src/index.ts` also exports `./shared/index.js`.
- `plugins/side-panel/package.json`: `./shared` export and `./ui` pointing to `./dist/shared/index.js`; capabilities `["panels", "models", "services", "controllers"]`; `decaf.plugin.settings` repeats the `@panel`; `test` and `test:unit` scripts; the eight new peers, all optional (`@decaf-ts/core`, `db-decorators`, `decoration`, `decorator-validation`, `for-nest`, `harness-plugin-sdk`, `ui-decorators`, `@nestjs/common`) with the dummy's versions.
- `src/ui/i18n/{en,pt}.json` under `sidePanel.settings`: section title "Painel lateral" / "Side panel", description, `id`, the three labels of the plan and a hint sentence each.
- `services/state.service.ts`: `settings` signal with the three values and the defaults until read; `PANEL_RECENTLY_CLOSED_MAX` removed; `remember` and the "New tab" list (`recentlyClosed` in the component) cut by `settings().closedTabs`; an effect keeps at most that many already remembered tabs; an effect opens an empty conversation (`draft:` plus a workspace, never `draft:` alone) when `openInNewConversation` is on and the stored `open` is `undefined`; `applySettings` takes the server answer (missing fields keep their defaults).
- `components/tabs/tabs.component.ts`: `shutIfEmpty` keeps the panel open on "New tab" when `closeWithLastTab` is off (leaving a panel whose stored `open` is `false` alone; on screen it calls `handleAddTab()`).
- `ui/plugin.ts`: `settings = SidePanelSettings`, `texts = { en, pt }`; `start()` injects the state service and the API tokens, has one effect that reads `store.key()` first, skips `draft:` alone, reads once and resets on failure; `loadSettings` and `saveSettings` hand the answer to `applySettings`; `saveSettings` sends `closedTabs` as a number and leaves a blank one and `id` out.
- `evidence/lock.mjs`: writes and `--check` compares the lock entries of the root and of the six plugins of this work (`dependencies`, `devDependencies`, `peerDependencies`, `peerDependenciesMeta`, keys sorted as npm does), keeping the order of the file. Written once: `package-lock.json` 32 insertions, 0 deletions, all in the side-panel entry. `--check` exit 0.
- `README.md`, `AGENTS.md` and `components/tabs/README.md` of the plugin updated for the settings and the page contract.

Proofs of slice 2:

| Check | Proof line | Result |
| --- | --- | --- |
| C5 | `✓ bundle.test.ts start with what the panel does today` | pass (15 tests in 1 file with C6/C7) |
| C6 | `✓ bundle.test.ts refuse ...` (11 cases) | pass |
| C7 | `✓ bundle.test.ts repeats the settings panel in the manifest`; `✓ bundle.test.ts registers the model and the routes, each with its disposer` | pass |
| C8 | `✓ state.service.spec.ts offers as many closed tabs as the setting says` | pass |
| C9 | `✓ tabs.hooks.spec.ts opens an empty conversation only when the setting says so` | pass |
| C10 | `root-shell.component.spec.ts keeps the narrow drawer closed` | comes with the switch (slice 3) |
| C11 | `✓ tabs.hooks.spec.ts keeps the panel open without its last tab only when the setting says so` | pass |
| C12 | `✓ plugin.spec.ts reads the settings with the first conversation`; `✓ plugin.spec.ts keeps the defaults and asks again with the next key after a failed read` | pass |
| C13 | `✓ plugin-structure.test.ts every plugin of the folder follows the rules` (Run structure: 77 files, 678 passed); `node -e ... sidePanel.settings.title` (`pt` "Painel lateral", `en` "Side panel") | pass, exit 0 |

Gates after slice 2: `npx tsc -p tsconfig.json --noEmit` exit 0; `npx tsc -p plugins/side-panel/tsconfig.json --noEmit` exit 0; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` exit 0; `npm run lint` exit 1 with the same 2 errors in `tests/unit/core/info/session-info.test.ts` and 44 warnings as the baseline; `npx eslint plugins/side-panel` exit 0; Run settings (`npx vitest run plugins/side-panel/tests --reporter=verbose`) 1 file, 15 passed; Run screen 5 files, 55 passed; Run structure 77 files, 678 passed; C22 `node .../evidence/lock.mjs --check` exit 0.

#### Deviations

- `graphify update .` was not run: the dispatch page allows writing only `plugins/side-panel`, `package-lock.json` and the spec folder, and no git hook updates graphify. Nothing under `graphify-out/` was touched.
- `workdocs/ai/reports/REPORT-side-panel-b12.md` was written as the dispatch asks; it is ignored by git and not committed.

#### Decisions flagged for review

- DECISION FLAGGED FOR REVIEW: `keepClosed` trims already remembered closed tabs when `closedTabs` is lowered vs only slicing the "New tab" list — the state service owns the rule, so a smaller number holds at once everywhere; raising it later does not bring the dropped tabs back.
- DECISION FLAGGED FOR REVIEW: `applySettings(values)` on the state service hands the server answer over vs the plugin writing `store.settings.set(...)` directly — one place converts the row and fills missing fields with the defaults.
- DECISION FLAGGED FOR REVIEW: `sidePanel.settings.id` and `sidePanel.settings.description` texts added to both catalogues vs only the three field texts and the title — the model's `@hidden() id` label and the `@panel` description name those keys.

#### Documented symbols

`RightPanelPage.workspacePath`; `ClosedRightPanelTab.page`; `DcfHarnessSidePanelStateService.belongsTo`, `.settings`, `.applySettings`, `.keepClosed`, `.remember`, `.mapClosed`; `DcfHarnessSidePanelTabsComponent` summary, `.shutIfEmpty`, `.recentlyClosed`, `.addTo`; `SidePanelSettings` and its fields, `DEFAULT_SIDE_PANEL_SETTINGS`; `SIDE_PANEL_SETTINGS_TABLE`; `SidePanelSettingsService` (`get`, `update`, `read`, `readOrCreate`, `change`, `repo`); `SidePanelSettingsController`; `sidePanelBundle`; `SidePanelPlugin` (`start`, `loadSettings`, `saveSettings`); `evidence/lock.mjs` header; plugin `README.md`, `AGENTS.md`, `components/tabs/README.md`.

#### What the switch must know

- The plugin now registers `SidePanelSettings` and `SidePanelSettingsController` in its bundle and serves `/side-panel/settings`; `settings-manifests.test.ts` and `settings-number-required.test.ts` still need their side-panel rows (slice 3).
- The settings live in `DcfHarnessSidePanelStateService.settings`; the old shell still reads the old state service until the switch. C10 (narrow drawer stays closed for an auto-opened new conversation) is still to be proven in `root-shell.component.spec.ts`.
- `evidence/lock.mjs` now covers the root and `side-panel`, `browser`, `files`, `git`, `terminal`, `workspaces`: run it after each manifest change of slice 3.
- `openInNewConversation` stores `open: true` on the `draft:<workspaceId>` key only, never on `draft:` alone.

### Fix round 1 - review of slices 1 and 2

- **Finding 1 (token after login):** `plugin.ts` kept `{ baseUrl, token: token?.() }` at `start()`. It now keeps the token function and builds the API with `token?.()` at each read. Test written first in `plugin.spec.ts`: `reads the settings with the token of the login` (token `undefined` at start, 401 without it, token set after the login, three conversations); failed `expected 8 to be 3`, passes; `sent` is `[undefined, "Bearer <credential>"]` and the third conversation reads nothing.
- **Finding 2 (a last guest tab ended by the server) and the default-options note:** `showGuests` removes a guest tab without asking `shutIfEmpty`. Now, after that removal: with `closeWithLastTab` off it calls `shutIfEmpty(key)` (panel stays open on one "New tab", also when only the server had opened it); with the setting on, it closes a panel whose stored `open` is `true` and leaves the stored state alone when only the server had opened it (the next guest still opens it). Both cases and the default one are added to C11 `keeps the panel open without its last tab only when the setting says so` in `tabs.hooks.spec.ts`; failed `expected [] to deeply equal [ Array(1) ]` before the fix, passes after.
- **Note (`recentlyClosed`):** the extra `slice(0, settings().closedTabs)` in the component left; the state service keeps the list within the setting (`remember` and `keepClosed`).
- **Lint:** `tests/unit/core/info/session-info.test.ts` (a committed file of another task, nobody editing it): unused `SubagentService` type import removed and `Promise<{}>` changed to `Promise<Record<string, never>>`; nothing the test proves changed. Its own commit, `DECAF-895 fix(core): remove the lint errors of the session info test`; `npm run lint` now exits 0 (44 warnings).
- Gates after the fix: root, plugin and frontend typechecks exit 0; `npx eslint plugins/side-panel tests/unit/core/info/session-info.test.ts` exit 0; `npm run lint` exit 0; Run screen 5 files, 56 passed; Run settings 1 file, 15 passed; `session-info.test.ts` 1 file, 15 passed; Run structure 1 failed of 77 (820 tests): `tokens-css.test.ts` flags `plugins/usage/src/ui/components/account/theme.ts: --dcf-harness-color-text-warning`, an untracked file of another session, not this work.

### Fix round 2 - re-review of slices 1 and 2 (finding 3)

- `showGuests` now collects the keys of the guest tabs the server ended, adds the new guests of the list, and only then decides for each ended key left with no tab: with `closeWithLastTab` off it calls `shutIfEmpty(key)` (no "New tab" beside a tab that arrived in the same list); with the setting on it forgets a stored `open: true` with `patch(key, { open: undefined })` instead of storing `false`, so an empty panel closes and the next guest opens it; a stored `open: false` stays closed.
- C11 extended with P10 (one list drops `g` and brings `h`) and P9 (empty list, then a later list brings `h`), with the default options and with the setting off, and the default-options case now asserts `state("s5")?.open` is `undefined`. First failure before the fix: `expected false to be undefined`.
- Gates after the fix: root, plugin and frontend typechecks exit 0; `npx eslint plugins/side-panel` exit 0; `npm run lint` exit 0 (44 warnings); Run screen 5 files, 56 passed; Run settings 1 file, 15 passed; `plugin-structure.test.ts` and `settings-layouts.test.ts` 111 passed.

