# Open with plugin checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p plugins/open-with/tsconfig.json --noEmit; npm --prefix plugins/open-with run build; cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0; npx eslint src/shared/settings/workspace-preferences.ts src/core/config.ts plugins/open-with src/frontend/src/app/models/WorkspacePreferencesSettings.ts src/frontend/src/app/pages/settings/plugin-settings.registry.ts src/frontend/src/app/plugins/workspace-topbar.registration.ts src/frontend/src/app/plugins/open-with.registration.ts src/frontend/src/app/components/workspace-topbar-host/workspace-topbar-host.component.ts src/frontend/src/app/components/workspace-topbar-host/theme.ts src/frontend/src/app/pages/workspace/WorkspacePageModel.ts src/frontend/src/app/services/harness-api.client.ts src/ui/harness/workspaces/harness-workspace-topbar
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/open-with tests/unit/shared/settings/workspace-preferences.test.ts tests/unit/server/boot-config.test.ts tests/unit/server/host/open-in-app.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/open-with-plugin.test.ts tests/integration/server/settings-workspace-branding.test.ts --runInBand --verbose
Run fe: npm run test:frontend -- 'src/app/plugins/open-with.registration.spec.ts' 'src/app/components/workspace-topbar-host/workspace-topbar-host.component.spec.ts'
Plan: workdocs/ai/specs/features/open-with-plugin/plan.md

24 checks in 5 slices · 5 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Plugin activation and machine application discovery

**C1** - With no explicit allowlist the real loader activates `@decaf-ts/harness-open-with` as the `open-with` bundle with no error and `GET /plugins` lists it enabled; disabling it makes `GET /open-with/apps`, `GET /open-with/apps/:id/icon` and `POST /open-with/launch` answer `404` (AC 1)
Proof: run integration | ✓ C1 the open-with plugin is enabled by default and disabling it makes the open-with routes answer 404

**C2** - `resolveEnabledPlugins([], [])` returns `["@decaf-ts/harness-genui", "@decaf-ts/harness-open-with"]`, an env or CLI entry is appended after both defaults, and an explicit `enabledPlugins` list still replaces all defaults (AC 1, AC 18)
Proof: run unit | ✓ C2 boot defaults include the open-with plugin

**C3** - Linux discovery reads installed `[Desktop Entry]` files from XDG user and system application dirs, flatpak exports, the snap desktop directory and JetBrains Toolbox directories; skips `Hidden=true`, `NoDisplay=true` and unresolved `TryExec`; user dir wins over system duplicates; classifies `TerminalEmulator` as terminal, `Development`/`IDE`/`TextEditor` as editor and the `inode/directory` mime default or `FileManager` entry as file-manager; returns fixture entries for every named example (VS Code, VS Code Insiders, VSCodium, Cursor, Windsurf, Zed, Sublime Text, Trae, Kiro, Positron, Neovim, IntelliJ IDEA, WebStorm, PhpStorm, PyCharm, GoLand, RubyMine, CLion, Rider, Android Studio, Fleet, Antigravity IDE; GNOME Terminal, Konsole, Ghostty, kitty, Alacritty, WezTerm, Xfce Terminal) with their own `Name`, plus an unknown `acme-editor.desktop` (`Categories=Development;IDE;`) and omits uninstalled entries (AC 2)
Proof: run unit | ✓ C3 Linux discovery lists installed editors and terminals from desktop entries

**C4** - macOS discovery enumerates `.app` bundles in `/Applications`, `/System/Applications` and `~/Applications` using `Info.plist` names and category/name classification (VS Code, Cursor, Zed, Sublime Text, iTerm2 examples plus an unknown `Acme.app`); Windows discovery enumerates Start Menu shortcuts and `App Paths` entries (Windows Terminal example plus an unknown shortcut); both return only installed entries and omit absent ones (AC 3)
Proof: run unit | ✓ C4 macOS and Windows discovery list installed editors and terminals without an allowlist

