# Open with becomes open-in-app: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint plugins/open-in-app plugins/workspaces plugins/files/src src/ui/harness/workspaces src/backend/core/config.ts src/backend/server src/frontend/src/app bin tests/unit/structure tests/unit/bin`
Run structure: `npx vitest run tests/unit/structure tests/unit/module-singletons.test.ts tests/unit/test-runner-partition.test.ts --reporter=verbose`
Run unit: `npx vitest run tests/unit/plugins/open-in-app tests/unit/plugins/workspaces tests/unit/server/patch-overlay.test.ts tests/unit/server/boot-config.test.ts tests/unit/bin/check-decaf-packages.test.ts --reporter=verbose`
Run screen: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/open-in-app/src/ui/**/*.spec.ts' '../../../plugins/workspaces/src/ui/plugin.spec.ts' '../../ui/harness/workspaces/harness-workspace-topbar-host/*.spec.ts' '**/plugin-settings.registry.spec.ts' '**/main.component.spec.ts'`
Run files: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/files/src/ui/transport/workspace.client.spec.ts' '../../../plugins/files/src/ui/components/tab/tab.component.spec.ts'`
Run server: `NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" npx vitest run tests/integration/server/open-in-app-plugin.test.ts tests/integration/server/files-workspace-open.test.ts tests/integration/server/server-cjs-plugins.test.ts tests/integration/server/host-parity.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/open-in-app/plan.md`

The commands run from the root, one at a time. `Run server` needs the builds on disk: `npm --prefix plugins/open-in-app run build`, and `npm run build` when `lib` is older than `src/backend`. Until slice 4 the paths, names and routes still say `open-with`: read the proofs of S1 to S3 that way.
A line of a run is copied from the source of the tests; when a run writes it in another way, correct it here with the line of the run. Look at the number of files a front-end run says: a glob that finds nothing is no proof.

20 checks in 4 slices · 2 one-way doors · 0 open that block

## Checks

### S1 - the top bar has a slot

**C1** - A panel of `workspace.topbar.action` reaches the registry with its order, loader and inputs, and leaves when its plugin is off (AC 1, AC 2, door 1)
Proof: run screen | ✓ plugin.spec.ts gives an action to the top bar

**C2** - The host loads the component, draws two actions by order after the new conversation button, and gives each only the inputs it names (AC 1)
Proof: run screen | ✓ harness-workspace-topbar-host.component.spec.ts C17

### S2 - the plugin owns its screen

**C3** - With the plugin on, the slot gets `open-in-app.action`, its component has the selector `ngx-decaf-harness-open-in-app-button` and every input the entry names; off, nothing; on again, back (AC 2, door 2)
Proof: run screen | ✓ plugin.spec.ts takes its place in the top bar while it is on

**C4** - The menu has the file manager, the terminals, the editors and Copy path, in this order, with the icon of each or the one of its kind; the icon request carries the token (AC 3)
Proof: run screen | ✓ button.component.spec.ts C18

**C5** - The main button opens the default editor, or the file manager when there is none or it is gone, and is off with neither (AC 3, AC 11)
Proof: run screen | ✓ button.component.spec.ts C19

**C6** - A row launches its application, and Copy path copies the folder and says so (AC 3)
Proof: run screen | ✓ button.component.spec.ts C20

**C7** - A refused launch says the application and the reason, word by word as today; a list that answers 404 draws no button (AC 3)
Proof: run screen | ✓ button.component.spec.ts C21

**C8** - No file of the old place is left, and neither `src/ui`, the stories apart, nor `src/frontend` names the button, its route or its texts (AC 4)
Proof: `bash -c '! git ls-files | grep -E "^src/ui/harness/open-|open-(with|in-app)\.registration" && ! git grep -nE "OpenWith|OpenInAppButton|openInAppLaunch|openInApps|\"openInApp\"|/open-in-app/(apps|launch)" -- src/ui src/frontend/src ":!src/ui/stories" ":!*.spec.ts" ":!src/frontend/src/app/plugins/plugins.generated.ts"'`

**C9** - The workspace settings get the editors from `/open-in-app/apps`, and none, with no error, when it answers 404 (AC 5)
Proof: run screen | ✓ plugin-settings.registry.spec.ts offers the editors of this computer
Proof: run screen | ✓ plugin-settings.registry.spec.ts offers no editor while the plugin is off

**C10** - The seven texts exist in en and pt, in the plugin (AC 6)
Proof: run unit | ✓ locales.test.ts C16

