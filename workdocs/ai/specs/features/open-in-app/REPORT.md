# Report: Open with becomes open-in-app and owns its screen

**Base commit:** 90032492b223f7f5e4723ad5b54cfd8c093f406f

The implementer writes its own base here if the branch went on before slice 1.

## Playbook

refactoring. Route: spec: it breaks a public contract (package, id, routes) and changes about 80 files. Source: `workdocs/ai/artifacts/TICKET-26-12-2026-01-move-the-right-panel-and-open-with-to-th.md`, the part of Open with. The ticket stays open for the right panel.

- **Pin:** the tests that exist: C18 to C21 of the button, C17 of the top bar, `tests/unit/plugins/open-with` (7 files) and `tests/integration/server/open-with-plugin.test.ts`; `files-workspace-open.test.ts` for the address Files uses.
- **Target shape:** `## Shape` of the plan.
- **Subtraction:** the registration by hand and its spec; two methods and three types of the client of the application (`openWithLaunch` has no caller today); three exports of `src/ui`; `data` and the static component of the entries of the top bar; the texts in the catalogues of the application.

## What the code says today

| Question | Answer |
| --- | --- |
| Where the old name is | about 77 files outside the records of the past, by a search of today; `evidence/rename.mjs --left` lists them. Folder, package, id, bundle, service key, four routes, default plugins, script of the builds, icon of the plugin, lock, two tsconfig, texts, tests, stories, six documents, and the template of the environment |
| Where "turned off" is stored | `plugins.disable` of `harness.patch.json`. A table of changed names is already read there (`RENAMED_PLUGINS` in `src/backend/server/patch.ts`), made for the core plugin. It does not reach `PLUGINS__DISABLED__N` nor the command line, which go by `mergePluginNames` in `bootstrap.ts` |
| The default editor | `defaultEditor` of the workspace settings, an id of an application. Nothing to carry |
| Who uses `/open-with` outside the browser | nobody: not the command line, the SDK, ACP, nor the skills of the creator. No old address is kept |
| The menu | it is `ngx-decaf-harness-menu` already, since `545f9e14` |
| `BUG-25-12-2026-03` | closed already, on 2026-12-26: it was the menu of Files, not this button. Nothing left here |
| The exception that lets `src/ui` import the menu | it does not end here: the list of conversations uses it too |
| Another "open-in-app" | the host surface of the server has the name: `/host/apps`, `/host/open`, service `harness-host-open-in-app`. No key and no route meets |

## Tried before writing

The script of slice 4 was run in a copy of the repository outside the working tree, at `324b7d7f` or near it, with the screen still in `src/ui`. Nothing of it is in the delivery.

| Tried | Result |
| --- | --- |
| `rename.mjs` | 74 files changed, the folder moved whole; `--left` then says "nothing left" |
| type check of the server, of the client and of the plugin after it | exit 0, the three |
| the plugin with the types of the root `node_modules`, without its nested ones | exit 0 |
| `lock.mjs --check` on the present lock | exit 0: it writes what npm wrote. After the rename: 6 lines changed |
| `npm start` check with the link of the old name | exit 1 (`evidence/link.txt`): hence slice 3 |
| `git mv` of a folder with ignored files | they go along; no folder stays behind |

Not tried: any test, a build, a browser, an install, slices 1 to 3.

## Before and after the owner's install

| | Works |
| --- | --- |
| After slices 1 to 3 | all, after `npm start` is started again |
| After slice 4, **with no install** | `npm start`, the builds, the application, the tests and the stories. The check of the start prints one line about the old link |
| After slice 4 **without** slice 3 | `npm start` stops at `check:deps`. This is why slice 3 comes first |
| `npm run check:deps:strict` | refuses the links of a working copy, as today |

The application that is running now does not follow: the server keeps the old address in memory and the page is built again with the new one. From slice 2 until `npm start` runs again the button is missing and the page may show a build error. So the switch is done when the owner can start it again, or it waits for him in that state. The rest of the page and the conversations do not depend on it.