**C5** - `GET /open-with/apps` answers `200 { apps }` ordered file manager, terminals, editors with only `{ id, name, kind, icon }`, ids matching `/^[a-z0-9][a-z0-9._-]{0,127}$/`, `icon` an `/open-with/apps/<id>/icon` URL or `null`, and no command, args, cwd or path; `GET /open-with/apps/:id/icon` answers `200` with the app's own icon bytes and `image/png`, `image/svg+xml` or `image/x-icon`, and `404` for an unknown id or an app without a resolved icon (AC 4)
Proof: run unit | ✓ C5 the apps response carries only discovered ids names kinds and icon urls
Proof: run unit | ✓ C5 the icon route serves the app's own icon bytes and 404s when absent

**C6** - `buildLaunchSpec` builds argv from the discovered entry: Linux `Exec=` with `%f`/`%F`/`%u`/`%U` replaced by the workspace folder, `%i`/`%c`/`%k`/`%d`/`%D`/`%n`/`%N`/`%v`/`%m` handled, `Terminal=true` wrapped through the discovered terminal emulator (or a 502 naming the app when none is discovered); macOS `open -a <bundle> <path>`; Windows discovered executable with the path; `launchDetached` calls `spawn(command, args, { detached: true, stdio: "ignore", cwd, shell: false })` (AC 5)
Proof: run unit | ✓ C6 buildLaunchSpec builds argv from the discovered desktop entry without a shell

**C7** - Disabling then re-enabling the plugin unmounts all `/open-with` routes (`404`) and restores them (`200`) without duplicate registration (AC 1)
Proof: run integration | ✓ C7 disabling unmounts the open-with routes and re-enabling restores them

### S2 - Launch contract and local-only refusal

**C8** - A loopback caller with a valid bearer token posting `{ workspaceId, appId: "<discovered editor id>" }` gets `201 { opened: true, appId, appName }` where `appName` is the discovered app's own name, and the injected launcher receives the discovered command and the workspace folder path once (AC 6)
Proof: run integration | ✓ C8 a loopback launch resolves the workspace and launches the discovered app once

**C9** - The launch body accepts only `workspaceId` and `appId`: missing, empty, non-string or extra keys (`path`, `command`, `cwd`) answer `400`; an unregistered `workspaceId` answers `404`; an `appId` not in the current discovery result answers `400` naming the application; no launcher runs (AC 7)
Proof: run unit | ✓ C9 the launch body accepts only workspaceId and a discovered appId
Proof: run integration | ✓ C9 invalid launch bodies and unknown workspaces are rejected without launching

**C10** - With `HARNESS__AUTH__TOKEN` configured, `GET /open-with/apps`, `GET /open-with/apps/:id/icon` and `POST /open-with/launch` without a valid bearer token answer `401` and launch nothing; the same requests with the valid bearer token pass the REST guard (AC 8)
Proof: run integration | ✓ C10 the REST guard requires the bearer token on every open-with route

**C11** - `decideOpenWithAccess` allows `127.0.0.1`, `127.0.0.2`, `::1`, `0:0:0:0:0:0:0:1` and `::ffff:127.0.0.1`, denies `10.0.0.5`, `192.168.1.4`, `203.0.113.9` and an absent address, and a denied launch answers `403` before workspace lookup or launcher call even with `X-Forwarded-For: 127.0.0.1` (AC 8)
Proof: run unit | ✓ C11 launch refuses every non-loopback peer with 403 before any lookup

**C12** - A launcher rejection or `error` event (`spawn acme-editor ENOENT`), or a missing workspace folder, produces `502` `OpenWithLaunchError` whose message contains the application name and the reason and carries no `opened: true` (AC 9)
Proof: run unit | ✓ C12 a failed launch reports the application name and the reason as 502
Proof: run integration | ✓ C12 a launcher failure answers 502 naming the discovered app and the reason

### S3 - Workspace Default editor setting

**C13** - `normalizeWorkspacePreferences` returns `defaultEditor: null` for omitted, `null` and `""`, accepts `"code.desktop"`, `"com.microsoft.vscode"`, `"vscode"` and `"open-with-2"`, and rejects a non-string, `"../code"`, `"Visual Studio Code"`, `"-vscode"`, `"a/b"` and a 129-character id with `400` naming `defaultEditor` (AC 10, AC 11)
Proof: run unit | ✓ C13 normalizeWorkspacePreferences stores a valid defaultEditor and rejects the rest

