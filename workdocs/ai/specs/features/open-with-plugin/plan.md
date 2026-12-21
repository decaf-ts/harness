# Open with plugin

**Approved**: 2026-12-21 - user: "Use the spec-lean skill to write the implementation spec (plan.md and checks.md) under workdocs/ai/specs/features/open-with-plugin/. SPECIFICATION ONLY: write no implementation and dispatch nothing. Run the spec validators, record REPORT.md with the complexity score, and write the two dispatch prompts, as your role requires." (team mode: plan review waived; verification is the team reviewer's)

## Problem

A harness user working in a workspace can read its files in the browser and open a single
workspace-relative path through the files plugin (`POST /files/open` opens a path with the OS
handler), but there is no control on the workspace screen that opens the workspace folder itself in
an editor, a terminal, or the system file manager. The Workspace page topbar
(`src/ui/harness/workspaces/harness-workspace-topbar/harness-workspace-topbar.component.html:1-22`)
ends at the new-session button, and Settings > Workspace
(`src/frontend/src/app/models/WorkspacePreferencesSettings.ts:96-154`) has no default-editor
choice. The existing host open-in-app service
(`src/server/host/open-in-app/OpenInAppService.ts:78-200`) takes an arbitrary absolute path, is
always mounted outside the plugin allowlist, exposes only two editors and the file manager (no
terminal), has no local-only rule, and is parity-tested
(`tests/unit/server/host/open-in-app.test.ts:93-99`), so it cannot be reshaped for this task. Today
the user has to copy the workspace path out of the inspector and switch applications by hand.

Owner request (2026-12-21, verbatim): "it is a plugin, turned on; the button sits at the top right
of the workspaces; the workspace settings gain "Default editor", a single choice listing the
editors installed on the machine." The source ticket is `TICKET-21-12-2026-14`.

When this ships: the Workspace screen's top-right split button opens the workspace folder in the
workspace's default editor, or in the system file manager when no default editor is chosen or the
chosen one is not installed; its arrow opens a menu with the file manager, a terminal, every
installed editor and Copy path, each with its application name and icon; Settings > Workspace
gains a single-choice Default editor field listing the editors detected on the machine; the
server detects and launches applications on Linux, macOS and Windows, refuses launch requests that
are not from the local machine, accepts only a workspace id and an application id, and names the
application and the reason when a launch fails.

## Shape

This reuses the v2 plugin package layout and loader (`plugins/browser`, `plugins/files`),
reversible `ctx.registerController` / `PluginHttpRegistry` route gating and
`DEFAULT_ENABLED_PLUGINS` (`src/core/config.ts:249-251`), the workspace registry
(`harness-workspace-registry`), the persisted `harness-settings` workspace group and its shared
normalizer (`normalizeWorkspacePreferences`), the library `ngx-decaf-button`,
`ngx-decaf-dropdown`, `ngx-decaf-dropdown-item` and `ngx-decaf-icon` primitives, the client
registration pattern of `right-panel.registration.ts` / `browser-panel.registration.ts`, and the
`WorkspaceSidebarHostComponent` host-wrapper pattern. The rules that change an outcome (application
detection, request validation, the local-only decision, workspace-to-path resolution, argv
substitution and launch error shaping) run in pure backend modules under
`plugins/open-with/src/backend/` behind injectable filesystem, platform and launcher seams, so
Jest unit tests reach them without spawning an application; the client's main-target and menu rules
run in a pure helper under `plugins/open-with/src/ui/open-with-model.ts`.

1. `WorkspacePageModel` (exists) imports `open-with.registration` (new), which registers
   `OpenWithButtonComponent` (new) in `workspace-topbar.registration` (new), and mounts
   `WorkspaceTopbarHostComponent` (new) into the page `top` slot.
2. `WorkspaceTopbarHostComponent` (new) renders `HarnessWorkspaceTopbarComponent` (exists) with the
   registered action projected after the new-session button, passing `workspaceId` and
   `workspacePath` from `WorkspaceService` (exists), `defaultEditor` from
   `HarnessPreferencesService` (exists), and the API base URL and token.
3. `OpenWithButtonComponent` (new) loads `GET /open-with/apps`; `OpenWithController` (new) forwards
   to `OpenWithService` (new), which calls `resolveOpenWithApps` (new) over `OPEN_WITH_CATALOG`
   (new) and returns only `{ id, name, kind, icon }` rows in menu order.
4. `OpenWithButtonComponent` (new) posts `POST /open-with/launch` with `{ workspaceId, appId }`;
   `OpenWithController` (new) passes the peer socket address, and `OpenWithService` (new) refuses
   non-loopback peers through `decideOpenWithAccess` (new), validates the body, and resolves the
   workspace through `WorkspaceRegistry` (exists).
5. `OpenWithService` (new) resolves the requested id in the current catalog, builds argv with
   `buildLaunchArgs` (new), and spawns `launchDetached` (new) with the workspace path as argument
   or `cwd`; a spawn error becomes a 502 `OpenWithLaunchError` naming the application and reason.
6. `plugin-settings.registry.ts` (exists) loads `/open-with/apps` through `HarnessApiClient`
   (exists) for the `WorkspacePreferencesSettings` (exists) editor options and saves
   `defaultEditor` through `HarnessPreferencesService` (exists) to `PUT /settings`;
   `SettingsService` (exists) normalizes the group with `normalizeWorkspacePreferences` (exists,
   door 1).
7. out: JSON from `/open-with/apps` and `/open-with/launch`, the persisted
   `Settings.values.workspace.defaultEditor`, and the detached application process.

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
    participant RS as resolveOpenWithApps (new)
    participant WR as WorkspaceRegistry (exists)
    participant LN as launchDetached (new)
    PM->>RG: 1. import entry in workspace-topbar.registration (new)
    RG->>BT: 1. register OpenWithButtonComponent
    PM->>TB: 1. mount top slot
    TB->>WS: 2. workspaceId and workspacePath
    TB->>HT: 2. project action after new-session button
    TB->>BT: 2. workspaceId, workspacePath, defaultEditor
    BT->>CT: 3. GET /open-with/apps
    CT->>SV: apps()
    SV->>RS: resolveOpenWithApps over OPEN_WITH_CATALOG (new)
    RS-->>BT: ordered installed apps
    BT->>CT: 4. POST /open-with/launch {workspaceId, appId}
    CT->>SV: launch(request, remoteAddress)
    SV->>SV: 4. decideOpenWithAccess (new) rejects non-loopback
    SV->>WR: get(workspaceId)
    WR-->>SV: workspace path
    SV->>LN: 5. buildLaunchArgs (new) then spawn(command, args, cwd)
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
| domain | "Workspace settings" gains `defaultEditor`: an installed application id or `null`. `normalizeWorkspacePreferences`, `SettingsService.update`, `HarnessPreferencesService` and the settings page workspace entry read and write it; the open-with button reads it to pick its main action. |
| stored data | Nothing to migrate: an existing `Settings.values.workspace` group without `defaultEditor` normalizes to `defaultEditor: null` on read; no backfill writes the row. |
| readers | Settings > Workspace (`WorkspacePreferencesSettings` + `plugin-settings.registry.ts`) renders the new single-choice select; the Workspace topbar action reads the same value through `HarnessPreferencesService`; `tests/unit/shared/settings/workspace-preferences.test.ts` and `tests/unit/server/boot-config.test.ts` expectations are updated for the new field and default plugin. |
| boot defaults | `DEFAULT_ENABLED_PLUGINS` gains `@decaf-ts/harness-open-with`; every boot that does not pass an explicit `enabledPlugins` list activates the plugin; `resolveEnabledPlugins` and `resolveHarnessBootConfig` results gain the package name; `.env.template` and `src/core/config.ts` comments name it. |
| host surface | `POST /host/open` and `OpenInAppService` stay unchanged; the existing host open-in-app tests remain the guard that the parity-tested host catalog is untouched. |

```mermaid
erDiagram
    Settings ||--|| WorkspacePreferences : "values.workspace"
    WorkspacePreferences }o--o| OpenWithApp : "defaultEditor names an installed app id"
    WorkspaceRecord ||--o{ OpenWithLaunchRequest : "resolved by workspaceId"
    OpenWithApp ||--o{ OpenWithLaunchRequest : "targets"
```

New: `WorkspacePreferences.defaultEditor` (nullable application id) in the existing `Settings`
singleton row; no new persisted entity. One-way constraints: `defaultEditor` is stored as an
application id matching `/^[a-z0-9][a-z0-9-]{0,63}$/` or `null` (door 1).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /open-with/apps` | none | `{ apps: [{ id, name, kind, icon }] }` in menu order | `200`, `401`, `404` | Harness REST clients (bearer token when configured, loopback bind otherwise); missing token gets `401`, a disabled or absent plugin gets `404` |
| `POST /open-with/launch` | `{ workspaceId: string, appId: string }` only | `{ opened: true, appId, appName }` | `201`, `400`, `401`, `403`, `404`, `502` | Loopback callers that also pass the harness REST rule: non-loopback gets `403` even with a valid token; missing token gets `401`; unknown workspace or disabled plugin gets `404`; invalid body or unknown/uninstalled app gets `400`; launcher failure gets `502` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| Persisted workspace settings key `defaultEditor` | `WorkspacePreferences.defaultEditor: string \| null` in `src/shared/settings/workspace-preferences.ts`, default `null`; non-empty values match `/^[a-z0-9][a-z0-9-]{0,63}$/` | A plugin-owned `OpenWithSettings` model — the owner put the choice in workspace settings; two settings sources for one selection would drift. |
| Plugin HTTP contract | `GET /open-with/apps` -> `200 { apps: [{ id, name, kind, icon }] }` ordered file-manager, terminal, editors, never commands or paths; `POST /open-with/launch` body exactly `{ workspaceId, appId }` -> `201 { opened: true, appId, appName }` | Extending host `POST /host/open` (`{ path, app }`) — the request would carry a path, and the host surface is parity-tested and always mounted rather than a plugin. |
| Plugin identity and default enablement | Package `@decaf-ts/harness-open-with` (`plugins/open-with`), manifest `{ apiVersion: 2, id: "open-with", entry: "./dist/index.js" }`, listed in `DEFAULT_ENABLED_PLUGINS` | A built-in core service — the owner requires a plugin that is turned on; the allowlist default is the existing on-by-default mechanism. |
| Workspace topbar plugin action | `workspace-topbar.registration.ts` entry `{ id, order, component, registrant, hostInputs }` plus `WorkspaceTopbarHostComponent` mounting `HarnessWorkspaceTopbarComponent` with projected `<ng-content>` after the new-session button; `WorkspacePageModel` imports `open-with.registration` | Hard-coding the button inside `HarnessWorkspaceTopbarComponent` — harness UI would depend on one plugin and disable could not remove the action. |

## Criteria

### S1: Plugin activation and application detection (P1)

The plugin activates by default and the server reports the applications installed on the machine
without exposing commands or paths.

**Acceptance Criteria**

1. WHEN the harness boots with no explicit `enabledPlugins` list and `@decaf-ts/harness-open-with` is discovered, THEN the loader SHALL report the `open-with` bundle enabled with no error and `GET /plugins` SHALL list `@decaf-ts/harness-open-with` as enabled; an explicit allowlist without it or `PLUGINS__DISABLED__0=@decaf-ts/harness-open-with` SHALL leave it disabled and both `/open-with` routes SHALL answer `404`.
2. WHEN `GET /open-with/apps` runs on Linux with injected executable probes for `xdg-open`, `x-terminal-emulator` and `code`, THEN it SHALL answer `200` with `apps` ordered file-manager, terminal, editors, each entry carrying only `{ id, name, kind, icon }`, and no command, args, cwd or path field.
   - `xdg-open`, `x-terminal-emulator`, `code` → `[file-manager, terminal, vscode]`; only `code` → `[vscode]`; nothing → `[]`.
3. WHEN the catalog resolves on macOS or Windows with injected probes THEN it SHALL detect editors by application bundle directory on macOS (`/Applications/Visual Studio Code.app`, `/Applications/Cursor.app`, `/Applications/Zed.app`, `/Applications/Sublime Text.app`) and by executable on `PATH` on Windows via `PATHEXT`, omitting every app whose locator is absent.
4. WHEN an installed app is launched THEN `buildLaunchArgs` SHALL substitute `{path}` with the resolved workspace folder path in the catalog argv template and `launchDetached` SHALL call `spawn(command, args, { detached: true, stdio: "ignore", cwd, shell: false })`; terminal entries SHALL receive the workspace folder as `cwd` or `{path}` argument and file-manager entries as `{path}`.

### S2: Launch contract and local-only refusal (P1)

The launch route accepts only a workspace id and an application id, runs only for local callers
and reports failures with the application name and reason.

**Acceptance Criteria**

5. WHEN a loopback caller with a valid bearer token posts `POST /open-with/launch` with `{ workspaceId: "<registered id>", appId: "vscode" }` THEN the server SHALL answer `201` with `{ opened: true, appId: "vscode", appName: "Visual Studio Code" }` and invoke the injected launcher once with the resolved command and the workspace folder path.
6. IF the launch body is not a JSON object, lacks a non-empty string `workspaceId` or `appId`, or carries any key other than `workspaceId` and `appId` THEN the server SHALL answer `400` and invoke no launcher.
   - `{"workspaceId":"ws","appId":"vscode","path":"/etc"}` → `400`; `{"workspaceId":"ws","command":"rm"}` → `400`; `{}` → `400`; `{"workspaceId":"ws","appId":""}` → `400`.
7. IF `workspaceId` is not registered THEN the server SHALL answer `404`; IF `appId` is unknown or not installed on the machine THEN the server SHALL answer `400` naming the application and invoke no launcher.
8. IF the request peer socket address is not loopback, or is absent, THEN `POST /open-with/launch` SHALL answer `403` before any workspace lookup or launcher call, even when a valid bearer token or an `X-Forwarded-For: 127.0.0.1` header is present; loopback addresses `127.0.0.1`, `127.0.0.2`, `::1`, `0:0:0:0:0:0:0:1` and `::ffff:127.0.0.1` SHALL pass the local check; WHEN `HARNESS__AUTH__TOKEN` is configured and a request to `GET /open-with/apps` or `POST /open-with/launch` lacks the valid bearer token THEN the REST guard SHALL answer `401` before routing and launch nothing.
   - `10.0.0.5` → `403`; `192.168.1.4` → `403`; absent address → `403`; `127.0.0.1` → allowed.
9. IF the launcher rejects or emits `error` with `spawn code ENOENT`, or the workspace folder is no longer available, THEN the server SHALL answer `502` with a message containing the application name and the reason and SHALL include no `opened: true`.

### S3: Workspace Default editor setting (P1)

Settings > Workspace stores one default editor id from the editors installed on the machine.

**Acceptance Criteria**

10. WHEN `PUT /settings` sends `{ values: { workspace: { defaultEditor: "vscode", sidebarCollapse: "icons", sidebarActions: "icons", workFolder: "workdocs/ai" } } }` THEN the server SHALL answer `200` and `GET /settings` SHALL return `values.workspace.defaultEditor: "vscode"`; `null`, `""` and an omitted value SHALL normalize to `null`.
11. IF `defaultEditor` is not a string or `null`, or is a non-empty value not matching `/^[a-z0-9][a-z0-9-]{0,63}$/`, THEN the server SHALL reject the workspace group with `400` `ValidationError` naming `defaultEditor` and store nothing.
   - `"../code"` → `400`; `"Visual Studio Code"` → `400`; `"-vscode"` → `400`; `"vscode"` → `200`; `null` → `200`; `""` → `200` stored as `null`.
12. WHEN Settings > Workspace loads with installed editors `Visual Studio Code` (`vscode`) and `Cursor` (`cursor`) THEN the Default editor field SHALL offer a single choice listing only those installed editors plus the empty choice that clears the selection to `null`, SHALL NOT list the file manager, terminal or an uninstalled editor, and saving `Cursor` SHALL persist `defaultEditor: "cursor"` through `PUT /settings`.

### S4: Topbar split button and menu (P1)

The workspace screen's top-right split button launches the default or chosen application and
reports failures.

**Acceptance Criteria**

13. WHEN the Workspace page renders for a workspace and `GET /open-with/apps` returns installed apps THEN the topbar SHALL render the open-with action as the rightmost control of its action row, after the new-session button, with a main button and an arrow button that opens a menu listing, in order, each installed file manager, terminal, editor (application name and catalog icon) and `Copy path`, every item showing an icon and a label.
14. WHEN the user clicks the main part of the split button THEN the page SHALL post `POST /open-with/launch` with the active `workspaceId` and `appId` equal to the workspace `defaultEditor` when that editor is installed, and equal to `file-manager` when `defaultEditor` is `null` or names an uninstalled editor; the main button SHALL be disabled when no installed default editor and no file manager are present.
15. WHEN the user chooses an application item in the menu THEN the page SHALL post `POST /open-with/launch` with the active `workspaceId` and that item's `appId` and close the menu; WHEN the user chooses `Copy path` THEN the page SHALL write the active workspace path to the clipboard, close the menu and show a translated confirmation.
16. IF `POST /open-with/launch` fails THEN the UI SHALL show a `role="alert"` message containing the application name and the server reason (for example `Failed to launch Visual Studio Code: spawn code ENOENT`); IF `GET /open-with/apps` fails or answers `404` THEN the split button SHALL render no control.
17. WHEN the arrow button and menu are rendered THEN the arrow SHALL expose `aria-haspopup="menu"` and `aria-expanded` true only while open, and the main button and arrow SHALL each carry a translated accessible name.

### S5: Packaging, settings wiring, locales and docs (P2)

The plugin is part of the workspace build and default allowlist, every string is translated, and
the existing host open-in-app surface stays unchanged.

**Acceptance Criteria**

18. WHEN the repository is checked THEN `npm run build:plugins` SHALL include `plugins/open-with`, `.env.template` and `src/core/config.ts` default-plugin documentation SHALL name `@decaf-ts/harness-open-with`, `plugins/open-with/README.md` and `plugins/open-with/AGENTS.md` SHALL document the two routes, the app catalog kinds, the `workspace.defaultEditor` key and the local-only rule, and `PARITY.md` §4 SHALL record the plugin as harness-native.
19. WHEN the new UI strings are checked THEN every new `harness.openWith.*` and `settings.workspace.defaultEditor.*` key SHALL exist with a non-empty value in both `src/frontend/src/assets/i18n/en.json` and `pt.json`.
20. WHEN the existing host open-in-app tests run THEN the host catalog SHALL still expose exactly `["vscode","cursor","file-manager"]` and its open/reveal behavior SHALL pass unchanged.

## Out of scope

| Excluded | Why |
| --- | --- |
| Per-workspace default editor (a setting on each workspace record) | The owner asked workspace settings (the global `workspace` group) to gain one Default editor selection. |
| Custom applications, user-entered commands or executable paths | The launch request carries an application id from the server catalog only; never a path or a command. |
| Editing the detected application catalog from the UI | The catalog is fixed in code; a new editor is a catalog row. |
| Opening individual files from the workspace file tree in an editor | Existing `POST /files/open` and its reveal behavior cover single files and stay unchanged. |
| Changes to `POST /host/open`, `OpenInAppService` or the host catalog | The host open-in-app surface is parity-tested and outside this plugin; the plugin owns its own catalog and routes. |
| Waiting for the launched application to exit, focusing windows or capturing its output | Launch is fire-and-forget detached (`stdio: "ignore"`, unref). |
| Remote or non-loopback launching | Launch requests are refused from any peer that is not the local machine. |
| Platforms other than Linux, macOS and Windows | The plugin's catalog locators cover the three desktop platforms the harness targets. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Supported application catalog | Kinds `file-manager` (File Manager), `terminal` (Terminal) and `editor` with editors `vscode` Visual Studio Code, `cursor` Cursor, `zed` Zed, `sublime` Sublime Text; each entry carries a Tabler icon name (`folder-open`, `terminal`, `brand-vscode`, `code`, `pencil`, `brand-sublime-text`). | Covers the common local editors with a fixed list testable per platform; adding one is a catalog row. | n |
| Menu and settings order | Menu: file manager, terminal, installed editors in catalog order (`vscode`, `cursor`, `zed`, `sublime`), then `Copy path`; Default editor options use the same editor order. | Deterministic order that satisfies the ticket's menu list and is easy to assert. | n |
| Detection timing | Each `GET /open-with/apps` and each launch resolves executables and bundles fresh, with no cache. | Reflects applications installed or removed without a server restart; detection is path/bundle probing only. | n |
| Topbar position | Rightmost control of the Workspace topbar action row, after the existing new-session `+` button. | Owner: the button sits at the top right of the workspaces; the existing `+` stays untouched. | n |
| Default editor scope and unset value | Global `Settings.values.workspace.defaultEditor`, `null` when unset; empty select choice clears it. | Owner placed it in workspace settings; one default applies to every workspace. | n |
| Launch wire shape | Body `{ workspaceId, appId }`; responses `{ apps: [{ id, name, kind, icon }] }` and `{ opened: true, appId, appName }`; POST answers `201` like `POST /files/open`. | Matches the repo's plugin POST convention and keeps paths and commands off the request. | n |
| Refusal and failure statuses | Non-loopback peer: `403`; missing bearer token: `401` (existing REST guard, runs first); spawn failure or unavailable folder: `502` naming the app and reason. | Consistent with existing harness error mapping (`HostError` open failure is `502`; forbidden `403`). | n |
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
