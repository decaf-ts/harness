# AGENTS.md - agents

`@decaf-ts/harness-agents` (id `agents`): the agents plugin, on and locked. It owns the `/agents`
routes (agent profiles, versions, publish, restore, test bench, tool roster) and the one
settings row of agent limits. Layout and rules: skills `harness-plugin` and `harness-settings`.

## Layout

- `src/shared/`: what both sides use. No Node, Nest or Angular import.
  `constants/tables.ts` holds `AGENTS_SETTINGS_TABLE`; `settings.ts` re-exports the bounds,
  defaults and operator ceilings of each setting, the approval modes and the delegation tool
  prefixes from `@decaf-ts/harness-plugin-sdk/shared` (their one home, given out by
  `src/shared/agents`); `models/AgentsSettings.ts` is the settings row.
- `src/backend/`: `bundle.ts` registers the settings model, the settings controller (first) and
  the agent controller, and hands the stored limits to the core services at the start;
  `settings.service.ts` validates and persists the row; `settings.controller.ts` serves
  `GET`/`PUT /agents/settings`; `agents.controller.ts` serves the `/agents` roster routes;
  `contracts.ts` holds the service keys and the small shapes of the core the plugin calls.
- The routes of the core `AgenticRunController` (`/agents/runs*`) stay in the core; the plugin
  never mounts them.

## Boundaries

- A built plugin cannot import the core: reach the core services by key (`Service.get`) with the
  few shapes written in `src/backend/contracts.ts`, as `plugins/commands` does.
- `GET` and `PUT /agents/settings` and `GET /agents/tools` match before `GET /agents/:id` in the
  plugin route table: the settings controller is registered first, and `tools` is declared
  before `:id`. Keep that order.
- Only the settings service checks the values: the bundle applies `expose("never")(AgentsSettings)`
  so no generated route writes the row. The operator ceilings win over the row and the defaults:
  `get` answers, and `push` hands to the core, `effectiveAgentsSettings` of the shared table — never
  a value above its ceiling. Do not read the ceilings anywhere else.
- A limited remote device is refused `403` on the settings routes and the tool roster
  (`assertAgentsComputerOnly`); the rest keeps the one device list.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`. Services take
  trailing contextual arguments and `logCtx`.
- `src/ui/`: the agent screens, compiled from source and left out of the `tsc` build. `plugin.ts`
  (`AgentsPlugin`), `shell.ts` (the light entry `@decaf-ts/harness-agents/ui/shell`) and
  `public-api.ts` (`@decaf-ts/harness-agents/ui`).
  `src/ui/components/` holds the agent library, editor, test bench and the hierarchy and run
  pages; no route or slot draws these screens today.
- `src/ui` never imports `src/backend`, and `src/shared` imports neither. The UI uses
  `@decaf-ts/harness-core/ui/shell`, `@decaf-ts/harness-core/ui/common`,
  `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- A component follows `harness-ui-components`: template beside it, `theme.ts`, spec, README,
  `@Dynamic()` and an `ngx-decaf-harness-*` selector; its folder name never repeats the plugin
  name.

## Tests

Node tests of the server run with `npm --prefix plugins/agents run test:unit`. From the repository
root: `npx vitest run tests/integration/server/agents-plugin.test.ts --reporter=verbose` (boots the
server from the builds on disk: build this plugin first) and
`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