**C14** - `PUT /settings` with a workspace group `defaultEditor: "code.desktop"` answers `200` and `GET /settings` returns `"code.desktop"`; `"../code"` and `"Visual Studio Code"` answer `400` naming `defaultEditor` and leave the stored group unchanged; a group stored without the field reads `defaultEditor: null` (AC 10, AC 11)
Proof: run integration | ✓ C14 defaultEditor round-trips through settings and invalid values are rejected

**C15** - The workspace form options list only discovered apps of kind `editor` (never file manager or terminals), the empty selection saves `defaultEditor: null`, and saving a discovered editor `Cursor` sends `workspace.defaultEditor: "cursor.desktop"` in the `PUT /settings` payload (AC 12)
Proof: run unit | ✓ C15 the workspace form lists only discovered editors and saves the chosen id

**C16** - Every new `settings.workspace.defaultEditor.*` and `harness.openWith.*` key exists with a non-empty string in both `src/frontend/src/assets/i18n/en.json` and `pt.json` (AC 19)
Proof: run unit | ✓ C16 every new open-with key exists in both locales

### S4 - Topbar split button and menu

**C17** - The Workspace topbar host renders the registered open-with action as the rightmost control of the topbar action row, after the new-session button, and forwards `workspaceId`, `workspacePath`, `defaultEditor`, `apiBaseUrl` and `apiToken` (AC 13)
Proof: run fe | ✓ C17 the topbar renders the open-with action after the new-session button

**C18** - The split button renders a main button and an arrow button with `aria-haspopup="menu"` and `aria-expanded`; the menu lists discovered apps in order (file manager, terminals, editors) with each own name and icon loaded from its authenticated icon URL (kind fallback icon when `icon` is `null` or the request fails), then `Copy path`, and both trigger buttons carry translated accessible names (AC 13, AC 17)
Proof: run fe | ✓ C18 the split button menu lists discovered file manager, terminals, editors and Copy path

**C19** - Main-part clicks post `{ workspaceId, appId }` with the discovered default editor id, or the discovered file manager id when `defaultEditor` is `null` or not discovered; the main button is disabled when neither is available (AC 14)
Proof: run fe | ✓ C19 the main action opens the discovered default editor or falls back to the file manager

**C20** - Choosing a menu application posts that discovered `id` and closes the menu; choosing `Copy path` writes the workspace path via `navigator.clipboard.writeText`, closes the menu and shows the translated confirmation (AC 15)
Proof: run fe | ✓ C20 menu apps launch and Copy path copies the workspace path

**C21** - A failed launch shows a `role="alert"` message containing the application name and the server reason; a failed or `404` `GET /open-with/apps` renders no split button (AC 16)
Proof: run fe | ✓ C21 a failed launch shows the app name and reason and a missing catalog hides the button

**C22** - The pure `open-with-model` helper resolves the main action and menu rows for arbitrary discovered apps (unknown names, apps with `icon: null`, missing file manager or terminals, missing default editor, empty catalog) (AC 13, AC 14)
Proof: run unit | ✓ C22 main action and menu model cover arbitrary discovered apps

### S5 - Packaging, docs and unchanged host surface

**C23** - `build:plugins` lists `plugins/open-with`; `.env.template` and `src/core/config.ts` default-plugin documentation name `@decaf-ts/harness-open-with`; `plugins/open-with/README.md` and `AGENTS.md` document the three routes, the machine discovery sources (Linux XDG, flatpak, snap and JetBrains Toolbox desktop entries; macOS bundles; Windows Start Menu and App Paths), the discovery kinds, `workspace.defaultEditor` and the local-only rule; `PARITY.md` §4 records the plugin; no plugin file imports `src/server` or `src/frontend` (AC 18)
Proof: run unit | ✓ C23 packaging and docs list the open-with plugin and its boundaries

