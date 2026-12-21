# Open with plugin

**Approved**: 2026-12-21 - user: "Use the spec-lean skill to write the implementation spec (plan.md and checks.md) under workdocs/ai/specs/features/open-with-plugin/. SPECIFICATION ONLY: write no implementation and dispatch nothing. Run the spec validators, record REPORT.md with the complexity score, and write the two dispatch prompts, as your role requires." (team mode: plan review waived; verification is the team reviewer's)

**Approved** (amend 1 - owner correction, verbatim): 2026-12-21 - user: "Owner correction, supersedes the list in the previous message: the editor and terminal lists come from the MACHINE, not from a fixed catalog. The server discovers what is installed (on Linux the desktop entries by category, including snap, flatpak and JetBrains Toolbox installs; the equivalent application listing on macOS and Windows), using each application's own name and icon. Any installed editor or terminal appears, even one nobody listed. The names given before are only examples to verify discovery against, never an allowlist. The launch request still takes only an application id the server itself discovered." (team mode: plan review waived; verification is the team reviewer's)

## Problem

A harness user working in a workspace can read its files in the browser and open a single
workspace-relative path through the files plugin (`POST /files/open` opens a path with the OS
handler), but there is no control on the workspace screen that opens the workspace folder itself in
an editor, a terminal, or the system file manager. The Workspace page topbar
(`src/ui/harness/workspaces/harness-workspace-topbar/harness-workspace-topbar.component.html:1-22`)
ends at the new-session button, and Settings > Workspace
(`src/frontend/src/app/models/WorkspacePreferencesSettings.ts:95-171`) has no default-editor
choice. The existing host open-in-app service
(`src/server/host/open-in-app/OpenInAppService.ts:79-212`) takes an arbitrary absolute path, is
always mounted outside the plugin allowlist, exposes only a fixed short list of two editors and
the file manager (no terminal), has no local-only rule, and is parity-tested
(`tests/unit/server/host/open-in-app.test.ts:96-103`), so it cannot be reshaped for this task. Today
the user has to copy the workspace path out of the inspector and switch applications by hand.

Owner request (2026-12-21, verbatim): "it is a plugin, turned on; the button sits at the top right
of the workspaces; the workspace settings gain "Default editor", a single choice listing the
editors installed on the machine." The source ticket is `TICKET-21-12-2026-14`. Owner correction
(2026-12-21, verbatim): "the editor and terminal lists come from the MACHINE, not from a fixed
catalog. The server discovers what is installed (on Linux the desktop entries by category,
including snap, flatpak and JetBrains Toolbox installs; the equivalent application listing on macOS
and Windows), using each application's own name and icon. Any installed editor or terminal
appears, even one nobody listed. The names given before are only examples to verify discovery
against, never an allowlist. The launch request still takes only an application id the server
itself discovered."

When this ships: the Workspace screen's top-right split button opens the workspace folder in the
workspace's default editor, or in the system file manager when no default editor is chosen or the
chosen one is not installed; its arrow opens a menu with the system file manager, every installed
terminal, every installed editor and Copy path, each with the application's own name and icon;
Settings > Workspace gains a single-choice Default editor field listing every editor discovered on
the machine; the server discovers the installed applications from the machine (Linux desktop
entries by category, including snap, flatpak, JetBrains Toolbox and desktop-entry folder-handler
installs; the application listing on macOS and Windows), launches only an application id it
discovered, refuses launch requests that are not from the local machine, accepts only a workspace
id and an application id, and names the application and the reason when a launch fails.

## Shape

This reuses the v2 plugin package layout and loader (`plugins/browser`, `plugins/files`),
reversible `ctx.registerController` / `PluginHttpRegistry` route gating and
`DEFAULT_ENABLED_PLUGINS` (`src/core/config.ts:281-283`), the workspace registry
(`harness-workspace-registry`), the persisted `harness-settings` workspace group and its shared
normalizer (`normalizeWorkspacePreferences`), the library `ngx-decaf-button`,
`ngx-decaf-dropdown`, `ngx-decaf-dropdown-item` and `ngx-decaf-icon` primitives, the client
registration pattern of `right-panel.registration.ts` / `browser-panel.registration.ts`, and the
`WorkspaceSidebarHostComponent` host-wrapper pattern. The rules that change an outcome (machine
application discovery and classification, icon resolution, request validation, the local-only
decision, workspace-to-path resolution, launch-spec building from a discovered entry and launch
error shaping) run in pure backend modules under `plugins/open-with/src/backend/` behind injectable
platform, filesystem, environment, icon-query and launcher seams, so Jest unit tests reach them
with fixture desktop entries, bundles and shortcuts without touching the host machine; the
client's main-target, menu and icon-fallback rules run in a pure helper under
`plugins/open-with/src/ui/open-with-model.ts`.

1. `WorkspacePageModel` (exists) imports `open-with.registration` (new), which registers
   `OpenWithButtonComponent` (new) in `workspace-topbar.registration` (new), and mounts
   `WorkspaceTopbarHostComponent` (new) into the page `top` slot.
2. `WorkspaceTopbarHostComponent` (new) renders `HarnessWorkspaceTopbarComponent` (exists) with the
   registered action projected after the new-session button, passing `workspaceId` and
   `workspacePath` from `WorkspaceService` (exists), `defaultEditor` from
   `HarnessPreferencesService` (exists), and the API base URL and token.
3. `OpenWithButtonComponent` (new) loads `GET /open-with/apps`; `OpenWithController` (new) forwards
   to `OpenWithService` (new), which calls `discoverApps` (new) over the platform discovery adapters
   and returns `{ id, name, kind, icon }` rows in menu order (file manager, terminals, editors)
   without exposing commands, args or paths.
4. `OpenWithButtonComponent` (new) loads each app's own icon from `GET /open-with/apps/:id/icon`;
   `OpenWithController` (new) forwards to `OpenWithService` (new), which resolves the icon of the
   discovered entry through `resolveAppIcon` (new) and answers the image bytes with their content
   type (or `404` when the app or its icon is absent).
5. `OpenWithButtonComponent` (new) posts `POST /open-with/launch` with `{ workspaceId, appId }`;
   `OpenWithController` (new) passes the peer socket address, and `OpenWithService` (new) refuses
   non-loopback peers through `decideOpenWithAccess` (new), validates the body, and resolves the
   workspace through `WorkspaceRegistry` (exists).
6. `OpenWithService` (new) re-runs discovery, matches `appId` against the discovered entries, builds
   the launch spec from that entry with `buildLaunchSpec` (new) (Linux desktop `Exec=` field codes
   and `Terminal=true` wrapping, macOS `open -a` on the discovered bundle, Windows discovered
   executable), and spawns `launchDetached` (new) with the workspace path; a spawn error or an
   unavailable entry becomes a 502 `OpenWithLaunchError` naming the application and reason.
7. `plugin-settings.registry.ts` (exists) loads `/open-with/apps` through `HarnessApiClient`
   (exists) for the `WorkspacePreferencesSettings` (exists) editor options and saves
   `defaultEditor` through `HarnessPreferencesService` (exists) to `PUT /settings`;
   `SettingsService` (exists) normalizes the group with `normalizeWorkspacePreferences` (exists,
   door 1).
8. out: JSON from `/open-with/apps` and `/open-with/launch`, icon bytes from
   `/open-with/apps/:id/icon`, the persisted `Settings.values.workspace.defaultEditor`, and the
   detached application process.

```mermaid
sequenceDiagram
    participant PM as WorkspacePageModel (exists)
    participant RG as open-with.registration (new)
    participant TB as WorkspaceTopbarHostComponent (new)
    participant HT as HarnessWorkspaceTopbarComponent (exists)
    participant WS as WorkspaceService (exists)
    participant BT as OpenWithButtonComponent (new)
    participant CT as OpenWithController (new)
    participant SV as OpenWithService (new)
    participant DS as discoverApps (new)
    participant WR as WorkspaceRegistry (exists)
    participant BS as buildLaunchSpec (new)
    participant LN as launchDetached (new)
    PM->>RG: 1. import entry in workspace-topbar.registration (new)
    RG->>BT: 1. register OpenWithButtonComponent
    PM->>TB: 1. mount top slot
    TB->>WS: 2. workspaceId and workspacePath
    TB->>HT: 2. project action after new-session button
    TB->>BT: 2. workspaceId, workspacePath, defaultEditor
    BT->>CT: 3. GET /open-with/apps
    CT->>SV: apps()
    SV->>DS: discoverApps over platform adapters
    DS-->>BT: discovered apps in menu order
    BT->>CT: 4. GET /open-with/apps/:id/icon
    CT->>SV: icon(id) via resolveAppIcon (new)
    SV-->>BT: icon bytes or 404
    BT->>CT: 5. POST /open-with/launch {workspaceId, appId}
    CT->>SV: launch(request, remoteAddress)
    SV->>SV: 5. decideOpenWithAccess (new) rejects non-loopback
    SV->>WR: get(workspaceId)
    WR-->>SV: workspace path
    SV->>DS: re-discover and match appId
    SV->>BS: buildLaunchSpec from the discovered entry
    SV->>LN: 6. spawn(command, args, cwd)
    LN-->>BT: {opened, appId, appName} or 502 OpenWithLaunchError
```

```mermaid
flowchart LR
  REG["plugin-settings.registry.ts (exists)"] -->|GET /open-with/apps| CT
  REG --> API["HarnessApiClient (exists)"]
  REG --> WPS["WorkspacePreferencesSettings (exists)"]
  WPS --> HP["HarnessPreferencesService (exists)"]
  HP -->|PUT /settings| ST["SettingsService (exists)"]
  ST --> NW["normalizeWorkspacePreferences (exists, door 1)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "Workspace settings" gains `defaultEditor`: a server-discovered application id or `null`. `normalizeWorkspacePreferences`, `SettingsService.update`, `HarnessPreferencesService` and the settings page workspace entry read and write it; the open-with button reads it to pick its main action. The existing fields (`sidebarCollapse`, `sidebarActions`, `workFolder`, `turnRailThreshold`) keep their current normalization and round-trip. Application entries are discovery results (not a fixed product list); the launch request carries only an id the server discovered. |
| stored data | Nothing to migrate: an existing `Settings.values.workspace` group without `defaultEditor` normalizes to `defaultEditor: null` on read; no backfill writes the row. A stored id that is no longer discovered is kept in the settings row and treated as unset by the client (main action falls back to the file manager). |
| readers | Settings > Workspace (`WorkspacePreferencesSettings` + `plugin-settings.registry.ts`) renders the new single-choice select from discovered editors; the Workspace topbar action reads the same value through `HarnessPreferencesService`; `tests/unit/shared/settings/workspace-preferences.test.ts` and `tests/unit/server/boot-config.test.ts` expectations are updated for the new field and default plugin. |
| boot defaults | `DEFAULT_ENABLED_PLUGINS` gains `@decaf-ts/harness-open-with`; every boot that does not pass an explicit `enabledPlugins` list activates the plugin; `resolveEnabledPlugins` and `resolveHarnessBootConfig` results gain the package name; `.env.template` and `src/core/config.ts` comments name it. |
| host surface | `POST /host/open` and `OpenInAppService` with its fixed catalog stay unchanged; the existing host open-in-app tests remain the guard that the parity-tested host catalog is untouched. |

```mermaid
erDiagram
    Settings ||--|| WorkspacePreferences : "values.workspace"
    WorkspacePreferences }o--o| OpenWithApp : "defaultEditor names a discovered app id"
    WorkspaceRecord ||--o{ OpenWithLaunchRequest : "resolved by workspaceId"
    OpenWithApp ||--o{ OpenWithLaunchRequest : "targets"
```

New: `WorkspacePreferences.defaultEditor` (nullable server-discovered application id) in the
existing `Settings` singleton row; no new persisted entity. One-way constraints: `defaultEditor` is
stored as a discovered application id matching `/^[a-z0-9][a-z0-9._-]{0,127}$/` or `null` (door 1),
and discovered application ids are stable and opaque to clients (door 5).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /open-with/apps` | none | `{ apps: [{ id, name, kind, icon }] }` in menu order: file manager, terminals, editors; `icon` is an `/open-with/apps/<id>/icon` URL or `null` | `200`, `401`, `404` | Harness REST clients (bearer token when configured, loopback bind otherwise); missing token gets `401`, a disabled or absent plugin gets `404` |
| `GET /open-with/apps/:id/icon` | path `id` (a discovered application id) | image bytes with the icon's content type (`image/png`, `image/svg+xml`, `image/x-icon`) | `200`, `401`, `404` | Harness REST clients as above; missing token gets `401`, an unknown app id or an app with no resolved icon gets `404` |
| `POST /open-with/launch` | `{ workspaceId: string, appId: string }` only, `appId` a discovered application id | `{ opened: true, appId, appName }` | `201`, `400`, `401`, `403`, `404`, `502` | Loopback callers that also pass the harness REST rule: non-loopback gets `403` even with a valid token; missing token gets `401`; unknown workspace or disabled plugin gets `404`; invalid body or an `appId` not in the current discovery gets `400`; launcher failure gets `502` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| Persisted workspace settings key `defaultEditor` | `WorkspacePreferences.defaultEditor: string \| null` in `src/shared/settings/workspace-preferences.ts`, default `null`; non-empty values match `/^[a-z0-9][a-z0-9._-]{0,127}$/` | A plugin-owned `OpenWithSettings` model — the owner put the choice in workspace settings; two settings sources for one selection would drift. |
| Plugin HTTP contract | `GET /open-with/apps` -> `200 { apps: [{ id, name, kind, icon }] }` ordered file manager, terminals, editors; `GET /open-with/apps/:id/icon` -> `200` image; `POST /open-with/launch` body exactly `{ workspaceId, appId }` -> `201 { opened: true, appId, appName }`; never commands, args or paths | Extending host `POST /host/open` (`{ path, app }`) — the request would carry a path, and the host surface is parity-tested and always mounted rather than a plugin. |
| Plugin identity and default enablement | Package `@decaf-ts/harness-open-with` (`plugins/open-with`), manifest `{ apiVersion: 2, id: "open-with", entry: "./dist/index.js" }`, listed in `DEFAULT_ENABLED_PLUGINS` | A built-in core service — the owner requires a plugin that is turned on; the allowlist default is the existing on-by-default mechanism. |
| Workspace topbar plugin action | `workspace-topbar.registration.ts` entry `{ id, order, component, registrant, hostInputs }` plus `WorkspaceTopbarHostComponent` mounting `HarnessWorkspaceTopbarComponent` with projected `<ng-content>` after the new-session button; `WorkspacePageModel` imports `open-with.registration` | Hard-coding the button inside `HarnessWorkspaceTopbarComponent` — harness UI would depend on one plugin and disable could not remove the action. |
| Discovered application identity | Each app id is server-derived from its machine entry (Linux desktop-file id, macOS bundle identifier, Windows shortcut/executable identity), unique in the discovery result, matching `/^[a-z0-9][a-z0-9._-]{0,127}$/`; the client stores and posts only ids returned by `GET /open-with/apps` and never builds one | Client-visible paths, commands, or hand-maintained ids — a path or command on the wire breaks the launch contract, and a hand-maintained id list re-creates a fixed catalog. |

## Criteria

### S1: Plugin activation and machine application discovery (P1)

The plugin activates by default and the server discovers the applications installed on the machine,
with their own names and icons, without exposing commands or paths.

**Acceptance Criteria**

1. WHEN the harness boots with no explicit `enabledPlugins` list and `@decaf-ts/harness-open-with` is discovered, THEN the loader SHALL report the `open-with` bundle enabled with no error and `GET /plugins` SHALL list `@decaf-ts/harness-open-with` as enabled; an explicit allowlist without it or `PLUGINS__DISABLED__0=@decaf-ts/harness-open-with` SHALL leave it disabled and every `/open-with` route SHALL answer `404`.
2. WHEN `discoverApps` runs on Linux with fixture desktop entries in `$XDG_DATA_HOME/applications`, `$XDG_DATA_DIRS/applications`, the flatpak exports directories, the snap desktop directory and the JetBrains Toolbox directories THEN it SHALL read each `[Desktop Entry]` (`Type=Application`, `Name`, `Icon`, `Categories`, `Exec`, `Terminal`, `TryExec`), skip entries with `Hidden=true` or `NoDisplay=true` or unresolved `TryExec`, let the user data directory win over system duplicates of the same desktop-file id, classify `Categories` containing `TerminalEmulator` as kind `terminal`, `Categories` containing `Development`, `IDE` or `TextEditor` as kind `editor`, and the default `inode/directory` handler (`mimeapps.list`) or a `FileManager` entry as kind `file-manager`, returning every matching installed entry with its own `Name` and resolved `Icon` — any installed editor or terminal appears, never only a named list.
   - fixture entries for VS Code, VS Code Insiders, VSCodium, Cursor, Windsurf, Zed, Sublime Text, Trae, Kiro, Positron, Neovim, IntelliJ IDEA, WebStorm, PhpStorm, PyCharm, GoLand, RubyMine, CLion, Rider, Android Studio, Fleet, Antigravity IDE, GNOME Terminal, Konsole, Ghostty, kitty, Alacritty, WezTerm, Xfce Terminal → all appear with their own names; an unknown `acme-editor.desktop` with `Categories=Development;IDE;` also appears; snap, flatpak and Toolbox installed entries appear; disabled or uninstalled entries are absent.
3. WHEN `discoverApps` runs on macOS or Windows with fixture platform entries THEN on macOS it SHALL enumerate `.app` bundles in `/Applications`, `/System/Applications` and `~/Applications`, use `Info.plist` `CFBundleDisplayName`/`CFBundleName` as the name, classify editors (VS Code, Cursor, Zed, Sublime Text, iTerm2 among the examples, plus an unknown bundle) and terminals from the bundle category and name/identifier, and return only installed bundles; on Windows it SHALL enumerate Start Menu shortcuts (`%APPDATA%` and `%PROGRAMDATA%` `Microsoft\Windows\Start Menu\Programs`) and `App Paths` entries, using the shortcut/target display name, classify editors and terminals (Windows Terminal among the examples, plus an unknown shortcut), and return only installed entries.
4. WHEN `GET /open-with/apps` runs THEN it SHALL answer `200` with `{ apps }` ordered `file-manager`, terminals, editors in the order found (stable by display name within each kind), each entry carrying only `{ id, name, kind, icon }` where `id` matches `/^[a-z0-9][a-z0-9._-]{0,127}$/` and `icon` is `/open-with/apps/<id>/icon` or `null`, and no command, args, cwd or path field; WHEN `GET /open-with/apps/:id/icon` runs for a discovered app with a resolvable icon THEN it SHALL answer `200` with the app's own icon bytes and `image/png`, `image/svg+xml` or `image/x-icon` content type, and `404` for an unknown id or an app with no resolvable icon.
5. WHEN an installed app is launched THEN `buildLaunchSpec` SHALL build argv from its discovered entry: on Linux the desktop entry `Exec=` line with `%f`, `%F`, `%u` and `%U` substituted by the workspace folder path, `%i`, `%c`, `%k`, `%d`, `%D`, `%n`, `%N`, `%v` and `%m` removed or expanded, and `Terminal=true` wrapped through the discovered terminal emulator (a launch failure naming the app when none is discovered); on macOS `open -a <bundle>` with the workspace folder; on Windows the discovered executable with the workspace folder; `launchDetached` SHALL call `spawn(command, args, { detached: true, stdio: "ignore", cwd, shell: false })`.

### S2: Launch contract and local-only refusal (P1)

The launch route accepts only a workspace id and a server-discovered application id, runs only for
local callers and reports failures with the application name and reason.

**Acceptance Criteria**

6. WHEN a loopback caller with a valid bearer token posts `POST /open-with/launch` with `{ workspaceId: "<registered id>", appId: "<discovered editor id>" }` THEN the server SHALL answer `201` with `{ opened: true, appId: "<that id>", appName: "<the discovered app's own name>" }` and invoke the injected launcher once with the discovered command and the workspace folder path.
7. IF the launch body is not a JSON object, lacks a non-empty string `workspaceId` or `appId`, or carries any key other than `workspaceId` and `appId` THEN the server SHALL answer `400` and invoke no launcher; IF `workspaceId` is not registered THEN the server SHALL answer `404`; IF `appId` does not match any app in the current discovery result THEN the server SHALL answer `400` naming the application and invoke no launcher.
   - `{"workspaceId":"ws","appId":"code.desktop","path":"/etc"}` → `400`; `{"workspaceId":"ws","command":"rm"}` → `400`; `{}` → `400`; `{"workspaceId":"ws","appId":""}` → `400`; an id from a previous discovery of an uninstalled app → `400`.
8. IF the request peer socket address is not loopback, or is absent, THEN `POST /open-with/launch` SHALL answer `403` before any workspace lookup or launcher call, even when a valid bearer token or an `X-Forwarded-For: 127.0.0.1` header is present; loopback addresses `127.0.0.1`, `127.0.0.2`, `::1`, `0:0:0:0:0:0:0:1` and `::ffff:127.0.0.1` SHALL pass the local check; WHEN `HARNESS__AUTH__TOKEN` is configured and a request to any `/open-with` route lacks the valid bearer token THEN the REST guard SHALL answer `401` before routing and launch nothing.
   - `10.0.0.5` → `403`; `192.168.1.4` → `403`; absent address → `403`; `127.0.0.1` → allowed.
9. IF the launcher rejects or emits `error` (for example `spawn <binary> ENOENT`), or the workspace folder is no longer available, THEN the server SHALL answer `502` with a message containing the application's name and the reason and SHALL include no `opened: true`.

### S3: Workspace Default editor setting (P1)

Settings > Workspace stores one default editor id from the editors discovered on the machine.

**Acceptance Criteria**

10. WHEN `PUT /settings` sends `{ values: { workspace: { defaultEditor: "code.desktop", sidebarCollapse: "icons", sidebarActions: "icons", workFolder: "workdocs/ai" } } }` THEN the server SHALL answer `200` and `GET /settings` SHALL return `values.workspace.defaultEditor: "code.desktop"`; `null`, `""` and an omitted value SHALL normalize to `null`.
11. IF `defaultEditor` is not a string or `null`, or is a non-empty value not matching `/^[a-z0-9][a-z0-9._-]{0,127}$/`, THEN the server SHALL reject the workspace group with `400` `ValidationError` naming `defaultEditor` and store nothing.
   - `"../code"` → `400`; `"Visual Studio Code"` → `400`; `"-vscode"` → `400`; `"a/b"` → `400`; `"code.desktop"` → `200`; `"com.microsoft.vscode"` → `200`; `"vscode"` → `200`; `null` → `200`; `""` → `200` stored as `null`.
12. WHEN Settings > Workspace loads with discovered editors `Visual Studio Code` (`code.desktop`), `Cursor` (`cursor.desktop`) and `Acme Editor` (`acme-editor.desktop`) THEN the Default editor field SHALL offer a single choice listing every discovered editor with its own name plus the empty choice that clears the selection to `null`, SHALL NOT list the file manager, terminals or an editor absent from the discovery result, and saving `Cursor` SHALL persist `defaultEditor: "cursor.desktop"` through `PUT /settings`.

### S4: Topbar split button and menu (P1)

The workspace screen's top-right split button lists every discovered application and launches the
default or chosen one, reporting failures.

**Acceptance Criteria**

13. WHEN the Workspace page renders for a workspace and `GET /open-with/apps` returns discovered apps THEN the topbar SHALL render the open-with action as the rightmost control of its action row, after the new-session button, with a main button and an arrow button that opens a menu listing, in order, every discovered file manager, every discovered terminal, every discovered editor (own name and own icon) and `Copy path`, every item showing an icon and a label; each app icon SHALL be loaded from its `icon` URL with the bearer token when configured (or through the client's authenticated API), and an app whose `icon` is `null` or whose icon request fails SHALL use a kind fallback icon.
14. WHEN the user clicks the main part of the split button THEN the page SHALL post `POST /open-with/launch` with the active `workspaceId` and `appId` equal to the workspace `defaultEditor` when that id is in the discovered apps, and equal to the discovered file manager's `id` when `defaultEditor` is `null` or not in the discovered apps; the main button SHALL be disabled when no discovered default editor and no discovered file manager are present.
15. WHEN the user chooses an application item in the menu THEN the page SHALL post `POST /open-with/launch` with the active `workspaceId` and that item's discovered `id` and close the menu; WHEN the user chooses `Copy path` THEN the page SHALL write the active workspace path to the clipboard, close the menu and show a translated confirmation.
16. IF `POST /open-with/launch` fails THEN the UI SHALL show a `role="alert"` message containing the application name and the server reason (for example `Failed to launch Acme Editor: spawn acme-editor ENOENT`); IF `GET /open-with/apps` fails or answers `404` THEN the split button SHALL render no control.
17. WHEN the arrow button and menu are rendered THEN the arrow SHALL expose `aria-haspopup="menu"` and `aria-expanded` true only while open, and the main button and arrow SHALL each carry a translated accessible name.

### S5: Packaging, docs and unchanged host surface (P2)

The plugin is part of the workspace build and default allowlist, every string is translated, and
the existing host open-in-app surface stays unchanged.

**Acceptance Criteria**

18. WHEN the repository is checked THEN `npm run build:plugins` SHALL include `plugins/open-with`, `.env.template` and `src/core/config.ts` default-plugin documentation SHALL name `@decaf-ts/harness-open-with`, `plugins/open-with/README.md` and `plugins/open-with/AGENTS.md` SHALL document the three routes, the machine discovery sources (Linux desktop entries from XDG, flatpak, snap and JetBrains Toolbox directories; macOS application bundles; Windows Start Menu and App Paths), the discovery kinds, the `workspace.defaultEditor` key and the local-only rule, and `PARITY.md` §4 SHALL record the plugin as harness-native.
19. WHEN the new UI strings are checked THEN every new `harness.openWith.*` and `settings.workspace.defaultEditor.*` key SHALL exist with a non-empty value in both `src/frontend/src/assets/i18n/en.json` and `pt.json`.
20. WHEN the existing host open-in-app tests run THEN the host catalog SHALL still expose exactly `["vscode","cursor","file-manager"]` and its open/reveal behavior SHALL pass unchanged.

## Out of scope

| Excluded | Why |
| --- | --- |
| Per-workspace default editor (a setting on each workspace record) | The owner asked workspace settings (the global `workspace` group) to gain one Default editor selection. |
| Custom applications, user-entered commands or executable paths | The launch request carries only an application id the server itself discovered; never a path or a command. |
| A fixed allowlist or curated catalog of products | Owner correction: any installed editor or terminal appears; the named product examples are verification fixtures only, never an allowlist. |
| Editing the discovered application list or overriding an icon from the UI | Discovery reflects the machine; icon resolution falls back to a kind icon when an app has none. |
| Opening individual files from the workspace file tree in an editor | Existing `POST /files/open` and its reveal behavior cover single files and stay unchanged. |
| Changes to `POST /host/open`, `OpenInAppService` or the host catalog | The host open-in-app surface is parity-tested and outside this plugin; the plugin owns its own discovery and routes. |
| Waiting for the launched application to exit, focusing windows or capturing its output | Launch is fire-and-forget detached (`stdio: "ignore"`, unref). |
| Remote or non-loopback launching | Launch requests are refused from any peer that is not the local machine. |
| Platforms other than Linux, macOS and Windows | Discovery adapters cover the three desktop platforms the harness targets. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Discovery source, not catalog | Applications are discovered per request from the machine: Linux desktop entries (`[Desktop Entry]` files under `$XDG_DATA_HOME/applications`, `$XDG_DATA_DIRS/applications`, `~/.local/share/flatpak/exports/share/applications`, `/var/lib/flatpak/exports/share/applications`, `/var/lib/snapd/desktop/applications`, `~/.local/share/JetBrains/Toolbox` and `~/.local/share/applications/jetbrains-*.desktop`); macOS `.app` bundles in `/Applications`, `/System/Applications`, `~/Applications`; Windows Start Menu `.lnk` shortcuts and `App Paths`. The owner's named products (VS Code, VS Code Insiders, VSCodium, Cursor, Windsurf, Zed, Sublime Text, Trae, Kiro, Positron, Neovim, IntelliJ IDEA, WebStorm, PhpStorm, PyCharm, GoLand, RubyMine, CLion, Rider, Android Studio, Fleet, Antigravity IDE; GNOME Terminal, Konsole, Ghostty, kitty, Alacritty, WezTerm, Xfce Terminal, Windows Terminal, iTerm2) are test fixtures that must be found, never an allowlist. | Owner correction: lists come from the machine, any installed editor or terminal appears, using each application's own name and icon. | y - owner correction 2026-12-21 |
| Classification rules | Linux desktop entry `Categories` decides kind: `TerminalEmulator` -> `terminal`; `Development`, `IDE` or `TextEditor` -> `editor`; default `inode/directory` mime handler or `FileManager` category -> `file-manager`; `Hidden=true`, `NoDisplay=true` and unresolved `TryExec` entries are skipped. macOS uses `LSApplicationCategoryType` plus name/identifier classification; Windows uses shortcut/target display name and executable keywords. | Category-driven discovery is how the desktop publishes app roles, so an app nobody named is still classified by what it declares. | n |
| Display name and icon | Name is the entry's own name (`Name=` on Linux, `CFBundleDisplayName`/`CFBundleName` on macOS, shortcut/target display name on Windows). Icon is the entry's own icon (`Icon=` resolved through the icon theme search paths and pixmap directories on Linux; the `.icns` bundle icon converted to PNG on macOS when `sips` is available; the executable/shortcut icon on Windows), served by `GET /open-with/apps/:id/icon`; `icon` is `null` when unresolvable and the UI shows a kind fallback icon. | Owner: use each application's own name and icon; the fallback keeps a row readable when a host has no icon file. | n |
| Discovered application id | Id derived from the machine entry identity and sanitized to `/^[a-z0-9][a-z0-9._-]{0,127}$/` (Linux desktop-file id such as `code.desktop` or `com.visualstudio.code.desktop`; macOS bundle identifier such as `com.microsoft.vscode`; Windows shortcut/executable slug), unique in the discovery result. The launch request carries only an id the server discovered; an id absent from the current discovery answers `400`. | Keeps the wire id-only and removes any hand-maintained product list; the id doubles as the persisted `defaultEditor`. | n |
| Menu and settings order | Menu: discovered file manager, discovered terminals, discovered editors, then `Copy path`, each kind sorted by display name; Default editor options use the discovered editors in the same order. | Deterministic order that satisfies the ticket's menu list and is easy to assert. | n |
| Detection timing | Each `GET /open-with/apps`, `GET /open-with/apps/:id/icon` and each launch resolves the machine fresh, with no cache. | Reflects applications installed or removed without a server restart. | n |
| Topbar position | Rightmost control of the Workspace topbar action row, after the existing new-session `+` button. | Owner: the button sits at the top right of the workspaces; the existing `+` stays untouched. | n |
| Launch spec from entry | Linux desktop `Exec=` with field codes substituted and `Terminal=true` wrapped in the discovered terminal emulator; macOS `open -a <bundle> <path>`; Windows discovered executable with the workspace path argument; spawned without a shell. | Uses the same launch data the desktop uses; no shell keeps the workspace path out of command parsing. | n |
| Default editor scope and unset value | Global `Settings.values.workspace.defaultEditor`, `null` when unset; empty select choice clears it; a stored id no longer discovered is kept and treated as unset (fallback to the discovered file manager). | Owner placed it in workspace settings; one default applies to every workspace and survives an app being temporarily missing. | n |
| Launch wire shape | Body `{ workspaceId, appId }`; responses `{ apps: [{ id, name, kind, icon }] }`, icon bytes from the icon route, and `{ opened: true, appId, appName }`; POST answers `201` like `POST /files/open`. | Matches the repo's plugin POST convention and keeps paths and commands off the request. | n |
| Refusal and failure statuses | Non-loopback peer: `403`; missing bearer token: `401` (existing REST guard, runs first); spawn failure or unavailable folder: `502` naming the app and reason; unknown workspace: `404`; undiscovered app: `400`. | Consistent with existing harness error mapping (`HostError` open failure is `502`; forbidden `403`). | n |
| Plugin unavailable state | When `GET /open-with/apps` fails or answers `404`, the split button renders nothing; the workspace Default editor field renders with no editor options. | Disabling the plugin removes its routes (`404`); the client hides the dead action. | n |
| Copy path fallback | `navigator.clipboard.writeText(workspacePath)`; the item is disabled while `workspacePath` is empty; a rejection shows a translated error alert. | Browser Clipboard API already used by the chat copy actions. | n |
| Client plugin wiring | Static frontend registration (`open-with.registration.ts` imported by `WorkspacePageModel`), like the browser panel registration; not runtime module loading. | The current client plugin plane imports plugin UI statically; plugin disable is reflected by the `404` catalog hiding the action. | n |
| Settings select empty choice | The Default editor field is a non-required select; the library `ngx-decaf-crud-field` prepends the empty option when `!required()`. | Uses the library's existing select behavior; no custom control. | n |

**Open questions:** none - all ambiguities are resolved or logged above with a chosen default; no product decision blocks the build.

## Differences from the source

None - no visual reference or capture came with the request; the ticket text and owner points are
the only source.

## Sources

- `workdocs/ai/artifacts/TICKET-21-12-2026-14` (open ticket in the main checkout; owner request
  2026-12-21) — source requirement — split button at the top right of the workspace screen, menu
  contents, Default editor setting, server detection and launching on Linux/macOS/Windows, launch
  failure naming the application and reason, launch request carrying workspace id and application
  id only, refusal from non-local callers.
- Owner points (2026-12-21, verbatim): "it is a plugin, turned on; the button sits at the top
  right of the workspaces; the workspace settings gain "Default editor", a single choice listing
  the editors installed on the machine."
- Owner correction (2026-12-21, verbatim): "Owner correction, supersedes the list in the previous
  message: the editor and terminal lists come from the MACHINE, not from a fixed catalog. The
  server discovers what is installed (on Linux the desktop entries by category, including snap,
  flatpak and JetBrains Toolbox installs; the equivalent application listing on macOS and
  Windows), using each application's own name and icon. Any installed editor or terminal appears,
  even one nobody listed. The names given before are only examples to verify discovery against,
  never an allowlist. The launch request still takes only an application id the server itself
  discovered."
- Existing architecture read in this run: `src/server/host/open-in-app/**`,
  `plugins/files/src/backend/open.ts`, `src/core/workspace/WorkspaceRegistry.ts`,
  `src/server/controllers/workspace.controller.ts`, `src/plugins/PluginHttpRegistry.ts`,
  `src/core/config.ts`, `src/shared/settings/workspace-preferences.ts`,
  `src/frontend/src/app/models/WorkspacePreferencesSettings.ts`,
  `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`,
  `src/frontend/src/app/plugins/right-panel.registration.ts`,
  `src/frontend/src/app/plugins/browser-panel.registration.ts`,
  `src/frontend/src/app/components/workspace-sidebar-host/workspace-sidebar-host.component.ts`,
  `src/frontend/src/app/pages/workspace/WorkspacePageModel.ts`,
  `src/ui/harness/workspaces/harness-workspace-topbar/**`,
  `src/ui/harness/workspaces/harness-workspace-approval-selector/**`.
- `workdocs/ai/specs/features/open-with-plugin/evidence/PROPOSALS.md` — planner shape proposals
  and decision inputs.
- `workdocs/ai/specs/features/open-with-plugin/evidence/BASELINE.md` — baseline gates recorded by
  the planner.