## Only the owner

1. Stop and run `npm start` again after the delivery. It builds the plugin by itself.
2. When he wants, `npm install --legacy-peer-deps` in the root: it makes the link of the new name and takes the old one out. Nothing waits for it.
3. The template of the environment names the plugin, and this task opens no `.env*`. The old name in it works. To change it: `sed -i 's/harness-open-with/harness-open-in-app/' .env.template`, and the same name in the line `expect(template)` of `tests/unit/plugins/open-in-app/packaging.test.ts`. His own `.env.local` needs nothing.
4. Look at, in light and dark: the button at the top right of the Workspace, its menu with the icons, Copy path; the default editor in Settings > General; "Open with" in the menu of Files; the plugin turned off and on in Settings, with the button leaving and coming back.

## Where other work meets this

| Work | Files in common | Safe order |
| --- | --- | --- |
| Git connections, step 1 | `PARITY.md`, `STATE.md`, the skill `harness-plugin` | any; look at the file before editing |
| texts of `src/ui`, menu of Settings | `src/frontend/src/assets/i18n/*.json`, `main.component.spec.ts`; being changed when this was written | slice 2 after they are committed |
| session info | S1 to S3 (server): `bootstrap.ts`, with slice 3. S4 to S7: `slots.ts` and its spec, `WorkspacePageModel.ts`, `public-api.ts`, catalogues, the table of slots of the skill, `plugin-list.test.ts` | slices 1 and 2 before its S4 or after its S7, never at the same time |
| side panel, step B | the same, and `config.ts`, `package.json`, the lock, the three tsconfig, `tailwind.css`, `boot-config.test.ts`, and the place of `lazy-component.ts`, which the host of the top bar will import | **all of this first.** Step B then has one more import to correct: the host of the top bar |
| remote control, not started | `config.ts` | after |

Slice 4 touches about 80 files at once: run it when no other session has changes in them. The script lists them.

## Throughput

One implementer, in sequence: slices 1 and 2 share the host of the top bar, 4 needs 3. Slice 3 touches no screen and may go first or while slices 1 and 2 wait for the files of others.

## Decision

One obvious shape for the slot, the screen and the stored name: the repository already does the three (`bottom/`, `plugins/voice/src/ui`, `RENAMED_PLUGINS`). The order has one reason: the screen moves under the old name and the rename is last, by a script, because only the rename depends on the link.

## Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: the check of `npm start` accepts the leftover link of a workspace that is gone vs waiting for the owner's install to rename vs making the link by hand in `node_modules` - the check protects from two copies of a library, and nothing is loaded through a link to nowhere; `node_modules` belongs to npm.
2. DECISION FLAGGED FOR REVIEW: no answer at `/open-with` vs keeping it as a second address - nobody outside the page calls it.
3. DECISION FLAGGED FOR REVIEW: the old name is accepted also in the environment and in the command line vs only in the stored file - otherwise who turned it off there finds it on again. The cost is one function for every changed name, the core plugin's too.
4. DECISION FLAGGED FOR REVIEW: a new slot `workspace.topbar.action` vs the plugin registering in the top bar by itself - with the slot the button is loaded only when needed and the page stays the owner of its places.
5. DECISION FLAGGED FOR REVIEW: the name `open-in-app` stays although the server has a host surface with the same name vs another name - the owner chose it and nothing collides; the documents tell them apart. Joining the two is a task of its own.
6. DECISION FLAGGED FOR REVIEW: in the files plugin the names `openWith...` stay vs renaming them - there they are the row "Open with" of a menu.
7. DECISION FLAGGED FOR REVIEW: the list of editors of the settings is asked by the workspaces plugin with the client of this one vs the application asking, with one more exception in the test that forbids it to name a plugin.

## Baseline gates

