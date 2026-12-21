# Open with plugin - shape proposals

Written by the planner itself (this run is a single-agent planner delegate; no proposal
subagent was dispatched; the work is specification-only). The fork: where the local application
catalog, detection, launch and HTTP routes live. Two smaller shape questions are settled by the
owner's words and existing code, and are recorded here for the record:

- Default editor storage: owner asked workspace settings to gain Default editor -> the shared
  `workspace` settings group (`WorkspacePreferences.defaultEditor`), not a new plugin settings
  section. Alternative rejected: `OpenWithSettings` singleton model; two sources for one choice.
- Client contribution: the current client plugin plane is static (`browser-panel.registration.ts`
  imported by `WorkspacePageModel`, `right-panel.registration.ts` signal registry), so the
  open-with button follows it. Alternative rejected: runtime `@panel` loading for a topbar action;
  the fixed slot vocabulary has no workspace topbar slot and slot data is static.

## P1 - Minimal and local: plugin-owned backend

- Where it changes: new package `plugins/open-with` with its own catalog, resolver, launcher
  wrapper, `OpenWithService` and `OpenWithController` (`GET /open-with/apps`,
  `POST /open-with/launch`); server only gains the package name in `DEFAULT_ENABLED_PLUGINS` and
  `build:plugins`. Host `OpenInAppService` and `/host/open` are untouched.
- Blast radius: one new package plus the default-plugin list, the shared workspace settings group
  (owner-required field), the workspace topbar host/projection and the settings registry entry.
- Pros: owner's "it is a plugin, turned on" satisfied end to end; disable removes the routes and
  the catalog `404` hides the button; plugin package keeps its own catalog including terminal and
  the four editors without touching the parity-tested host catalog
  (`tests/unit/server/host/open-in-app.test.ts:93-99`); server-side detection and local-only rule
  are unit-testable through injected seams, following `plugins/files/src/backend/open.ts` and
  `src/server/host/open-in-app/resolver.ts`.
- Cons: a small executable resolver/launch helper (~100 lines) repeats the shape already present
  in host open-in-app and files open (plugins cannot import host internals; the files plugin
  already duplicates it).
- Risk: low; the parity-tested host surface cannot regress because no host file changes.

## P2 - At the boundary: extend the host open-in-app service and delegate from the plugin

- Where it changes: extend `src/server/host/open-in-app/catalog.ts` (terminal, Zed, Sublime,
  kind/icon), `OpenInAppService` (workspaceId resolution, loopback rule, 502 message shape) and
  add workspace-aware methods; the plugin controller calls
  `Service.get("harness-host-open-in-app")`.
- Blast radius: host open-in-app module, its unit and host-parity/app parity tests, plugin
  package and client wiring.
- Pros: one catalog/resolver/launcher implementation; detection fixes land once for both surfaces.
- Cons: the host `/host/apps` and `OPEN_IN_APP_CATALOG` are parity-checked
  (`tests/unit/server/host/open-in-app.test.ts`, `tests/integration/server/host-parity.test.ts`)
  and would change their exposed app list; the plugin would depend on a host service key and host
  code it cannot import types from; the local-only rule would have to coexist with the host's
  token/desktop-secret access model.
- Risk: medium; parity tests and the host auth contract are disturbed for a plugin feature.

## P3 - Structural: neutral local-app launcher service shared by host and plugins

- Where it changes: a new core/server service (for example `LocalAppLauncherService` with a
  provider registry and a shared loopback guard) used by host open-in-app, the files plugin and
  the new open-with plugin; app providers register through the plugin context.
- Blast radius: core/server service graph, host open-in-app, files open, plugin SDK/context,
  parity tests and plugin packages.
- Pros: removes the duplicated resolver/launcher between host and plugins and makes future local
  app capabilities a provider row.
- Cons: a new cross-package abstraction and context surface for one plugin's need; plugin
  packages would need a new shared contract type; larger diff and migration of files open.
- Risk: high; new abstraction with broad consumers and no second consumer demanding it yet.

## Verdict

P1 is the planner's choice (recorded in `REPORT.md` `## Decision`).
