# open-with-plugin - report

**Base commit:** e64f8baa8ffc42fe3c75093426f25cd280e05f41

(Spec written 2026-12-21 and refreshed the same day against HEAD `e64f8ba` after the `refactoring`
merge `ce6cea4`; see `## Refresh amendments` below. Uncommitted changes under
`workdocs/ai/tasks/BUG-21-12-2026-17-*` belong to another delivery and were left untouched.)

## Playbook

`feature` (spec route, `spec-fast`). Route: the task is a new capability (a default-enabled plugin
with backend machine application discovery, launch and icon routes, a workspace settings field and
a workspace topbar action), no existing spec, no data migration or breaking public contract; it
touches more than 10 files not counting tests, docs and generated files. Source ticket
`TICKET-21-12-2026-14` in `workdocs/ai/artifacts/` (main checkout, read-only here; the orchestrator
moves it to `.history/` on close). Spec folder name `open-with-plugin` follows the owner's dispatch
path, not the artifact-name rule.

## Decision

P1 minimal and local, judged against `evidence/PROPOSALS.md` (written by the planner itself;
specification-only run, no subagent): a new plugin package `@decaf-ts/harness-open-with`
(`plugins/open-with`) owns the machine discovery adapters, icon resolver, launch-spec builder,
launcher wrapper, `OpenWithService` and `OpenWithController` (`GET /open-with/apps`,
`GET /open-with/apps/:id/icon`, `POST /open-with/launch`). The host `/host/open` service and its
fixed catalog stay untouched (parity-tested), and the plugin's backend is self-contained because a
plugin package cannot import host internals.

Owner correction 2026-12-21 supersedes any fixed catalog shape: the editor and terminal lists come
from the machine, not from a product list. `discoverApps` enumerates installed applications at
request time — on Linux the `[Desktop Entry]` files under `$XDG_DATA_HOME/applications`,
`$XDG_DATA_DIRS/applications`, the flatpak exports directories, `/var/lib/snapd/desktop/applications`
and the JetBrains Toolbox directories, classified by `Categories` (`TerminalEmulator` ->
`terminal`; `Development`, `IDE`, `TextEditor` -> `editor`; the `inode/directory` mime default or a
`FileManager` entry -> `file-manager`); on macOS `.app` bundles in `/Applications`,
`/System/Applications` and `~/Applications` via `Info.plist`; on Windows Start Menu shortcuts and
`App Paths` entries. Each entry keeps its own `Name` and its own icon (served by the icon route,
fallback kind icon when absent). Any installed editor or terminal appears even if nobody named it;
the owner's named products are test fixtures only, never an allowlist. Discovered application ids
are server-derived from the machine entry and are the only `appId` accepted by the launch route.

- Rejected P2 (extend host `OpenInAppService`/catalog and delegate from the plugin): changes the
  parity-tested host catalog (`["vscode","cursor","file-manager"]`) and couples the plugin to a
  host service key; larger blast radius for no user-visible gain.
- Rejected P3 (neutral core local-app launcher service + provider registry): new abstraction and
  plugin context surface for one consumer.
- Settings: the owner's "workspace settings gain Default editor" puts the field in the shared
  `workspace` settings group (`WorkspacePreferences.defaultEditor: string | null`), not a plugin
  settings section; the settings form select is non-required so the library's empty choice clears
  it to `null`. Ids from discovery use `/^[a-z0-9][a-z0-9._-]{0,127}$/` (updated for desktop-file
  and bundle ids such as `code.desktop` or `com.microsoft.vscode`).
- Topbar action: the client plugin plane is static (`browser-panel.registration.ts` imported by
  `WorkspacePageModel`, `right-panel.registration.ts` signal registry); a new
  `workspace-topbar.registration.ts` + `WorkspaceTopbarHostComponent` wrapper mirrors
  `WorkspaceSidebarHostComponent`, and `HarnessWorkspaceTopbarComponent` gains a projected
  `<ng-content>` after the new-session button.
