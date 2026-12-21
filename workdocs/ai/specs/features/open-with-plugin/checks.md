# Open with plugin checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p plugins/open-with/tsconfig.json --noEmit; npm --prefix plugins/open-with run build; cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0; npx eslint src/shared/settings/workspace-preferences.ts src/core/config.ts plugins/open-with src/frontend/src/app/models/WorkspacePreferencesSettings.ts src/frontend/src/app/models/workspace-preferences-form.ts src/frontend/src/app/pages/settings/plugin-settings.registry.ts src/frontend/src/app/plugins/workspace-topbar.registration.ts src/frontend/src/app/plugins/open-with.registration.ts src/frontend/src/app/components/workspace-topbar-host src/frontend/src/app/pages/workspace/WorkspacePageModel.ts src/frontend/src/app/services/harness-api.client.ts src/ui/harness/workspaces/harness-workspace-topbar
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/open-with tests/unit/shared/settings/workspace-preferences.test.ts tests/unit/server/boot-config.test.ts tests/unit/server/host/open-in-app.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/open-with-plugin.test.ts tests/integration/server/settings-workspace-branding.test.ts --runInBand --verbose
Run fe: npm run test:frontend -- 'src/app/plugins/open-with.registration.spec.ts' 'src/app/components/workspace-topbar-host/workspace-topbar-host.component.spec.ts'
Plan: workdocs/ai/specs/features/open-with-plugin/plan.md

22 checks in 5 slices · 4 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Plugin activation and application detection

**C1** - With no explicit allowlist the real loader activates `@decaf-ts/harness-open-with` as the `open-with` bundle with no error and `GET /plugins` lists it enabled; disabling it makes `GET /open-with/apps` and `POST /open-with/launch` answer `404` (AC 1)
Proof: run integration | ✓ C1 the open-with plugin is enabled by default and disabling it makes both routes answer 404

**C2** - `resolveEnabledPlugins([], [])` returns `["@decaf-ts/harness-genui", "@decaf-ts/harness-open-with"]`, an env or CLI entry is appended after both defaults, and an explicit `enabledPlugins` list still replaces all defaults (AC 1, AC 18)
Proof: run unit | ✓ C2 boot defaults include the open-with plugin

**C3** - `GET /open-with/apps` returns `200 { apps }` ordered file-manager, terminal, editors, each entry with only `{ id, name, kind, icon }` and no command, args, cwd or path; Linux probes resolve `xdg-open`, `x-terminal-emulator` and `code`, macOS detects editor bundles, Windows resolves executables through `PATHEXT`, and absent locators are omitted (AC 2, AC 3)
Proof: run unit | ✓ C3 resolves installed apps in menu order without exposing commands or paths

**C4** - `buildLaunchArgs` substitutes `{path}` only in the catalog argv template and `launchDetached` calls `spawn(command, args, { detached: true, stdio: "ignore", cwd, shell: false })`; terminal entries receive the workspace folder as `cwd` or `{path}`, file-manager entries as `{path}` (AC 4)
Proof: run unit | ✓ C4 launch argv substitutes the workspace path without a shell

**C22** - Disabling then re-enabling the plugin unmounts both `/open-with` routes (`404`) and restores them (`200`) without duplicate registration (AC 1)
Proof: run integration | ✓ C22 disabling unmounts the open-with routes and re-enabling restores them

### S2 - Launch contract and local-only refusal

**C5** - A loopback caller with a valid bearer token posting `{ workspaceId, appId: "vscode" }` gets `201 { opened: true, appId: "vscode", appName: "Visual Studio Code" }` and the injected launcher receives `/usr/bin/code` and the resolved workspace folder path once (AC 5)
Proof: run integration | ✓ C5 a loopback launch resolves the workspace and launches the requested app once

**C6** - The launch body accepts only `workspaceId` and `appId`: missing, empty, non-string or extra keys (`path`, `command`, `cwd`) answer `400`; an unregistered `workspaceId` answers `404`; an unknown or uninstalled `appId` answers `400` naming the application; no launcher runs (AC 6, AC 7)
Proof: run unit | ✓ C6 the launch body accepts only workspaceId and appId
Proof: run integration | ✓ C6 invalid launch bodies and unknown workspaces are rejected without launching

