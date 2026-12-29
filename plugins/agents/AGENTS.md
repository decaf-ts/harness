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
  `settings.service.ts` validates and persists the row, a field known by its numeric table or its
  choices table, and hands the team defaults to `AgentHierarchyService.configureTeamDefaults`; `settings.controller.ts` serves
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
  `layout/AgentsTabsLayoutModel.ts` (four tabs: Agents, Team, Instructions, Limits), its texts
  (`i18n/{en,pt}.json`, under `agents.*`) and the settings model `AgentsSettings` for the Limits
  tab; `shell.ts` is the light entry (`@decaf-ts/harness-agents/ui/shell`), `public-api.ts` the
  full one (`@decaf-ts/harness-agents/ui`). The team-run screen is also mounted by the
  application at `/studio/team-run` through `src/frontend/src/app/pages/team-run/TeamRunPage.ts`
  (no guard), the one import of the plugin outside `plugins/agents` allowed by
  `tests/unit/structure/plugin-list.test.ts`.
- Chat binding: `plugin.ts` `AgentsPlugin.start()` binds `HARNESS_CHAT_AGENTS` (from
  `@decaf-ts/harness-chat/ui/shell`) to `chatAgentLoaderOf(AGENTS_TRANSPORT)` in
  `transport/chat-agents.ts`, projecting `GET /agents` views to `{ callName, name, description? }`; the
  disposer unbinds when the plugin stops. `DcfHarnessAgentsService` refreshes this source after a
  successful create, name/description edit or restore, and remove. `@decaf-ts/harness-chat` is an
  optional peer for this UI binding.
- `src/ui/layout/`: `AgentsLayoutModel` (tab Agents: heading, list on the left, pane on the right,
  create window; the grid collapses to its first child while the list shows its empty, loading or
  failed state), `AgentsTeamLayoutModel` (tab Teams, same skeleton: heading with "Run without a
  team" and "New team", the list on the left, the team on the right, the New team window),
  `AgentsLimitsModel` (tab Limits: the cards "Team run", "Test" and "Tasks of a team" through
  `DcfHarnessSettingsGroupComponent` with `AgentsSettingsHandler`; no required mark on the fields),
  `AgentsInstructionsModel` (tab Instructions: one card "How each one behaves" with the three
  instructions of `AgentsSettings`, each with its default text restored by `restoreValue`)
  and `AgentsTabsLayoutModel`.
- `src/ui/components/`: `list` (agents grouped by department, initials, name and state with its dot,
  search, keyboard tabs, states), `pane` (header with its notices: save error, action error and the
  approval question; one column without cards: instructions in the shared
  `ngx-decaf-harness-text-editor` with Edit and Preview, then model, what it may use and identity;
  it opens the windows and returns the focus to the button that opened one), `route` (provider and
  model pair, used by the page and by the reserves), `create` (the New agent window), `reserves`
  ("If the model fails": two `route` pairs, refused when equal to the main model or to each other,
  both empty saved as none), `notes` (memory and handoff, each a Markdown text editor), `picker`
  (tools and skills in `ngx-decaf-harness-settings-rows` in a fixed-height box, one line of mode and
  search, description of two lines and the tick at the right edge; with "Every tool" the list and the
  search are hidden and the ticks stay in memory), `versions` (two columns that scroll alone,
  published versions newest first with the one in use as text; the inline text diff of the core from
  the chosen version to the draft; restore copies the version onto the draft only, is off when the
  version equals the screen, and a wide mode asks for the approval secret first) and `bench` (the
  draft on screen, cost sentence before, answer under its label with provider, model, tokens and
  cost, and a note when a reserve answered), `teams` (Teams tab: `list.component` with the search and
  the rows; `pane.component` with the header, the notices, `graph.component` (one graph, the editable
  one, from `helpers/tree.ts`: nodes with the model, `Main, {model}` or `With team instructions`,
  arrow keys in tree order), the add row, the chosen place with its facts from `resolveHierarchy`
  matched by node id, its name and instructions always open, and the team details saved by its
  button, with the rules of the team, the review criteria, no limit of rounds, the lead check and
  the seven phases with their instructions and skills, the chosen phase never sent on its own);
  `new-team.component` is the window, default size, with "Create an agent first." when there
  is none; deletion uses `ngx-decaf-harness-settings-delete-dialog`, discarding uses
  `DcfHarnessConfirmService`; `DcfHarnessAgentsTeamsService` (root) holds the one state of list and
  pane), and `run` (team-run screen: `run.component` draws the title line with the team name or the
  sentence and the back button, the request card (main agent, workspace, request, state with tokens,
  Stop while running, Run), the alerts, the waiting approvals with "Open conversation", the empty
  state card before the first run, and after it the agents on the left by level and the conversation
  on the right; it chooses the team of the address, sends the workspace, starts/stops, puts the run
  id in the address (`/studio/team-run/<runId>`) and follows it after a reload through
  `HARNESS_PAGE_UPDATES`, refreshes approvals on frames and when the run ends, links an approval to
  `/workspace/<id>?sessionId=<id>` (Angular router navigation), and asks the shared approval question
  on a `401`, released when the screen is destroyed; `conversation.component` draws the transcript
  separated by lines, who spoke in muted text and tool input in a code box). Every window stores its
  whole content in one `PATCH` through `state.save()`, closes on Cancel without a question, and asks
  (`DcfHarnessConfirmService`, from `@decaf-ts/harness-core/ui/common`) on Escape, the mask or the
  close button when something changed; focus starts in the first field and returns to the opener.