- Regression guard: the shared settings normalizer (`workspace-preferences.test.ts`), the boot
  default plugin list (`boot-config.test.ts`) and the host open-in-app catalog test are updated or
  kept as guards.

DECISION FLAGGED FOR REVIEW: P1 plugin-owned backend (discovery adapters, icon resolver,
launch-spec builder, service/controller inside `plugins/open-with`) vs P2 extending host
`OpenInAppService`/`OpenInAppCatalog` and delegating from the plugin — P1 leaves the parity-tested
host surface untouched and matches the files plugin precedent; P2 would change the host app list
and couple the plugin to a host service key.

DECISION FLAGGED FOR REVIEW: machine discovery per request (Linux desktop entries by category
including snap, flatpak, JetBrains Toolbox and XDG user/system dirs; macOS `.app` bundles; Windows
Start Menu shortcuts and `App Paths`) vs a maintained catalog of products — the owner correction
requires any installed editor or terminal to appear with its own name and icon; the named product
list is only a fixture set for verification.

DECISION FLAGGED FOR REVIEW: discovered application ids are server-derived from the machine entry
(sanitized desktop-file id, macOS bundle identifier, Windows shortcut/executable identity) and
matching `/^[a-z0-9][a-z0-9._-]{0,127}$/`; the client never builds one and the launch request
accepts only ids from the current discovery — vs client-chosen slugs or exposing paths/commands.
The id doubles as the persisted `defaultEditor`, so an app missing later is ignored by the client
and the main action falls back to the discovered file manager.

DECISION FLAGGED FOR REVIEW: per-app icons come from the machine entry (Linux `Icon=` resolved
through icon theme search paths and pixmaps; macOS `.icns` converted to PNG via `sips` when
available, else `icon: null`; Windows executable/shortcut icon) served by
`GET /open-with/apps/:id/icon` behind the same REST guard, with a kind fallback icon in the UI —
vs embedding data URIs in `/apps` or ignoring the machine icon. The icon route keeps `/apps` small
and authenticated; converting `.icns` is best-effort with a readable fallback.

DECISION FLAGGED FOR REVIEW: the split button goes in the Workspace page (`/workspace/:workspaceId`)
topbar as its rightmost control, after the existing new-session `+` button, vs the Home page
workspaces list toolbar (or before `+`) — the workspace screen's top slot is
`HarnessWorkspaceTopbarComponent`, the only topbar with a top-right action, and the owner said
"the button sits at the top right of the workspaces"; the existing `+` stays unchanged.

DECISION FLAGGED FOR REVIEW: `defaultEditor` lives in the global `Settings.values.workspace` group
(`WorkspacePreferences`, shared by server validation and client) vs a per-workspace `WorkspaceRecord`
field or a plugin-owned settings row — the owner said "workspace settings gain Default editor",
which is the existing Settings > Workspace section backed by the global workspace group; note the
existing PUT replaces the whole workspace group, so a client omitting the field resets it to
`null`, consistent with the other workspace fields today.

DECISION FLAGGED FOR REVIEW: launch statuses — unknown `workspaceId` `404`, undiscovered `appId`
`400`, non-loopback peer `403`, missing/invalid bearer token `401` (existing REST guard runs
first), launcher failure or an unavailable workspace folder `502` naming the application and
reason — vs returning `404` for a missing workspace folder or `409` for an undiscovered app; the
`502` choice keeps the ticket's rule that a failed launch names the application and why (existing
host open failure is also `502`).

## Throughput

- Blocking first steps: the plugin package (`@decaf-ts/harness-open-with`) must exist and be built
  before the server integration proofs and default-enabled check can run; the shared settings
  shape (`defaultEditor`) must land before the settings registry, preferences service and topbar
  host read it.
- Independent workstreams: backend plugin package (discovery adapters, icon resolver, launch-spec
  builder, service/controller and unit tests) and frontend settings/topbar wiring (shared settings
  shape, settings model/registry, topbar host, plugin UI, Angular spec) touch disjoint files
  except the shared `workspace-preferences.ts` contract and the integration test wiring; run them
  in sequence on one implementer: first the shared settings + plugin backend slice, then the
  frontend slice, then docs and integration proofs.
