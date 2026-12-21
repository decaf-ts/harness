# Open with plugin - shape proposals

Written by the planner itself (this run is a single-agent planner delegate; no proposal
subagent was dispatched; the work is specification-only). The fork: where the machine application
discovery, icon resolution, launch and HTTP routes live. Two smaller shape questions are settled by
the owner's words and existing code, and are recorded here for the record:

- Default editor storage: owner asked workspace settings to gain Default editor -> the shared
  `workspace` settings group (`WorkspacePreferences.defaultEditor`), not a new plugin settings
  section. Alternative rejected: `OpenWithSettings` singleton model; two sources for one choice.
- Client contribution: the current client plugin plane is static (`browser-panel.registration.ts`
  imported by `WorkspacePageModel`, `right-panel.registration.ts` signal registry), so the
  open-with button follows it. Alternative rejected: runtime `@panel` loading for a topbar action;
  the fixed slot vocabulary has no workspace topbar slot and slot data is static.

Owner correction 2026-12-21: the editor and terminal lists come from the machine, not a fixed
catalog — on Linux the desktop entries by category (including snap, flatpak and JetBrains Toolbox
installs), the equivalent application listing on macOS and Windows, with each application's own
name and icon; named products are verification fixtures only. All three proposals below are
re-scoped to machine discovery; the fork is still where discovery/launch/routes live.

## P1 - Minimal and local: plugin-owned backend

- Where it changes: new package `plugins/open-with` with its own machine discovery adapters
  (Linux `[Desktop Entry]` parser over XDG, flatpak, snap and JetBrains Toolbox directories;
  macOS `.app` bundle scan; Windows Start Menu/`App Paths` scan), icon resolver, launch-spec
  builder from the discovered entry, launcher wrapper, `OpenWithService` and `OpenWithController`
  (`GET /open-with/apps`, `GET /open-with/apps/:id/icon`, `POST /open-with/launch`); server only
  gains the package name in `DEFAULT_ENABLED_PLUGINS` and `build:plugins`. Host
  `OpenInAppService` and `/host/open` are untouched.
- Blast radius: one new package plus the default-plugin list, the shared workspace settings group
  (owner-required field), the workspace topbar host/projection and the settings registry entry.
- Pros: owner's "it is a plugin, turned on" satisfied end to end; disable removes the routes and
  the `/apps` `404` hides the button; machine discovery lives in the plugin without touching the
  parity-tested host catalog (`tests/unit/server/host/open-in-app.test.ts:93-99`); discovery,
  icon and launch-spec rules are pure modules behind injected platform/filesystem/launcher seams,
  testable with fixture desktop entries, bundles and shortcuts, following
  `plugins/files/src/backend/open.ts` and `src/server/host/open-in-app/resolver.ts`.
- Cons: a small desktop-entry/bundle/shortcut discovery layer plus launch-spec helper (~200-300
  lines) lives in the plugin (plugins cannot import host internals; the files plugin already
  duplicates its open helper), and Linux/macOS/Windows listing behavior needs fixture coverage.
- Risk: low; the parity-tested host surface cannot regress because no host file changes.

## P2 - At the boundary: extend the host open-in-app service and delegate from the plugin

- Where it changes: extend `src/server/host/open-in-app/catalog.ts` / `resolver.ts` into machine
  discovery, add workspace-aware methods, icon route and the loopback rule to `OpenInAppService`;
  the plugin controller calls `Service.get("harness-host-open-in-app")`.
- Blast radius: host open-in-app module, its unit and host-parity/app parity tests, plugin
  package and client wiring.
- Pros: one discovery/launcher implementation; discovery fixes land once for both surfaces.
- Cons: the host `/host/apps` and its fixed catalog are parity-checked
  (`tests/unit/server/host/open-in-app.test.ts`, `tests/integration/server/host-parity.test.ts`)
  and would change their exposed app list; the plugin would depend on a host service key and host
  code it cannot import types from; the local-only rule would have to coexist with the host's
  token/desktop-secret access model.
- Risk: medium; parity tests and the host auth contract are disturbed for a plugin feature.

## P3 - Structural: neutral local-app launcher service shared by host and plugins

- Where it changes: a new core/server service (for example `LocalAppLauncherService` with a
  discovery provider registry and a shared loopback guard) used by host open-in-app, the files
  plugin and the new open-with plugin; platform discovery providers register through the plugin
  context.
- Blast radius: core/server service graph, host open-in-app, files open, plugin SDK/context,
  parity tests and plugin packages.
- Pros: removes the duplicated discovery/launcher between host and plugins and makes future local
  app capabilities a provider row.
- Cons: a new cross-package abstraction and context surface for one plugin's need; plugin
  packages would need a new shared contract type; larger diff and migration of files open.
- Risk: high; new abstraction with broad consumers and no second consumer demanding it yet.

## Verdict

P1 is the planner's choice (recorded in `REPORT.md` `## Decision`), re-scoped to machine discovery
by the owner correction of 2026-12-21.
