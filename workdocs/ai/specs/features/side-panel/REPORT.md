# Report: the side panel becomes a plugin, step A

**Base commit:** 4c2ea21e9194855e6703c12f88047f701131ef78

## Playbook

refactoring. Route: spec (step B breaks a contract many plugins use, and the two together touch far more than 10 files).
One line of the playbook does not hold here: "no parallel old and new paths". The owner decided the two steps, and only one of the two is ever in use.

- **Pin:** the 38 tests of the present component, hooks, state and split tree, green at the base commit.
- **Target shape:** `## Shape` of the plan.
- **Subtraction, in the copy only:** the menu written by hand with its keys and focus, the removal of the old storage key, the stub, the guard and the two general tools.

## Throughput

One implementer, four slices in order, one commit each. Nothing to run side by side.

## Decision

The page registers itself in the registry (`registerRightPanelPage`), at the point where the context enters. Rejected: an input of the component (the shell of the application
and the terminal read the state while the panel is not on screen) and a token (one page for the whole application).

## Tried before writing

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

## Risks looked at

- **Two copies of the state of the module:** harmless while nobody imports the copy (C3). The list of active plugins is not copied, so both read one.
- **Ctrl+P twice:** the second listener sees `defaultPrevented` and does nothing; in step A only one is ever mounted.
- **Stored keys:** none kept.
- **`forgetRightPanelSession` and the guests of the terminal:** they come in the registry of the copy; the terminal and `src/ui` change to it together in step B.
- **First load:** `ui/shell` reaches no component (C10); the page model that mounts the panel is already lazy.
- **Drift:** the old panel may be corrected before step B. Step B starts by the diff of the old folder since the copy.

## Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: the mark `reference` keeps the plugin out in step A vs a new mark of its own — the present one already does it everywhere; it means "example", so it leaves in step B.
2. DECISION FLAGGED FOR REVIEW: the lock file gets two entries by a script, with no npm, vs leaving it for the next install — without them `npm ci` refuses the repository.
3. DECISION FLAGGED FOR REVIEW: the functions keep the names `RightPanel...`; only the component and the service are `SidePanel` vs renaming all — step B then changes imports and little else.
4. DECISION FLAGGED FOR REVIEW: the stub goes; Sites and Side conversation keep their cards with the empty state of the library, not centred, vs moving the stub. Step B.
5. DECISION FLAGGED FOR REVIEW: an exception for the launcher in the test of empty states vs another drawing — the look must not change, and the chat has the same exception.
6. DECISION FLAGGED FOR REVIEW: three tests more than the 38 (two of another page, one of Close in the shared menu) vs none — they cover code written now, not copied.
7. DECISION FLAGGED FOR REVIEW: a page with no workspace gives an id of its own in `workspaceId` vs one more member in the contract — enough while no such page exists. The cost: the content receives that id as if it were a workspace, and files or git would ask the server for it.

To know: the shared menu is a little wider than the present one (16rem against 13rem) and keeps a column for icons. It is the only difference on the screen.

The three settings are in the plan, "Settings, proposed". They do not stop step A.

## Baseline gates

At the base commit. Other sessions had uncommitted changes in the tree, none in the panel.

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx eslint src/ui/harness/right-panel tests/unit/structure plugins/core/src` | exit 0 |
| `npx vitest run tests/unit/structure tests/unit/module-singletons.test.ts tests/unit/test-runner-partition.test.ts` | 35 files, 423 passed |
| `npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts'` | 7 files, 42 passed |
| `validate_plan.py`, `validate_checks.py --execute` | 0 errors |

## Complexity

4 - about 3,800 lines, but moved by a script and held by 38 tests; the new part is the page, the menu and the package, and nobody uses the result yet.

## Regression test

required: the 38 copied tests, which exist, and the three of `checks.md` C13, C14 and C16 - the panel has many consumers outside the task and this copy is what they will use.

## Tokens

- planner: not available
- implementer: not available

## Step A implementer

### What was built