**C24** - The existing host open-in-app unit suite passes unchanged: the host catalog still lists exactly `["vscode","cursor","file-manager"]` and its open/reveal behavior is untouched (AC 20)
Proof: run unit | ✓ exposes the file-manager catalog entry as the default app

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| Surface `GET /open-with/apps` statuses (3) | 200 C5 · 401 C10 · 404 C1, C7 | - |
| Surface `GET /open-with/apps/:id/icon` statuses (3) | 200 C5 · 401 C10 · 404 C5 | - |
| Surface `POST /open-with/launch` statuses (6) | 201 C8 · 400 C9 · 401 C10 · 403 C11 · 404 C1, C7, C9 · 502 C12 | - |
| Landing doors (5) | persisted settings key C13, C14, C15 · launch HTTP contract C5, C8, C9, C11 · plugin identity and default C1, C2, C23 · topbar action extension C17, C18 · discovered application identity C3, C4, C9 | - |
| Linux discovery sources (6) | XDG user dir C3 · XDG system dirs C3 · snap C3 · flatpak C3 · JetBrains Toolbox C3 · desktop-entry mimeapps file manager C3 | - |
| Editor examples (22) | VS Code C3 · VS Code Insiders C3 · VSCodium C3 · Cursor C3 · Windsurf C3 · Zed C3 · Sublime Text C3 · Trae C3 · Kiro C3 · Positron C3 · Neovim C3 · IntelliJ IDEA C3 · WebStorm C3 · PhpStorm C3 · PyCharm C3 · GoLand C3 · RubyMine C3 · CLion C3 · Rider C3 · Android Studio C3 · Fleet C3 · Antigravity IDE C3 | - |
| Terminal examples (9) | GNOME Terminal C3 · Konsole C3 · Ghostty C3 · kitty C3 · Alacritty C3 · WezTerm C3 · Xfce Terminal C3 · Windows Terminal C4 · iTerm2 C4 | - |
| Non-allowlist proof (2) | unknown Linux acme-editor.desktop C3 · unknown macOS Acme.app C4 | - |
| App kinds (3) | file-manager C3, C4, C5 · terminal C3, C4 · editor C3, C4, C15 | - |
| Platform discovery (3) | linux C3 · darwin C4 · win32 C4 | - |
| Launch body validation examples (5) | extra path C9 · extra command C9 · missing appId C9 · empty workspaceId C9 · undiscovered app C9 | - |
| Loopback peer examples (6) | 127.0.0.1 C11 · 127.0.0.2 C11 · ::1 C11 · ::ffff:127.0.0.1 C11 · 10.0.0.5 C11 · absent C11 | - |
| defaultEditor normalization examples (7) | omitted fallback C13 · null C13 · empty string C13 · valid id C13 · non-string C13 · bad format C13 · over-length C13 | - |
| Main action cases (4) | default editor discovered C19 · default null C19 · default editor not discovered C19 · no file manager disabled C19 | - |
| Menu items (4) | File Manager C18 · Terminals C18 · Editors C18 · Copy path C18 | - |
| Launch outcomes (4) | success C8 · failure 502 C12 · non-loopback 403 C11 · missing token 401 C10 | - |
| Locale catalogues (2) | en C16 · pt C16 | - |
| Regression guards (2) | boot defaults C2 · host open-in-app C24 | - |
| Plugin state transitions (2) | disabled 404 C1, C7 · re-enabled 200 C7 | - |

## Swept

- validation: C9, C13, C14
- failure modes: C12, C21
- idempotency: C7 (disable and re-enable restore the routes without duplicate registration)
- authorization: C10, C11 - bearer REST guard plus the loopback-only launch rule
- concurrency: n/a - discovery is read-only and uncached; launches spawn independent detached commands with no shared mutable state
- data lifecycle: C13, C14, C15 - defaultEditor persists, reopens unchanged, absent groups read null, a no-longer-discovered id falls back on the client
- dependency failure: C12, C21 - launcher failure and catalog endpoint failure
- state transitions: C1, C7 - plugin enabled/disabled route availability
- observability: n/a - no metric, audit or log-shape requirement in the ticket; launches log through the service logCtx convention

## Handoff

- **Settled mid-build:** owner correction 2026-12-21: editor and terminal lists come from machine discovery (Linux desktop entries by category incl. snap, flatpak and JetBrains Toolbox; macOS and Windows application listing), each app's own name and icon; named products are verification examples, never an allowlist; launch takes only a server-discovered app id
- **Dispatched:** none - specification-only run; the planner wrote `evidence/PROPOSALS.md` itself
- **Boundary:** none closed
- **Abandoned:** none
- **Walked:** none - no screen state has a binding capture; UI behavior is proven by Angular specs