**C7** - With `HARNESS__AUTH__TOKEN` configured, `GET /open-with/apps` and `POST /open-with/launch` without a bearer token answer `401` and launch nothing; the same requests with the valid bearer token pass the REST guard (AC 8)
Proof: run integration | ✓ C7 the REST guard requires the bearer token on both routes

**C8** - `decideOpenWithAccess` allows `127.0.0.1`, `127.0.0.2`, `::1`, `0:0:0:0:0:0:0:1` and `::ffff:127.0.0.1`, denies `10.0.0.5`, `192.168.1.4`, `203.0.113.9` and an absent address, and a denied launch answers `403` before workspace lookup or launcher call even with `X-Forwarded-For: 127.0.0.1` (AC 8)
Proof: run unit | ✓ C8 launch refuses every non-loopback peer with 403 before any lookup

**C9** - A launcher rejection or `error` event (`spawn code ENOENT`), or a missing workspace folder, produces `502` `OpenWithLaunchError` whose message contains the application name and the reason and carries no `opened: true` (AC 9)
Proof: run unit | ✓ C9 a failed launch reports the application name and the reason as 502
Proof: run integration | ✓ C9 a launcher failure answers 502 naming Visual Studio Code and the reason

### S3 - Workspace Default editor setting

**C10** - `normalizeWorkspacePreferences` returns `defaultEditor: null` for omitted, `null` and `""`, accepts `"vscode"`, `"file-manager"` and `"open-with-2"`, and rejects a non-string, `"../code"`, `"Visual Studio Code"` and `"-vscode"` with `400` naming `defaultEditor` (AC 10, AC 11)
Proof: run unit | ✓ C10 normalizeWorkspacePreferences stores a valid defaultEditor and rejects the rest

**C11** - `PUT /settings` with a workspace group `defaultEditor: "vscode"` answers `200` and `GET /settings` returns `"vscode"`; `"../code"` and `"Visual Studio Code"` answer `400` naming `defaultEditor` and leave the stored group unchanged; a group stored without the field reads `defaultEditor: null` (AC 10, AC 11)
Proof: run integration | ✓ C11 defaultEditor round-trips through settings and invalid values are rejected

**C12** - The workspace form options list only installed apps of kind `editor` (never file manager or terminal), the empty selection saves `defaultEditor: null`, and saving `Cursor` sends `workspace.defaultEditor: "cursor"` in the `PUT /settings` payload (AC 12)
Proof: run unit | ✓ C12 the workspace form lists only installed editors and saves the chosen id

**C13** - Every new `settings.workspace.defaultEditor.*` and `harness.openWith.*` key exists with a non-empty string in both `src/frontend/src/assets/i18n/en.json` and `pt.json` (AC 19)
Proof: run unit | ✓ C13 every new open-with key exists in both locales

### S4 - Topbar split button and menu

**C14** - The Workspace topbar host renders the registered open-with action as the rightmost control of the topbar action row, after the new-session button, and forwards `workspaceId`, `workspacePath`, `defaultEditor`, `apiBaseUrl` and `apiToken` (AC 13)
Proof: run fe | ✓ C14 the topbar renders the open-with action after the new-session button

**C15** - The split button renders a main button and an arrow button with `aria-haspopup="menu"` and `aria-expanded`; the menu lists installed apps in catalog order (`File Manager`, `Terminal`, editors) with each catalog icon and name, then `Copy path`, and both trigger buttons carry translated accessible names (AC 13, AC 17)
Proof: run fe | ✓ C15 the split button menu lists file manager, terminal, editors and Copy path in order

**C16** - Main-part clicks post `{ workspaceId, appId }` with the installed default editor, or `file-manager` when `defaultEditor` is `null` or names an uninstalled editor; the main button is disabled when neither is available (AC 14)
Proof: run fe | ✓ C16 the main action opens the default editor or falls back to the file manager

**C17** - Choosing a menu application posts that `appId` and closes the menu; choosing `Copy path` writes the workspace path via `navigator.clipboard.writeText`, closes the menu and shows the translated confirmation (AC 15)
Proof: run fe | ✓ C17 menu apps launch and Copy path copies the workspace path