- Shared mutable state: `tests/unit/shared/settings/workspace-preferences.test.ts` and
  `tests/unit/server/boot-config.test.ts` are shared with the baseline; one implementer owns them.
- Smallest safe decomposition: one implementer, one checkout (in place on branch
  `spec/open-with-plugin`); slices end in checks (S1-S2 backend, S3 settings, S4 UI, S5
  packaging/docs).

## Planner steps

### Trace and data shape

- Traced plugin loading/registration (`src/plugins/PluginLoaderService.ts`,
  `src/plugins/PluginHttpRegistry.ts:675-725`, `src/server/bootstrap.ts:1639-1704`), the default
  allowlist (`src/core/config.ts:249-251`), workspace id resolution
  (`src/core/workspace/WorkspaceRegistry.ts:370-384`, service key `harness-workspace-registry`),
  the settings row (`src/server/services/SettingsService.ts:60-110`,
  `src/shared/settings/workspace-preferences.ts:22-130`), the client settings registry
  (`src/frontend/src/app/pages/settings/plugin-settings.registry.ts:83-143`), the preferences
  store (`src/ui/harness/settings/harness-preferences.service.ts:138-154`), the workspace topbar
  (`src/ui/harness/workspaces/harness-workspace-topbar/harness-workspace-topbar.component.html:1-22`,
  `.../harness-workspace-topbar.component.ts:74-120`), the plugin client registration pattern
  (`src/frontend/src/app/plugins/right-panel.registration.ts:1-60`,
  `src/frontend/src/app/plugins/browser-panel.registration.ts:1-27`), the host wrapper pattern
  (`src/frontend/src/app/components/workspace-sidebar-host/workspace-sidebar-host.component.ts:43-70`),
  the library dropdown pattern
  (`src/ui/harness/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component.html:1-53`)
  and the existing host/files open logic (`src/server/host/open-in-app/*.ts`,
  `plugins/files/src/backend/open.ts`).
- Data shape named: `WorkspacePreferences.defaultEditor: string | null` (stored in the
  `Settings` singleton row); `OpenWithApp` rows `{ id, name, kind, icon }` with kinds
  `file-manager | terminal | editor`, produced by `discoverApps` from machine entries (a Linux
  desktop entry with `Name`, `Icon`, `Categories`, `Exec`, `Terminal`, `TryExec`; a macOS
  `Info.plist` bundle; a Windows Start Menu shortcut / `App Paths` entry); `OpenWithLaunchRequest`
  `{ workspaceId, appId }` where `appId` is a discovered id; the icon route serves the discovered
  entry's own icon bytes; the client pure model (`open-with-model.ts`) computes the main target,
  menu rows and icon fallback.

### Live scenario

Open `/workspace/<registered id>` in the running client: the split button is the rightmost topbar
control; its menu lists the discovered file manager, every discovered terminal, every discovered
editor (own names and icons) and Copy path; clicking the main part invokes `POST /open-with/launch`
with the stored Default editor id (or the discovered file-manager id when none is chosen or the
stored id is not discovered); Settings > Workspace lists every discovered editor and saving one
persists its id; a failed launcher shows an alert naming the application and reason. Pass
predicate: the checks C1, C8, C14, C15, C17-C21 are green and the live walk shows the same
sequence with entries that were not in the named example list when the host has any installed.

### Already there

The behaviour does not exist at HEAD. The host `/host/open` surface opens an arbitrary absolute
path (`src/server/host/open-in-app/OpenInAppService.ts:120-200`) and is not a plugin; the files
plugin opens one workspace-relative path (`plugins/files/src/backend/open.ts:93-145`); the
topbar has only tabs and the new-session button; Settings > Workspace has no Default editor field.

## Baseline gates