**C11** - The plugin follows every structure rule, with no row in the table of pending work, and is in the generated list (AC 4)
Proof: run structure | ✓ plugin-structure.test.ts every plugin of the folder follows the rules
Proof: run structure | ✓ plugin-list.test.ts holds the plugins that have src/ui/plugin.ts

### S3 - the start accepts the change of name

**C12** - A leftover link to a folder of `plugins/*` that is gone: exit 0, its name and "npm install" in the output; a link to any other place that is gone: exit 1; with `--strict`: exit 1 (AC 7)
Proof: run unit | ✓ check-decaf-packages.test.ts lets the start go on with the link of a workspace that is gone
Proof: run unit | ✓ check-decaf-packages.test.ts refuses a link to any other place that is gone
Proof: run unit | ✓ check-decaf-packages.test.ts refuses it in strict mode

**C13** - The environment and the command line under an old name give the new one, once, in the enabled and in the disabled list (AC 8)
Proof: run unit | ✓ boot-config.test.ts reads a plugin that changed its name under its old one

### S4 - the new name

**C14** - The four routes answer as before under `/open-in-app`, 404 with the plugin off, 401 with no token, 403 from another computer; `/open-with/apps` answers 404 (AC 9)
Proof: run server | ✓ open-in-app-plugin.test.ts C1
Proof: run server | ✓ open-in-app-plugin.test.ts C10
Proof: run server | ✓ open-in-app-plugin.test.ts answers nothing at the old address

**C15** - `open-with` in the disabled list of the stored file gives `open-in-app` disabled; turned on again, the file holds only the new name (AC 10)
Proof: run unit | ✓ patch-overlay.test.ts keeps Open with off under its new name
The case also has the old name enabled (it gives the new one) and removed (it stays removed).

**C16** - `PLUGINS__DISABLED__0` with the old name gives a server where `open-in-app` is off (AC 8, AC 10)
Proof: run server | ✓ open-in-app-plugin.test.ts stays off when the operator turned it off under the old name

**C17** - Files lists the applications and opens a path at the new address, through the real server too (AC 12)
Proof: run files | ✓ workspace.client.spec.ts
Proof: run files | ✓ tab.component.spec.ts C85
Proof: run server | ✓ files-workspace-open.test.ts C34

**C18** - The old name is left only where the plan says (AC 13)
Proof: `node workdocs/ai/specs/features/open-in-app/evidence/rename.mjs --left`

**C19** - The lock holds the workspace, its link and its two nested packages under the new name, equal to the manifest, and the peers of `plugins/workspaces` equal to its own (AC 14)
Proof: `node workdocs/ai/specs/features/open-in-app/evidence/lock.mjs --check`

**C20** - With the plugin in the same server, `/host/apps` and `/host/open` of the host surface open-in-app answer as before (AC 9)
Proof: run server | ✓ host-parity.test.ts

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /open-in-app/apps` statuses (3) | 200 C14 · 401 C14 · 404 C14 | - |
| `GET /open-in-app/apps/:id/icon` statuses (3) | 200 C14 · 401 C14 · 404 C14 | - |
| `POST /open-in-app/launch` statuses (6) | 201 C14 · 400 C14 · 401 C14 · 403 C14 · 404 C14 · 502 C14 | - |
| `POST /open-in-app/launch-path` statuses (6) | 201 C17 · 400 C17 · 401 C14 · 403 C17 · 404 C17 · 502 C17 | - |
| who calls the address (4) | button C4 · settings C9 · Files C17 · mock of the stories C18 | - |
| where a stored name can be (5) | file: disabled C15 · file: enabled C15 · file: removed C15 · environment C13, C16 · command line C13 | - |
| links of `node_modules` (3) | workspace gone C12 · other place gone C12 · strict C12 | - |
| doors (2) | 1 C1, C2 · 2 C3, C14 | - |

## Swept

- validation: C17 - paths of `launch-path`, tests that exist
- failure modes: C7, C9
- idempotency: C15 - the old and the new name together count once
- authorization: C14
- concurrency: n/a - nothing shared is written
- data lifecycle: C15, C16, C5 - what was stored goes on
- dependency failure: C7 - the server does not answer; C12 - no install yet
- state transitions: C1, C3 - plugin on, off, on
- observability: C12 - the start says what is left over

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** nothing by the implementer: no browser. What the owner looks at is in `REPORT.md`
