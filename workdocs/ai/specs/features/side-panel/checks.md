# The side panel becomes a plugin, step B: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npx tsc -p plugins/side-panel/tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run lint`
Run screen: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/side-panel/src/ui/**/*.spec.ts'`
Run general: `NO_COLOR=1 npm run test:frontend -- '../ui/harness/plugins/*.spec.ts' '../ui/harness/workspaces/**/*.spec.ts'`
Run shell: `NO_COLOR=1 npm run test:frontend -- 'src/app/components/shell/**/*.spec.ts' 'src/app/plugins/*.spec.ts'`
Run users: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/browser/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/**/*.spec.ts' '../../../plugins/dummy/src/ui/**/*.spec.ts' '../../../plugins/files/src/ui/**/*.spec.ts' '../../../plugins/git/src/ui/**/*.spec.ts' '../../../plugins/terminal/src/ui/**/*.spec.ts' '../../../plugins/voice/src/ui/**/*.spec.ts' '../../../plugins/workspaces/src/ui/**/*.spec.ts'`
Run settings: `npx vitest run plugins/side-panel/tests --reporter=verbose`
Run structure: `npx vitest run tests/unit/structure tests/unit/plugins/browser/structure.test.ts tests/unit/server/boot-config.test.ts tests/unit/frontend/harness-ui tests/unit/module-singletons.test.ts --reporter=verbose`
Run server: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/side-panel-plugin.test.ts tests/integration/server/chat-plugin.test.ts tests/integration/server/p9m-catalogue-live.test.ts tests/integration/server/plugin-add-remove-symmetry.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/side-panel/plan.md`

The commands run from the root, one at a time on the machine. When a filter of the front-end run is not taken as written here, the same files are named one by one and the line is corrected in this file.
`Run server` reads builds: `npm run build` and `npm --prefix plugins/side-panel run build` before it.

22 checks in 3 slices · 4 one-way doors · 0 open that block

## Checks

### S1 - a tab belongs to its page

**C1** - Page with no workspace: tab opened in `p1` with no folder; `p2` gives `/b`, the tab has none; `p1` gives `/a`, it has `/a`; back to `p2`, still `/a` (AC 1, door 1)
Proof: run screen | ✓ tabs.hooks.spec.ts gives a tab the folder of its own session

**C2** - Guest of `s2` (`w2`, `/two`) while `s1` (`w1`, `/one`) is on screen: no tab; with `s2` on screen, one tab with `w2` and `/two` (AC 2)
Proof: run screen | ✓ tabs.hooks.spec.ts a guest of a session that is not on screen waits for it

**C3** - Two pages with no workspace: a rename in one keeps the closed tab `a` of the other, and changes the closed ones of its own two sessions (AC 3)
Proof: run screen | ✓ tabs.hooks.spec.ts renames the recently closed tabs of its own page only

**C4** - A tab dropped on the right half of a pane opens a second pane with it, and one dropped on a strip joins it (AC 15)
Proof: run screen | ✓ tabs.component.spec.ts splits the pane where a tab is dropped

### S2 - the settings

**C5** - With no saved row the answer is `{ id: "side-panel", closedTabs: 8, openInNewConversation: false, closeWithLastTab: true }`, created once for reads that arrive together (AC 4, door 3)
Proof: run settings | ✓ bundle.test.ts start with what the panel does today

**C6** - `closedTabs` of `-1`, `51`, `1.5`, `"3"` and `null`, a switch that is `"yes"`, an unknown field, `id`, `null` and a list: `400`, and the row does not change (AC 8)
Proof: run settings | ✓ bundle.test.ts refuse

**C7** - The manifest repeats the `@panel` of the model, and the model is registered with its routes and disposers (AC 10)
Proof: run settings | ✓ bundle.test.ts repeats the settings panel in the manifest
Proof: run settings | ✓ bundle.test.ts registers the model and the routes, each with its disposer

**C8** - Nine tabs closed: 8 offered; set to 3: 3 offered at once; set to 0: none (AC 4, AC 5)
Proof: run screen | ✓ state.service.spec.ts offers as many closed tabs as the setting says

**C9** - Off: a new conversation starts closed. On: it opens on one "New tab" and stays open with the first message; closed by the person stays closed; the setting arriving late opens it; an existing conversation does not change; with no workspace nothing opens (AC 4, AC 6)
Proof: run screen | ✓ tabs.hooks.spec.ts opens an empty conversation only when the setting says so

**C10** - A new conversation with the setting on leaves the drawer of a narrow window closed (AC 6)
Proof: run shell | ✓ root-shell.component.spec.ts keeps the narrow drawer closed

**C11** - On: the panel closes with its last tab. Off: it stays with one "New tab", also when only a guest had opened it; a panel the person closed stays closed when a tab of a hidden session goes (AC 4, AC 7)
Proof: run screen | ✓ tabs.hooks.spec.ts keeps the panel open without its last tab only when the setting says so

**C12** - The plugin reads the settings once when the first conversation or workspace comes on screen, sends the number as a number, applies the answer of a save at once, and after a failed read keeps the defaults and asks again with the next key (AC 9)
Proof: run screen | ✓ plugin.spec.ts reads the settings with the first conversation

**C13** - Every text of the section exists in both languages, with "Painel lateral" and "Side panel" (AC 10)
Proof: run structure | ✓ plugin-structure.test.ts every plugin of the folder follows the rules
Proof: `node -e "const t=(l)=>require('./plugins/side-panel/src/ui/i18n/'+l+'.json').sidePanel.settings.title; process.exit(t('pt')==='Painel lateral'&&t('en')==='Side panel'?0:1)"`

### S3 - the switch

**C14** - The old folder does not exist and nothing outside `workdocs` names it, its component, its stub or its state class (AC 11)
Proof: `bash -c '! test -e src/ui/harness/right-panel && ! git grep -nE "harness/right-panel|right-panel\.registry|HarnessRightPanel(Component|StubComponent)|DcfHarnessRightPanelStateService|ngx-decaf-harness-right-panel" -- . ":!workdocs" ":!graphify-out"'`

**C15** - None of the 38 titles of the old specs was lost, nor those of the guard, the lazy loading and the active plugins (AC 11, AC 15)
Proof: `bash workdocs/ai/specs/features/side-panel/evidence/titles.sh f960a31c`
Proof: run general | ✓ leave-workspace.guard.spec.ts keeps the user in the workspace on every route out
Proof: run general | ✓ lazy-component.spec.ts asks its loader once
Proof: run general | ✓ plugin-activity.spec.ts tells its readers only when the ids change

**C16** - On a started server the plugin is on and locked although the disabled list names it; disabling and removing it answer `409`; its settings are read, saved and refused, and need the token when there is one (AC 8, AC 12, door 3, door 4)
Proof: run server | ✓ side-panel-plugin.test.ts is on and locked
Proof: run server | ✓ side-panel-plugin.test.ts refuses to be turned off or removed
Proof: run server | ✓ side-panel-plugin.test.ts answers 200, 400 and 401 on its settings
Proof: run server | ✓ p9m-catalogue-live.test.ts

**C17** - A value saved is there after the server starts again on the same data (AC 9)
Proof: run server | ✓ side-panel-plugin.test.ts keeps the settings after a restart

**C18** - The default list has 12 plugins and the locked one 4, with the side panel in both; the application lists it; the dummy is the only reference; only the files of the contract name it (AC 12)
Proof: run structure | ✓ boot-config.test.ts STEP 10 - the env/command-line path always keeps the default plugins
Proof: run structure | ✓ plugin-list.test.ts holds the plugins that have src/ui/plugin.ts
Proof: run structure | ✓ plugin-list.test.ts is the only file of the application that names them

**C19** - `src/ui` names only `/ui/registry`, the registry has nothing of `@harness/ui` at run time, and the light entry reaches no component (AC 13, door 2)
Proof: `bash -c '! git grep -nE "harness-side-panel" -- src/ui | grep -v "harness-side-panel/ui/registry" && ! grep -nE "^import \{.*@harness/ui" plugins/side-panel/src/ui/registry.ts && ! grep -nE "components/|harness-core/ui\"" plugins/side-panel/src/ui/{shell,plugin,registry}.ts plugins/side-panel/src/ui/services/state.service.ts'`

**C20** - The Workspace is the page of the panel while the plugin is on, `WorkspaceService` is built by the first reading and not by the start, and the page leaves with the plugin (AC 14, door 1)
Proof: run users | ✓ plugin.spec.ts gives the Workspace to the side panel

**C21** - The shell, the bottom part and the plugins do what they did, their expectations unchanged (AC 15)
Proof: run shell | ✓ root-shell.component.spec.ts C41 Mod+P opens the files entry shows the region and blocks print
Proof: run shell | ✓ root-shell.panel-state.spec.ts does not count applying the state of a session
Proof: run shell | ✓ right.component.spec.ts floats: drags by the bar
Proof: run shell | ✓ plugin-panels.spec.ts C1 the terminal card mounts the terminal panel
Proof: run general | ✓ bottom.component.spec.ts
Proof: run users | ✓ terminal-panel.service.spec.ts C16 a pinned terminal shows in another session
Proof: run users | ✓ provide.spec.ts draws the screen with the injector of the plugin
Proof: run users | ✓ chat.service.spec.ts

**C22** - The lock file says what each changed manifest says (AC 12)
Proof: `node workdocs/ai/specs/features/side-panel/evidence/lock.mjs --check`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| points of the review (3) | folder C1 · guest C2 · closed tabs C3 | - |
| settings (3), at their default and changed | `closedTabs` C5, C8 · `openInNewConversation` C5, C9, C10 · `closeWithLastTab` C5, C11 | - |
| refused by the save (4 kinds) | number out of range or not whole C6 · wrong type C6 · unknown field or id C6 · body that is no object C6 | - |
| `GET /side-panel/settings` statuses (2) | 200 C16 · 401 C16 | - |
| `PUT /side-panel/settings` statuses (3) | 200 C16 · 400 C6, C16 · 401 C16 | - |
| where the package is resolved (5) | server C16 · application, by the `Build:` line and C18 · front-end specs C20, C21 · Node tests C18 · lock file C22 | - |
| behaviours of today (11) | tabs C15 · split C15 · drag to split C4 · closed tabs C8, C15 · unsaved question C15 · draft, session and archive C15 · detached window and drawer C21 · bottom region C21 · shortcuts C15, C21 · requests of other plugins C21 · plugins, lazy loading and terminals C15, C21 | - |
| what happens to the 21 old files (2 fates) | moved C15 · deleted C14 | - |
| doors (4) | 1 C1, C20 · 2 C19 · 3 C5, C16 · 4 C16, C18 | - |

## Swept

- validation: C6, C16 - the server checks; the form checks too, but is not the boundary
- failure modes: C12 - a read that fails keeps the defaults; a save that is refused shows its field, existing in the settings page
- idempotency: C15 - a request is served once, also after the panel is mounted again
- authorization: C16
- concurrency: C5 - reads that arrive together create one row; two saves at once keep both, in the same file
- data lifecycle: C17; the tabs live in the memory of the page
- dependency failure: C15 - a plugin that is off, a content that does not load
- state transitions: C1, C2, C9, C11
- observability: C16 - the save is logged with the names of the fields, never the values

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** nothing; no browser in this delivery, the owner looks at the screen
- **Switch (slices 3 and 4):** every proof C1 to C22 passes at `65ad27fa`; the whole `npm run test:unit` and `npm run test:frontend` were run once after it (failures outside this change recorded in `REPORT.md`).