Recorded in `evidence/BASELINE.md`. Summary at base `e64f8ba`:

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 (2.9 s) |
| frontend typecheck, canonical filtered (`cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`, non-TS6059 count) | raw exit 2, 348 `TS6059` only; filtered count 0 (2.9 s) |
| `npx eslint` on the existing touched-area paths of the Build line | exit 0, 0 errors (0.6 s; frontend `src/app/**` ignored by `src/frontend/eslint.config.mjs`, warnings only) |
| `jest` workspace preferences + boot config + host open-in-app | 3 suites, 28 tests passed (3.6 s) |
| `jest` integration workspace settings | 1 suite, 4 tests passed (3.9 s) |
| `npm run test:frontend -- 'src/app/components/shell/top/top.component.spec.ts'` | 1 file, 2 tests passed (11.5 s) |

## Complexity

- Score: 8
- Justification: 24 checks in 5 slices, 5 one-way doors, new default-enabled plugin package
  (machine discovery adapters for Linux desktop entries, macOS bundles and Windows Start Menu/App
  Paths, icon resolver with its own route, launch-spec builder, service/controller + UI component),
  shared settings contract change and frontend topbar/settings wiring across ~40 files; above the
  single-builder comfort band and likely requiring a fresh-context handoff between slices, but
  following established plugin, settings and registration patterns with no data migration.

## Regression test

required: extend `tests/unit/shared/settings/workspace-preferences.test.ts` to guard
`normalizeWorkspacePreferences` for the new `defaultEditor` field (omitted/null/empty -> `null`,
valid discovered ids accepted, non-string, malformed and over-length ids rejected with 400) and
keep the existing `sidebarCollapse`/`sidebarActions`/`workFolder`/`turnRailThreshold` cases; extend
`tests/unit/server/boot-config.test.ts` to guard that `DEFAULT_ENABLED_PLUGINS` contains
`@decaf-ts/harness-open-with` while an explicit `enabledPlugins` list still replaces defaults and
`PLUGINS__ENABLED__N` appends after the defaults; keep `tests/unit/server/host/open-in-app.test.ts`
green as the guard that the parity-tested host open-in-app catalog is unchanged; extend
`tests/integration/server/settings-workspace-branding.test.ts` with the `defaultEditor`
round-trip and invalid-value rejection.

## Refresh amendments (2026-12-21, base `e64f8ba`)

- `plan.md` Problem: `WorkspacePreferencesSettings.ts:96-154` -> `:95-171` (the form model gained
  `turnRailThreshold` in the merge), `OpenInAppService.ts:78-200` -> `:79-212`,
  `tests/unit/server/host/open-in-app.test.ts:93-99` -> `:96-103`.
- `plan.md` Shape: `DEFAULT_ENABLED_PLUGINS` reference `src/core/config.ts:249-251` -> `:281-283`.
- `plan.md` Changes underneath (domain): noted that the workspace group also carries
  `turnRailThreshold` after the merge and that the existing fields keep their normalization and
  round-trip.
- `checks.md` Build: removed `src/frontend/src/app/models/workspace-preferences-form.ts` from the
  ESLint list; that path does not exist at HEAD (or at the previous base) and ESLint exits 2 on a
  missing file pattern. Also dropped it from `IMPLEMENTER-PROMPT.md` `## Files to change`.
- `REPORT.md`: base commit set to `e64f8ba`; baseline gates re-measured at that base
  (`evidence/BASELINE.md`); regression-test line names the existing `turnRailThreshold` cases;
  throughput names the in-place checkout on `spec/open-with-plugin`.
- Both prompts rewritten against HEAD: workdir `/home/demerson/development/pdm/harness`, branch
  `spec/open-with-plugin`, current line references, current `turnRailThreshold` settings shape,
  no `npm ci`/`npm install`, untracked `workdocs/ai/` screenshots/dumps never committed or deleted,
  and the `BUG-21-12-2026-17` uncommitted files left untouched.
- `## Planner steps` above keeps the original pre-merge trace (its line references are history);
  the refreshed references live in `plan.md` and in the prompts' FACTS.
- Validators: `validate_plan.py` 0 errors / 0 warnings; `validate_checks.py` 0 errors / 0 warnings.

## Tokens

- planner: not available
- planner (refresh): not available
