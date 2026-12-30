---
date: 2026-12-30
---

# Bug: Settings > Agents > Rules says `Agent "rules" was not found`

## Symptom

In the Linux desktop app, Settings > Agents > Rules showed "The rules could not be loaded — Agent
"rules" was not found." with Retry. The Question card switch below drew normally.

## Evidence

- The current tree, booted through `bootHarnessFromLib` (the real server and plugin route
  registration) with both the default options and the desktop options (`enabledPlugins` and
  `pluginSourceRoots`), answered `200` to `GET /agents/rules`, `POST /agents/rules`,
  `PATCH /agents/rules/:id`, `POST /agents/rules/:id/restore`, `DELETE /agents/rules/:id`,
  `GET`/`PUT /agents/settings`, `GET /agents/tools` and `GET /agents/:id`.
- The provisioned app folder on disk (`~/.local/share/decaf-harness/app/39eb2376…`, 10:38) has an
  agents plugin `dist/backend` without `rules.controller.js` or `rules.service.js`, and its
  `lib/esm` has no `harness-agent-rules`: that pack was built before the rules backend (the
  plugin and server builds are from 11:21, and the installed 0.5.3 deb pack `1219ef9d…` has the
  rules controller and answers the routes). A stale server build produces the exact message:
  `/agents/rules` falls through to `GET /agents/:id`, and `AgentProfileService.getStored("rules")`
  throws `Agent "rules" was not found`.
- The registry itself also let `:id` swallow a fixed route: `PluginHttpRegistry.findControllerRoute`
  returned the first mounted matching controller route. Mounting the real `AgentsController`
  before `AgentsRulesController` (an older or mixed registration) reproduced the reported error
  in a unit test (`Agent "rules" was not found`).

## Cause

`PluginHttpRegistry.findControllerRoute` resolved controller routes in registration order only, so
a parameter route (`GET /agents/:id`) mounted before a fixed route (`GET /agents/rules`,
`/agents/settings`, `/agents/tools`) took the request. The agents plugin worked around it with
registration and declaration order ("keep that order"). On top of that, the owner's installed app
was running a provisioned pack from before the rules backend existed.

## Fix

- `PluginHttpRegistry` now picks the most specific matching controller route: more literal
  segments wins, then fewer parameters; equal specificity keeps the first mounted route. A
  literal segment such as `rules`, `settings` or `tools` therefore answers as itself before `:id`
  whatever the mount order.
- Comments in the agents controllers/bundle, `plugins/agents/AGENTS.md`,
  `src/backend/plugins/AGENTS.md` and `PARITY.md` describe the specificity rule.
- New regression test `tests/unit/plugins/agents-controller-routes.test.ts` mounts the real
  controllers through the real `PluginHttpRegistry` with `AgentsController` first and drives
  every fixed route and the agent routes by id. It failed before the fix with
  `Agent "rules" was not found` and `Agent "settings" was not found`, and passes after.
- `tests/integration/server/agents-plugin.test.ts` now also covers all `/agents/rules*` routes and
  the `PUT /agents/settings` question-card switch on the booted server, and includes the rules
  routes in the token-check list.

## Docs updated

- `plugins/agents/AGENTS.md` boundaries bullet.
- `src/backend/plugins/AGENTS.md` module map row for `PluginHttpRegistry.ts`.
- `PARITY.md` controllers/routes row.
- Documented symbols: `PluginHttpRegistry.findControllerRoute` (new JSDoc),
  `staticSegmentCount` and `buildControllerRoutes` (private helpers), `AgentsRulesController`,
  `AgentsSettingsController`, `AgentsController.tools`, `agentsBundle`.

## Verification

- `npx vitest run tests/unit/plugins/agents-controller-routes.test.ts` before fix: 2 failed
  (`Agent "rules" was not found`, `Agent "settings" was not found`); after fix: 4 passed.
- `npx vitest run tests/unit/plugins/agents-controller-routes.test.ts tests/unit/plugins/plugin-http-registry.test.ts tests/unit/plugins/plugin-http-registry-v2.test.ts`: 3 files, 24 passed.
- `npm --prefix plugins/agents run test:unit`: 2 files, 45 passed.
- `npx vitest run tests/integration/server/agents-plugin.test.ts --reporter=verbose`: 1 file, 6 passed.
- `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`: 2 files, 124 passed.
- `npx tsc -p tsconfig.json --noEmit`: clean.
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`: clean.
- `npx eslint` on the touched TS files: clean.
- `npx vitest run tests/unit/plugins`: 2 pre-existing failures unrelated to this change
  (`browser/docs.test.ts` [C64] finds `__TAURI__` in `start.service.ts`, and
  `open-in-app/packaging.test.ts` C23 finds an `@decaf-ts/harness/shared` import in the
  open-in-app client); the rest passed (201 files, 1592 tests).
- Token report: not available (the harness exposes no token counts).

## Point for the owner

Restart the installed desktop app after installing the 0.5.3 deb: the old provisioned folder
(`app/39eb2376…`, 10:38) is a pre-rules build; the installed deb's pack (`app/1219ef9d…`)
carries the rules routes.

STATUS: DONE
