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

Not measured, by order of the request: other sessions are running their suites. **The first step of the implementer** is to run, at its base, `Build:` and the pin, and write the results here before the first edit.

| Gate | Result |
| --- | --- |
| `validate_plan.py` | 0 errors |
| `validate_checks.py`, without `--execute` | 0 errors |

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

## Complexity

5 - about 80 files, but moved by scripts already tried and held by tests that exist; what asks for care is the stored "off", the start of the application with a link to nowhere, and a tree where others work.

## Regression test

required: `patch-overlay.test.ts` "keeps Open with off under its new name", `boot-config.test.ts` "reads a plugin that changed its name under its old one" and `check-decaf-packages.test.ts`, all to write (C12, C13, C15, C16) - who turned the plugin off keeps it off, and `npm start` goes on without an install. The tests of the pin guard the rest.

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`, `evidence/link.txt`, `evidence/rename.mjs`, `evidence/lock.mjs`. No code of the product, no commit.

## Tokens

- planner: not available
- implementer: not available