- `plugins/side-panel/`: the package (`package.json` with `decaf.plugin.reference` and `private`, `tsconfig.json`, `eslint.config.js`, `.gitignore`, `LICENSE.md`, `README.md`, `AGENTS.md`), the server entry (`src/index.ts`, `src/backend/index.ts`, an empty `src/backend/bundle.ts`), the UI entry (`src/ui/plugin.ts`, `src/ui/shell.ts`, `src/ui/public-api.ts`) and the copy of the right panel: `registry.ts`, `services/state.service.ts` and its spec, `helpers/split-tree.ts` and its spec, `components/tabs/` (component, template, theme, specs, README).
- Slice 1: the package out of use. Lock entry written by `evidence/lock.mjs` (52 lines added, 0 removed); `plugin-list.test.ts` references `["@decaf-ts/harness-dummy", "@decaf-ts/harness-side-panel"]`; `agents-module-map.test.ts` 36 -> 37; one `side-panel/` line in the root `AGENTS.md` module map after `session-auto-resume/`. None of the forbidden files was touched (`src/backend/core/config.ts`, root `package.json`, frontend `tsconfig*.json`, `tailwind.css`, `plugins.generated.ts`, `global.scss`).
- Slice 2: `evidence/copy.sh` ran once; imports of `@harness/ui` joined per file; `public-api.ts` exports `./shell`, `DcfHarnessSidePanelTabsComponent` and `IHarnessSidePanelTabsTheme`; `shell.ts` also exports `./registry` and `./services/state.service`; README prose corrected (paths, names, spec command); `settings-empty-state.test.ts` leaves out the tabs template by its own constant.
- Slice 3: `RightPanelPage`, `rightPanelPage` and `registerRightPanelPage` in `registry.ts`; `state.service.ts` and `tabs.component.ts` read `rightPanelPage()` instead of `WorkspaceService`; `enter` remembers the page of the previous key (`previousPage`) and does not adopt a draft across pages; the page is stored before the equal-key return; `inputsFor` keeps a hidden tab's own workspace and folder (`own && (own.workspaceId || own.key !== this.store.key())`); `OLD_STORAGE_KEY` and its `try` removed; specs register a page with `registerRightPanelPage` instead of providing `WorkspaceService`; new tests C13 (state) and C16 (tabs hooks); both proved to fail without their rule and pass with it.
- Slice 4: the hand-written `role="menu"` replaced by `ngx-decaf-harness-menu`; `menuTab` (kept across close) and `menuPoint` (null when closed) signals; `menuItems` is a `computed` reading `menuPoint()`; `menuAnchor()` returns the right-clicked tab's button; `handleMenuSelect` runs the plugin action from the row or handles `close`/`others`/`all`; `handleMenuKeydown`, `handleMenuBlur`, `closeMenu`, the focus effect and `menu`/`menuItem` of `theme.ts` removed; new test "Close of the menu closes the tab right clicked, not the one on screen"; `PARITY.md` section "Side panel plugin"; `STATE.md` rows AD-099 (door 1) and AD-100 (door 2).

### Slice commits

| Slice | Commit |
| --- | --- |
| 1 | `1243eb32528739fad247d298e6e525a2dd6ad313` |
| 2 | `1ca6b9aaf67d17542ff80e1c8605b2ab39a469e7` |
| 3 | `017d7a02ccfd1812eb36bd1b2807b963d7507fef` |
| 4 | `8e875b1eb9eb9dff50852e31ae9417e85099ef0f` |

Step B compares the old folder from `1ca6b9aaf67d17542ff80e1c8605b2ab39a469e7` (slice 2).

### Proof results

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

### Deviations

None from the plan or the implementer prompt.

### Decisions

- `sessionId()` (private in `tabs.component.ts`) returns the page's session id or its draft session id and is used in `inputsFor` and `contextOf`; `addTo` still reads `rightPanelPage()?.draftSessionId?.()` because its key is not necessarily the page on screen.
- The tab-menu rows are typed `TabMenuItem extends IHarnessMenuItem` with an optional `run`, so the shared menu's `selectEvent` gives back the action to run without a second lookup.
- `menuAnchor()` is a method resolving the tab button by its DOM id; the menu's `returnTo` falls back to that button itself.

### Documented symbols