- `src/ui/services/teams.service.ts` (`DcfHarnessAgentsTeamsService`, root injector): the teams,
  the selected one with its resolved tree, the metadata, rules, criteria, unlimited review, lead
  check and phases drafts, the chosen place and its drafts; it creates, saves, deletes and
  reorders through `AGENTS_TRANSPORT`, keeps the 422 issues
  and resolves the tree again after every change. A cleared rule, number, text, `false` or empty
  set of phases is sent as `null`, and a field not changed is not sent; the dirty guards cover the
  rules and the phases; `ensureLoaded` also reads the skill catalogue for the skills of a phase.
  `src/ui/services/agents.service.ts` (`DcfHarnessAgentsService`, root injector): the list, the
  selection, the provider catalogue of the application (`HARNESS_PROVIDERS_API`), the tool roster
  and skill catalogue of the windows and the saves through `DcfHarnessSettingsSaveQueueService`,
  one key for each agent (`agent:<id>`), so a save made for one agent lands in it. A refused
  change stays on screen until Retry; a `401` that asks for an approval secret opens the approval
  question and sends the change again (the PIN goes with one call, the configured credential stays for the
  mounted agents screen and is released when the pane header is destroyed). It also owns the open window (`window`, `showWindow`, `closeWindow`), the
  published versions, the draft test (waits for a save on its way first) and restore.
- `src/ui/helpers/`: `values.ts` (`textOf`, `initialsOf`, `reasonOf`), `theme.ts`, `list.ts`
  (search and grouping), `versions.ts` (the text of a version
  for the diff), `tree.ts` (graph layout: positions only), `run.ts` (transcript entries, delegation
  tree and status keys).
- `src/ui/transport/`: `AGENTS_TRANSPORT` (`AgentsTransport`), the one place the screens reach the
  server; the types are those of `@decaf-ts/harness/shared`, `src/shared/contracts.ts` and the core
  common types of hierarchies, runs, sessions and workspaces (the roster, versions, restore, test,
  tools, skills, teams, settings, approval access, hierarchies and their nodes, resolve, runs
  start/read/cancel, session events and approvals, workspaces).
- Texts in `i18n/{en,pt}.json` use single braces `{name}` for interpolation.
- `src/ui/handlers/`: `AgentsHeadingHandler` (the New agent button), `AgentsTeamHeadingHandler`
  ("Run without a team" and "New team") and `AgentsSettingsHandler` (`HarnessSettingsHandler` for the
  Limits and Instructions cards: numbers converted by the numeric table with blank ones left out, a
  switch to `true` or `false`, and the other choices, templates included, sent as text).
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