Measured by the implementer of slices 1, 2, 4 and 5 at base `022d63cba1013ce3b869011df05e4d0e81101984` (HEAD when it started; the tree already had the uncommitted work of the connections, pull-request and side-panel sessions).

| Gate | Result |
| --- | --- |
| `validate_plan.py` | 0 errors |
| `validate_checks.py`, without `--execute` | 0 errors |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, no output |
| `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | exit 0, no output |
| `npx eslint plugins/open-with plugins/workspaces plugins/files/src src/ui/harness/workspaces src/backend/core/config.ts src/backend/server src/frontend/src/app bin tests/unit/structure tests/unit/bin` | exit 2: ESLint refuses the argument `bin`, which its config ignores ("all of the files matching the glob pattern \"bin\" are ignored"); the same command without `bin` exits 0 with 0 errors and 44 pre-existing warnings |
| pin, Node: `npx vitest run tests/unit/plugins/open-with` | 8 files, 17 tests passed (C16, C22, C23, C3-C6, C8, C9, C11, C12, C24) |
| pin, screen: `NO_COLOR=1 npm run test:frontend -- '../../ui/harness/open-with/open-with-button.component.spec.ts' '../../ui/harness/workspaces/harness-workspace-topbar-host/*.spec.ts'` | failed to compile, not by this task: `ng test` compiles every spec, and the uncommitted connections work in `plugins/core/src/ui/services/notices.service.ts` removed `NOTICE_RECONNECT_MIN_MS`, `NOTICE_HIDE_DELAY_MS` and `isStreamOpen` that `notices.service.spec.ts` (and `harness-workspace-sessions-list.component.spec.ts`) still import. Retried later, when that session's tree compiles. |
| pin, server: `tests/integration/server/open-with-plugin.test.ts`, `files-workspace-open.test.ts` | not measured at base: the same tree had in-flight work in `src/backend/server`; measured after the slices. |

## Slice 3 - the start accepts the change of name

**Base of this dispatch:** `caf3a5c23999221d666a51cad061fd7e8e2dcdc9` (same tree: other sessions working on plugin switch, side panel and session info; none of their files touched).

What was built (one commit, `DECAF-895 feat(core): accept a plugin that changed its name wherever it is listed`):

- `bin/check-decaf-packages.cjs`: out of strict mode, a symlink that resolves to nothing and whose target (`readlinkSync`, resolved from the folder of the link) is directly inside the folder of a `/*` pattern of `workspaces` is a leftover. It is printed in one line with the link names and "run `npm install` to clean" and does not count as a problem; any other dangling link still fails, and `--strict` still fails on the leftover. Top comment updated.
- `tests/unit/bin/check-decaf-packages.test.ts` (new): C12 cases in a temp repository (script copied into `bin/`, `package.json` with `workspaces: ["plugins/*"]`, `plugins/`, `node_modules/@decaf-ts/ui-decorators/package.json`, the link).
- `src/backend/core/config.ts`: `RENAMED_PLUGINS` moved here beside `DEFAULT_ENABLED_PLUGINS` (mine only; the second table is untouched), with `export function currentPluginName(name)`.
- `src/backend/server/patch.ts`: uses `currentPluginName`; its local table removed.
- `src/backend/server/bootstrap.ts`: `mergePluginNames` maps the three lists it gets through `currentPluginName` (trimmed) before `uniqueNames`/`resolveEnabledPlugins` deduplicate.
- `tests/unit/server/boot-config.test.ts`: case `reads a plugin that changed its name under its old one` (old `@decaf-ts/harness-settings`, current `@decaf-ts/harness-core`): environment enabled and disabled, command line enabled and disabled, old and new together count once.

Proofs (run one at a time, no other test process):

- C12: `npx vitest run tests/unit/bin/check-decaf-packages.test.ts` -> 3 passed: `lets the start go on with the link of a workspace that is gone`, `refuses a link to any other place that is gone`, `refuses it in strict mode`.
- C13: `npx vitest run tests/unit/server/boot-config.test.ts` -> 16 passed, including `reads a plugin that changed its name under its old one`.
- Affected consumers: `patch-overlay.test.ts`, `env-string-array-indexed.test.ts`, `env.test.ts`, `guard-config-default.test.ts`, `plugin-loading-modes.test.ts`, `commands-ownership.test.ts`, `voice-plugin-structure.test.ts` -> 7 files, 39 passed; `import-boundaries.test.ts` -> 22 passed.
- `Build:`: `npx tsc -p tsconfig.json --noEmit` -> no errors; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` -> no errors; `npx eslint` on the touched files -> 0 errors (the `Build:` line of `checks.md` names `plugins/open-in-app`, which does not exist until slice 4; `bin/check-decaf-packages.cjs` is eslint-ignored by the repo config). `node bin/check-decaf-packages.cjs` on the real tree -> exit 0, 38 workspace links allowed.
- Baseline not re-measured before the edit: the tree had other sessions' work and the spec's baseline pin includes slices 1 and 2 that this dispatch does not build.

## Slice 1 - the top bar has a slot

**Commit:** `a2a6595` `DECAF-895 feat(workspaces): let a plugin put an action in the top bar`

What changed:

- `src/ui/harness/workspaces/harness-workspace-topbar-host/workspace-topbar.registry.ts`: `WorkspaceTopbarEntry` drops `component` and `data`, and takes `loadComponent?: ComponentLoader` and `injector?: EnvironmentInjector`.
- `harness-workspace-topbar-host.component.{ts,html}`: an `effect` calls `requestComponent` for every entry of `workspaceTopbarEntries()`; the template draws `componentOf(entry)` with `[ngComponentOutletEnvironmentInjector]="entry.injector"`, nothing while the loader has not answered or failed; `inputsFor` forwards only the host values named in `hostInputs`.
- `plugins/workspaces/src/ui/slots.ts`: new owner `"workspace.topbar.action"` giving the panel to `registerWorkspaceTopbarEntry` with `order: entry.panel.order ?? 0`, or `undefined` while the injector is `null`; header comment updated.
- `src/frontend/src/app/plugins/open-in-app.registration.ts` (then `open-with.registration.ts`): `loadComponent: async () => OpenWithButtonComponent`; its spec follows.
- Tests: `plugins/workspaces/src/ui/plugin.spec.ts` case `gives an action to the top bar`; `harness-workspace-topbar-host.component.spec.ts` C17 rewritten with two small test components of its own (order 10 and 20, each receives only the inputs it names, token included).
- Docs: `workdocs/ai/skills/harness-plugin/SKILL.md` row for `workspace.topbar.action`, host README, `plugins/workspaces/{README,AGENTS}.md`.

Proofs (run one at a time):

- C1: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/workspaces/src/ui/plugin.spec.ts' '../../ui/harness/workspaces/harness-workspace-topbar-host/*.spec.ts'` -> 2 files, 5 tests passed, including `gives an action to the top bar` and `C17 the topbar draws two actions by order after the new conversation button, each with only the inputs it names`.
- Registration spec: `NO_COLOR=1 npm run test:frontend -- 'src/app/plugins/open-with.registration.spec.ts'` -> 1 test passed.
- `Build:` -> `npx tsc -p tsconfig.json --noEmit` exit 0; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` exit 0; eslint without `bin` exit 0 (0 errors, 44 warnings).
- Baseline pin screen was blocked at the time by the connections session mid-refactor (`NOTICE_RECONNECT_MIN_MS` etc. removed from `notices.service.ts` while `notices.service.spec.ts` still imported them); the same specs passed at the slice 2 screen run below.

## Slice 2 - the plugin owns its screen, still as open-with

**Commit:** `9f1e88f` `DECAF-895 refactor(open-with): give the plugin its own screen`

What changed:

- Moved with `git mv`: `src/ui/harness/open-with/open-with-button.component.{ts,html,scss,spec.ts}`, `theme.ts` and `README.md` into `plugins/open-with/src/ui/components/button/button.component.*`, `theme.ts`, `README.md`; `open-with-model.ts` to `plugins/open-with/src/ui/helpers/apps.ts`.
- New in `plugins/open-with/src/ui/`: `plugin.ts` (`OpenWithPlugin`), `panels.ts` (`OpenWithButtonPanel`: id `open-with.action`, slot `workspace.topbar.action`, order 100, `hostInputs` the five host inputs, loader in `components`), `shell.ts` (light entry: `OpenWithPlugin`, `OpenWithClient`), `public-api.ts`, `plugin.spec.ts`, `transport/open-with.transport.ts` (`OPEN_WITH_TRANSPORT`, `provideOpenWithTransport`), `transport/open-with.client.ts` (`OpenWithClient`, moved line by line from the component: fetch, headers, application check, refusal reason and `HTTP <status>`, icon data URL) and its spec, `i18n/{en,pt}.json` (the `harness.openWith` group word by word).
- `plugins/open-with/src/shared/contracts.ts`: `OpenWithTransport` interface added.
- Component `DcfHarnessOpenWithButtonComponent` (selector `ngx-decaf-harness-open-with-button`): keeps its template, classes, test ids, aria and menu order; takes `transport` input, app-wide `OPEN_WITH_TRANSPORT`, else `new OpenWithClient(apiBaseUrl.trim(), { token: apiToken })`; keeps only what it draws.
- `plugins/workspaces/src/ui/helpers/settings-section.ts`: `WorkspaceSettingsApi` takes `baseUrl` and `token?`; load asks `new OpenWithClient(api.baseUrl, { token: api.token }).apps()` with any failure giving an empty list. `plugin-settings.registry.ts` passes `...apiTarget(api)`. `plugins/workspaces/package.json` gains `@decaf-ts/harness-open-with` as optional peer.
- Wiring: three frontend tsconfig paths for `/ui`, `/ui/shell` and `/shared`; `include`/`exclude` of `tsconfig.browser-app.json`; `tailwind.css` `@source`; `src/ui` excluded in `plugins/open-with/tsconfig.json`; `./ui` export and optional peers (`@angular/core`, `@decaf-ts/for-angular`, `@decaf-ts/harness-core`, `@ngx-translate/core`) in `plugins/open-with/package.json`; `capabilities` untouched. `npm run plugin-list`; `evidence/lock.mjs` wrote the lock (including the `@decaf-ts/harness-files` peer that was already in the manifest and missing from the lock).
- Deleted: `src/ui/harness/open-with/` (empty folder removed too), its three lines in `src/ui/harness/public-api.ts`, `open-with.registration.ts` and its spec, its import and words in `WorkspacePageModel.ts`, `openWithApps`/`openWithLaunch` and the three `HarnessOpenWith*` types in `harness-api.client.ts`, the `harness.openWith` group in both application catalogues, the `api['openWithApps']` line in `main.component.spec.ts`.
- Tests: button spec moved with C18-C21 unchanged; new `open-with.client.spec.ts` only for what they do not reach; new `plugins/open-with/src/ui/plugin.spec.ts` case `takes its place in the top bar while it is on` (on, off, on again, selector, every `hostInputs` input exists); `tests/unit/plugins/open-with/open-with-model.test.ts` path; `locales.test.ts` reads the seven keys in the plugin and `settings.workspace.defaultEditor` in the app catalogues; `plugin-settings.registry.spec.ts` two C9 cases plus the existing workspace block case; `plugin-list.test.ts` expects the plugin between `modlens` and `providers`.
- `plugins/files/src/ui/components/tab/tab.component.ts`: `kindFallbackIcon` now imported from `@decaf-ts/harness-open-with/ui`; the helper is exported from the plugin's public API.

DECISION FLAGGED FOR REVIEW: export `kindFallbackIcon` from the plugin's `public-api.ts` and import it in `plugins/files` vs keeping a copy in the files plugin - the helper was in `@harness/ui` and files is its only other user; one copy in the owner is the lazier move, and the files plugin may import another plugin's `ui`.

DECISION FLAGGED FOR REVIEW: in `plugin-settings.registry.spec.ts` C9 cases read `getEditorOptions`/`setEditorOptions` by relative path from `plugins/workspaces/src/shared/models/WorkspaceSettings` vs exporting them from `@decaf-ts/harness-workspaces/ui` - no new public export for a test only; the spec file is exempt from the plugin-name rule.

Proofs:

- C3: `takes its place in the top bar while it is on` passed; C4-C7: button spec C18, C19, C20, C21 passed; C8: the `bash -c` proof exited 0; C9: `offers the editors of this computer` and `offers no editor while the plugin is off` passed; C10: `locales.test.ts C16` passed; C11: `plugin-structure.test.ts` and `plugin-list.test.ts` passed in the structure run (35 files, 537 tests).
- Screen run (slice 2): `NO_COLOR=1 npm run test:frontend -- '../../../plugins/open-with/src/ui/**/*.spec.ts' '../../../plugins/workspaces/src/ui/plugin.spec.ts' '../../ui/harness/workspaces/harness-workspace-topbar-host/*.spec.ts' '**/plugin-settings.registry.spec.ts' '**/main.component.spec.ts'` -> 8 files, 137 tests passed.
- `npm --prefix plugins/open-with run build` exit 0; `Build:` tsc server/frontend exit 0, eslint without `bin` exit 0 (44 warnings).