**C18** - A failed launch shows a `role="alert"` message containing the application name and the server reason; a failed or `404` `GET /open-with/apps` renders no split button (AC 16)
Proof: run fe | ✓ C18 a failed launch shows the app name and reason and a missing catalog hides the button

**C19** - The pure `open-with-model` helper resolves the main action and menu rows for installed and missing editors, missing file manager or terminal, and an empty catalog (AC 13, AC 14)
Proof: run unit | ✓ C19 main action and menu model cover installed and missing editors

### S5 - Packaging, docs and unchanged host surface

**C20** - `build:plugins` lists `plugins/open-with`; `.env.template` and `src/core/config.ts` default-plugin documentation name `@decaf-ts/harness-open-with`; `plugins/open-with/README.md` and `AGENTS.md` document both routes, the catalog kinds, `workspace.defaultEditor` and the local-only rule; `PARITY.md` §4 records the plugin; no plugin file imports `src/server` or `src/frontend` (AC 18)
Proof: run unit | ✓ C20 packaging and docs list the open-with plugin and its boundaries

**C21** - The existing host open-in-app unit suite passes unchanged: the host catalog still lists exactly `["vscode","cursor","file-manager"]` and its open/reveal behavior is untouched (AC 20)
Proof: run unit | ✓ exposes the file-manager catalog entry as the default app

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| Surface `GET /open-with/apps` statuses (3) | 200 C3 · 401 C7 · 404 C1, C22 | - |
| Surface `POST /open-with/launch` statuses (6) | 201 C5 · 400 C6 · 401 C7 · 403 C8 · 404 C1, C6, C22 · 502 C9 | - |
| Landing doors (4) | persisted settings key C10, C11, C12 · launch HTTP contract C3, C5, C6, C8 · plugin identity and default C1, C2, C20 · topbar action extension C14, C15 | - |
| Editor catalog entries (4) | vscode C3 · cursor C3 · zed C3 · sublime C3 | - |
| App kinds (3) | file-manager C3, C4 · terminal C3, C4 · editor C3, C12 | - |
| Platform locators (3) | linux C3 · darwin C3 · win32 C3 | - |
| Launch body validation examples (5) | extra path C6 · extra command C6 · missing appId C6 · empty workspaceId C6 · unknown app C6 | - |
| Loopback peer examples (6) | 127.0.0.1 C8 · 127.0.0.2 C8 · ::1 C8 · ::ffff:127.0.0.1 C8 · 10.0.0.5 C8 · absent C8 | - |
| defaultEditor normalization examples (6) | omitted fallback C10 · null C10 · empty string C10 · valid id C10 · non-string C10 · bad format C10 | - |
| Main action cases (4) | default editor installed C16 · default null C16 · default editor uninstalled C16 · no target disabled C16 | - |
| Menu items (4) | File Manager C15 · Terminal C15 · editors C15 · Copy path C15 | - |
| Launch outcomes (4) | success C5 · failure 502 C9 · non-loopback 403 C8 · missing token 401 C7 | - |
| Locale catalogues (2) | en C13 · pt C13 | - |
| Regression guards (2) | boot defaults C2 · host open-in-app C21 | - |
| Plugin state transitions (2) | disabled 404 C1, C22 · re-enabled 200 C22 | - |

## Swept

- validation: C6, C10, C11
- failure modes: C9, C18
- idempotency: C22 (disable and re-enable restore the routes without duplicate registration)
- authorization: C7, C8 - bearer REST guard plus the loopback-only launch rule
- concurrency: n/a - detection is read-only and uncached; launches spawn independent detached commands with no shared mutable state
- data lifecycle: C10, C11, C12 - defaultEditor persists, reopens unchanged, absent groups read null
- dependency failure: C9, C18 - launcher failure and catalog endpoint failure
- state transitions: C1, C22 - plugin enabled/disabled route availability
- observability: n/a - no metric, audit or log-shape requirement in the ticket; launches log through the service logCtx convention

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none - specification-only run; the planner wrote `evidence/PROPOSALS.md` itself
- **Boundary:** none closed
- **Abandoned:** none
- **Walked:** none - no screen state has a binding capture; UI behavior is proven by Angular specs