Full JSDoc comments on `RightPanelPage`, `rightPanelPage`, `registerRightPanelPage` (registry), `TabMenuItem`, `menuPoint`, `menuItems`, `menuAnchor`, `handleMenuSelect`, `handleMenuClose` and `enter`/`previousPage`; `README.md`, `AGENTS.md` and `components/tabs/README.md` of the plugin; `PARITY.md` section "Side panel plugin"; `STATE.md` AD-099 and AD-100.

### Other sessions

The working tree held other sessions' uncommitted changes (`plugins/chat/src/shared/providerMark.ts`, `tests/unit/ui/provider-mark.test.ts`, untracked `workdocs/ai/specs/features/shell-wrap/`); they were not touched, staged or committed.

## Fix round 1

Fixes the two refusing findings and the planner note of `REVIEW.md`, each with a test seen failing first. Only `plugins/side-panel/src/ui/components/tabs/tabs.component.ts` and `tabs.hooks.spec.ts` changed.

- **Finding 1 (workspace change under the same session):** the first effect reads `rightPanelPage()?.workspaceId()`, so the effect runs again when the workspace changes under the same session and `showPanel` -> `enter` -> `touch` records the workspace as used. Test `keeps the tabs of a workspace when the session stays and the workspace changes` (new describe `the page and the workspace` in `tabs.hooks.spec.ts`): before the fix it failed with `expected [] to deeply equal [ 'k' ]`; it passes after.
- **Finding 2 (hidden tab takes another page's folder):** `fillPath` fills a tab with no workspace only when its own key is on screen, the rule `inputsFor` already has. Test `fills the folder of a tab with no workspace only while its own page is on screen`: before the fix it failed with `expected 't1|/other' to be 't1|'`; it passes after.
- **Planner note (`applyUpdate` and `mayLeave` across pages with no workspace):** `ofWorkspace` compares a tab by its page (its context key against the key on screen) when the workspace is absent; `applyUpdate` and `mayLeave` both go through it, with no contract change. Test `keeps the tabs of a page with no workspace out of the updates and leave question of another page` covers both (a rename through `updateRightPanelTabs` and a `mayLeaveRightPanelWorkspace` question): before the fix it failed with `expected [ 'a', 'b' ] to deeply equal [ 'b' ]`; it passes after.

Gates run after the fix: `npx tsc -p tsconfig.json --noEmit`, `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`, `npx eslint tests/unit/structure`, `npx tsc -p plugins/side-panel/tsconfig.json --noEmit && npx eslint plugins/side-panel`: exit 0 each. Screen run: 4 files, 44 passed. C3, C4, C5, C10, C12, C15: exit 0. C8: old 38, new 44, none lost. Tokens: not available.

## Fix round 2

Fixes refusing finding 3 of `REVIEW.md` (Re-review 1), with two tests seen failing first. Only `plugins/side-panel/src/ui/services/state.service.ts`, `plugins/side-panel/src/ui/components/tabs/tabs.component.ts` and `tabs.hooks.spec.ts` changed.

- **Finding 3 (comparison by session instead of page):** the tab context keeps the page (`RightPanelPage` object) that opened it (`contextOf` sets `page`; `RightPanelTab.context` carries the optional field), and `ofWorkspace`, when there is no workspace, compares `tab.context.page === rightPanelPage()` instead of the key. A tab whose page is gone (or when no page is on screen) matches no other page. `fillPath` and `mapClosed` are unchanged.
- Test `asks and renames every tab of one page with no workspace across its sessions`: before the fix it failed with `expected [ 'b' ] to deeply equal [ 'a', 'b' ]`; it passes after.
- Test `keeps the tabs of two pages with no workspace apart when they share a session`: before the fix it failed with `expected [ 'a', 'b' ] to deeply equal [ 'b' ]`; it passes after.

Gates run after the fix: `npx tsc -p tsconfig.json --noEmit`, `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`, `npx eslint tests/unit/structure`, `npx tsc -p plugins/side-panel/tsconfig.json --noEmit && npx eslint plugins/side-panel`: exit 0 each. Plugin structure tests (`plugin-structure`, `settings-layouts`): 111 passed. Screen run: 4 files, 46 passed. C3, C4, C5, C10, C12, C15: exit 0. C8: old 38, new 46, none lost. Tokens: not available.

STATUS: FIXED 2