## Slice 4 - the new name

**Commit:** `ffe39a1f` `DECAF-895 refactor(open-in-app): rename the plugin open-with`

- `node evidence/rename.mjs --left` intersected with the dirty files of the tree: none. Ran `node evidence/rename.mjs` once: 80 files rewritten, 48 renames staged (folder `plugins/open-with` moved whole to `plugins/open-in-app`, `tests/unit/plugins/open-with` to `tests/unit/plugins/open-in-app`).
- By hand: row `["@decaf-ts/harness-open-with", "@decaf-ts/harness-open-in-app"]` in `RENAMED_PLUGINS` (`src/backend/core/config.ts`, one line); manifest `description`; `plugins/files/src/ui/components/tab/tab.component.ts` import to `@decaf-ts/harness-open-in-app/ui` (the script's files-mode replacement does not cover the package import it had just received in slice 2).
- `node evidence/lock.mjs` then `npm run plugin-list`; the peer in `plugins/workspaces/package.json` and in `package-lock.json` holds the new name.
- Tests added: `patch-overlay.test.ts` `keeps Open with off under its new name` (disabled, enabled, removed under the old name; re-enabled in Settings, the file holds only the new name); `open-in-app-plugin.test.ts` `answers nothing at the old address` (`const oldAddress = "/open-with/apps"`) and `stays off when the operator turned it off under the old name` (`const old = "@decaf-ts/harness-open-with"`).
- `packaging.test.ts` was not opened; `expect(template)` keeps the old name of `.env.template`.

DECISION FLAGGED FOR REVIEW: in the integration test `stays off...`, close the main server, boot a server of its own with `PLUGINS__DISABLED__0` set, and put the variable back at the end vs a separate test file - two servers cannot live in one process (the second boot fails with `Tool "fs_read" is already registered`); closing the first (as `genui-plugin-default.test.ts` does between its describes) lets the second boot, and the variable is restored in `finally`.

Proofs:

- C12: `check-decaf-packages.test.ts` 3 passed; C13: `boot-config.test.ts` `reads a plugin that changed its name under its old one` passed; C15: `patch-overlay.test.ts` `keeps Open with off under its new name` passed.
- Run unit: 13 files, 55 tests passed (C16 in `locales.test.ts` in the plugin).
- Run structure: 35 files, 537 tests passed; C14/C20: server run `open-in-app-plugin.test.ts` C1, C10, `answers nothing at the old address`, C7, C8, C9, C12 and `stays off when the operator turned it off under the old name` passed; `files-workspace-open.test.ts` C23 and C34 passed; `server-cjs-plugins.test.ts` passed; `host-parity.test.ts` passed.
- First server run: 1 failed (`stays off...`, `Tool "fs_read" is already registered`) before the main server was closed in the test; second run of the file: 8 tests passed.
- C17: `Run files` -> 2 files, 47 tests passed (`workspace.client.spec.ts`, `tab.component.spec.ts C85`); C18: `rename.mjs --left` -> `nothing left`; C19: `lock.mjs --check` exit 0.
- Screen run after rename: C3, C4-C7, C9, C17 all passed (138 of 139); the one failure was `main.component.spec.ts > keeps the switch of genui on, and reads its settings once, when they take a while to answer`, TypeError in `plugins/core/src/ui/connection/connection.service.ts:48` (uncommitted connections work of another session, not these files).
- `Build:` tsc server/frontend exit 0, eslint without `bin` exit 0 (44 warnings). `npm --prefix plugins/open-in-app run build` exit 0; `npm run build` exit 0 (`environment.ts` unchanged).

## Slice 5 - documents

**Commit:** the commit that carries this report, `DECAF-895 docs(open-in-app): describe the plugin under its new name`.

- Root `AGENTS.md`: module map row for `open-in-app` (plugin owns its UI; host surface open-in-app is another thing); the `src/ui` import rule keeps the menu exception and says `harness-workspace-sessions-list` still uses it.
- `README.md`: plugin list and Workspace page bullet (the `workspace.topbar.action` actions).
- `PARITY.md`: row of the plugin (UI in `plugins/open-in-app/src/ui`, `@decaf-ts/harness-open-in-app/ui`; host surface open-in-app distinguished).
- `workdocs/plugin-development.md`: a plugin owns its UI under `src/ui` (`plugin.ts`, `panels.ts`, `shell.ts`, `./ui` export).
- `plugins/open-in-app/{AGENTS,README}.md`: UI boundary instead of "ships no UI", `OpenInAppTransport`; README UI paragraph.
- `plugins/workspaces/{AGENTS,README}.md`: Workspace settings ask the editors with `OpenInAppClient` and get an empty list while the plugin is off.
- Skills: `harness-ui-components/SKILL.md` wiring row adds the `/shared` path; `references/menus-and-dialogs.md` drops "copy Open with" and names the open-in-app split button; `references/which-component.md` points to `ngx-decaf-harness-menu`.
- `workdocs/ai/project/instructions.md`: the menu decision names the present name `open-in-app`; the record of the rename decision is kept.
- `workdocs/ai/specs/STATE.md`: `AD-112` (door 1, the slot of the top bar) and `AD-113` (door 2, the name).
- `workdocs/ai/artifacts/TICKET-26-12-2026-01-...md`: status line that the Open with part is done and the right panel is left; the ticket stays open and was not moved.

Proofs: `node evidence/rename.mjs --left` -> `nothing left`.

## Complexity

5 - about 80 files, but moved by scripts already tried and held by tests that exist; what asks for care is the stored "off", the start of the application with a link to nowhere, and a tree where others work.

## Regression test

required: `patch-overlay.test.ts` "keeps Open with off under its new name", `boot-config.test.ts` "reads a plugin that changed its name under its old one" and `check-decaf-packages.test.ts`, all to write (C12, C13, C15, C16) - who turned the plugin off keeps it off, and `npm start` goes on without an install. The tests of the pin guard the rest.

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`, `evidence/link.txt`, `evidence/rename.mjs`, `evidence/lock.mjs`. No code of the product, no commit.

## Tokens

- planner: not available
- implementer: not available
