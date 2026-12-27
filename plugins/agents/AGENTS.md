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
  (`AgentsPlugin`) declares the settings section `agents.settings` with the layout
  `layout/AgentsTabsLayoutModel.ts` (three tabs: Agents, Team, Limits), its texts
  (`i18n/{en,pt}.json`, under `agents.*`) and the settings model `AgentsSettings` for the Limits
  tab; `shell.ts` is the light entry (`@decaf-ts/harness-agents/ui/shell`), `public-api.ts` the
  full one (`@decaf-ts/harness-agents/ui`). The team-run screen is also mounted by the
  application at `/studio/team-run` through `src/frontend/src/app/pages/team-run/TeamRunPageModel.ts`
  (no guard), the one import of the plugin outside `plugins/agents` allowed by
  `tests/unit/structure/plugin-list.test.ts`.
- Chat binding: `plugin.ts` `AgentsPlugin.start()` binds `HARNESS_CHAT_AGENTS` (from
  `@decaf-ts/harness-chat/ui/shell`) to `chatAgentLoaderOf(AGENTS_TRANSPORT)` in
  `transport/chat-agents.ts`, projecting `GET /agents` views to `{ callName, name, description? }`; the
  disposer unbinds when the plugin stops. `DcfHarnessAgentsService` refreshes this source after a
  successful create, name/description edit or restore, and remove. `@decaf-ts/harness-chat` is an
  optional peer for this UI binding.
- `src/ui/layout/`: `AgentsLayoutModel` (tab Agents: heading, list on the left, pane on the right,
  create window), `AgentsTeamLayoutModel` (tab Team: `DcfHarnessAgentsTreeComponent`),
  `AgentsLimitsModel` (tab Limits: the cards "Team run" and "Test" through
  `DcfHarnessSettingsGroupComponent` with `AgentsSettingsHandler`) and `AgentsTabsLayoutModel`.
- `src/ui/components/`: `list` (agents grouped by department, search, keyboard tabs, states),
  `pane` (header, form and save notice of the selected agent; header and status are parts of the
  same component; it opens the windows and returns the focus to the row button that opened one),
  `route` (provider and model pair, used by the page and by the reserves), `create` (the New agent
  window), `reserves` ("If the model fails": two `route` pairs, refused when equal to the main
  model or to each other, both empty saved as none), `notes` (memory and instructions for the
  handoff), `picker` (tools and skills in `ngx-decaf-harness-settings-rows` with search and ticks;
  a stored name that no longer exists stays marked and can be unticked; tools also choose the way
  of the list), `versions` (published versions, newest first, the one in use marked; the inline text
  diff of the core from the chosen version to the draft; restore copies the version onto the draft
  only and a wide mode asks for the approval secret first) and `bench` (the draft on screen, cost
  warning before, provider, model, tokens and cost of the answer, and a note when a reserve
  answered), `tree` (Team tab: `tree.component` owns the list, create/metadata/delete and discards;
  `graph.component` draws the editable places graph from `helpers/tree.ts` and emits reorder/save/
  remove, keeping the editor and its drafts when a save is refused and closing it when the save is stored;
  the tree arrow keys follow tree order and put the focus on the new place; `resolved.component` draws the
  resolved preview with "Run this team" to `/studio/team-run?team=<id>`; deletion uses
  `ngx-decaf-harness-settings-delete-dialog`, discarding uses `DcfHarnessConfirmService`, and the
  buttons and fields are the library variants), and `run` (team-run screen: `run.component`
  chooses the team of the address, its root as orchestrator, asks and sends the workspace,
  starts/stops, puts the run id in the address (`/studio/team-run/<runId>`) and follows it after a
  reload through `HARNESS_PAGE_UPDATES`, refreshes waiting approvals on frames and when the run
  ends, links an approval to `/workspace/<id>?sessionId=<id>` (Angular router navigation), and asks the shared
  approval question on a `401`, released when the screen is destroyed; `conversation.component` draws the
  transcript). Every window stores its whole content in one `PATCH` through `state.save()`, closes
  on Cancel without a question, and asks (`helpers/confirm.ts`, `presentModalConfirm`) on Escape,
  the mask or the close button when something changed.
- `src/ui/services/agents.service.ts` (`DcfHarnessAgentsService`, root injector): the list, the
  selection, the provider catalogue of the application (`HARNESS_PROVIDERS_API`), the tool roster
  and skill catalogue of the windows and the saves through `DcfHarnessSettingsSaveQueueService`,
  one key for each agent (`agent:<id>`), so a save made for one agent lands in it. A refused
  change stays on screen until Retry; a `401` that asks for an approval secret opens the approval
  question and sends the change again (the PIN goes with one call, the configured credential stays for the
  mounted agents screen and is released when the pane header is destroyed). It also owns the open window (`window`, `showWindow`, `closeWindow`), the
  published versions, the draft test (waits for a save on its way first) and restore.
- `src/ui/helpers/`: `values.ts` (`textOf`, `initialsOf`, `reasonOf`), `theme.ts`, `list.ts`
  (search and grouping), `confirm.ts` (the discard question), `versions.ts` (the text of a version
  for the diff), `tree.ts` (graph layout: positions only), `run.ts` (transcript entries, delegation
  tree and status keys).
- `src/ui/transport/`: `AGENTS_TRANSPORT` (`AgentsTransport`), the one place the screens reach the
  server; the types are those of `@decaf-ts/harness/shared`, `src/shared/contracts.ts` and the core
  common types of hierarchies, runs, sessions and workspaces (the roster, versions, restore, test,
  tools, skills, teams, settings, approval access, hierarchies and their nodes, resolve, runs
  start/read/cancel, session events and approvals, workspaces).
- Texts in `i18n/{en,pt}.json` use single braces `{name}` for interpolation.
- `src/ui/handlers/`: `AgentsHeadingHandler` (the New agent button) and `AgentsSettingsHandler`
  (`HarnessSettingsHandler` for the Limits cards: numbers converted, blank ones left out).
- `src/ui` never imports `src/backend`, and `src/shared` imports neither. The UI uses
  `@decaf-ts/harness-core/ui/shell`, `@decaf-ts/harness-core/ui/common`,
  `@decaf-ts/harness-core/ui`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- A component follows `harness-ui-components`: template beside it, `theme.ts`, spec, README,
  `@Dynamic()` and an `ngx-decaf-harness-*` selector; its folder name never repeats the plugin
  name.

## Tests

Node tests of the server run with `npm --prefix plugins/agents run test:unit`. From the repository
root: `npx vitest run tests/integration/server/agents-plugin.test.ts --reporter=verbose` (boots the
server from the builds on disk: build this plugin first),
`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`
and the screens with `npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts'`.
The screen specs drive the real section through `src/ui/testing/fake-transport.ts`
(`fakeAgentsTransport`), which applies the rules of the server: the provider/model pairs together,
the field limits and allowed values, a persona before publish, a known version on restore, a team
blocking removal and the settings bounds.
