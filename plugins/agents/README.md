# @decaf-ts/harness-agents

The agents plugin of the decaf harness. It is on by default and can never be
turned off (`DEFAULT_ENABLED_PLUGINS` and `LOCKED_PLUGINS` in
`src/backend/core/config.ts`); an installation that named the old
`@decaf-ts/harness-studio-agents` keeps it on, as the old name is read as this
one (`RENAMED_PLUGINS`).

## What it does

The plugin owns the `/agents` routes and the one settings row of agent limits:

- Agent profiles: `GET`/`POST /agents`, `GET`/`PATCH`/`DELETE /agents/:id`,
  `POST /agents/:id/publish`, `GET /agents/:id/versions`,
  `GET /agents/:id/versions/:revision`,
  `POST /agents/:id/versions/:revision/restore`, `POST /agents/:id/test`.
- Rules: `GET`/`POST /agents/rules`, `PATCH`/`DELETE /agents/rules/:id` and
  `POST /agents/rules/:id/restore` manage `AgentRule` rows (table
  `harness_agent_rules`), one row per rule with name, text, on/off and a Global
  mark. The first rule is the built-in `ask-user` rule: it starts on and Global,
  can be edited, turned off, made non-Global and restored to its default text,
  and cannot be deleted. A rule that is off enters no prompt; one that is on
  enters every conversation and every agent when Global, and only the agents
  that tick it when not Global. The rules service hands the ordered snapshot to
  the core `AgentRulesService`, the one owner every prompt builder asks.
- Tool roster: `GET /agents/tools` answers `{ name, description }` of every
  registered tool, without the tools of delegation.
- Settings: `GET`/`PUT /agents/settings` reads and saves `AgentsSettings`
  (table `harness_agents_settings`), the limits of a team run (`maxDepth`,
  `maxChildren`, `maxSteps`, `maxTokens`, `maxOutputTokens`), of the test
  bench (`testCalls`, `testSpend`) and the `questionCardOnQuestion` switch (on
  by default, also for old rows) that lets the loop force a question card when
  an answer ends with a question. The operator ceilings win over the row and
  over the defaults at the start and after every save: `HARNESS__AGENTIC__MAX_DEPTH`,
  `HARNESS__AGENTIC__MAX_CHILDREN`, `HARNESS__AGENTIC__MAX_STEPS`,
  `HARNESS__AGENTIC__MAX_TOKENS`, `HARNESS__AGENTIC__MAX_OUTPUT_TOKENS_PER_CALL`,
  `HARNESS__STUDIO__TESTBENCH__MAX_CALLS` and `HARNESS__STUDIO__TESTBENCH__MAX_SPEND`.
  `GET` answers the value that really holds (each field cut at its ceiling), so
  saving back what was read is accepted; a value over the bounds or over the
  ceiling answers `400` naming the field. What is stored is what was there plus
  what changed: a choice made under a ceiling that is lowered later is kept and
  comes back when the ceiling goes away; only the answers and the values handed
  to the core are cut. An operator who had raised the test limits of the server
  (`HARNESS__STUDIO__TESTBENCH__MAX_CALLS`, `HARNESS__STUDIO__TESTBENCH__MAX_SPEND`)
  now starts with the defaults of 30 calls and 5 of cost; the person may raise
  them in the settings up to the values of those variables. The effective values are handed to
  `AgenticRunService.initialize`, `AgentProfileService.configureTestBenchLimits` and
  `AgentLoopService.configure` at the start and after every save. The bounds,
  defaults and ceilings have one home in `@decaf-ts/harness-plugin-sdk/shared`,
  given out by `src/shared/agents`.

The agent record, its versions, the hierarchy, the run engine and the
`/agents/runs*` routes stay in core. The plugin reaches those services by key
(`Service.get("harness-agent-profiles")`, `Service.get("harness-agentic-runs")`,
`Service.get("harness-tools")`, `Service.get("harness-permissions")`); a built
plugin cannot import the core.

## Build and run

```bash
npm --prefix plugins/agents run build
npm --prefix plugins/agents run test:unit
```

The plugin loads on every server boot; nothing turns it off or removes it. An
admitted remote device keeps what `src/shared/remote/device-routes.ts` gives it
on `/agents`; `tools`, `settings`, `rules` and `restore` are not on that list
and are refused to a limited device (`403`).

## Prerequisites

- A server boot with the core agent-profile, agentic-run, tool-registry and
  permission-preset services.
- A configured LLM provider for a live team run or test.

## Screens

Settings > Agents (`/settings/agents`) is a section with tabs:

- **Agents**: the list on the left (grouped by department, alphabetically, those with none last;
  search over name, role, description and department; arrows, Home and End move between the tabs;
  initials, name, role and state of publication) and the selected agent on the right. Every field
  saves by itself through `AGENTS_TRANSPORT` and the one save queue of the settings, one key for
  each agent. The header says which version runs, publishes (off when there is nothing to publish)
  and deletes after a question that names the agent and its versions; an agent in a team is not
  deleted and the refusal names the team. "New agent" opens a window that asks for name, role and
  description and creates the agent with every tool and the default model, putting the focus in
  its persona. A provider and model pair is saved only when it is whole; a provider not configured
  says so and links to Settings > AI providers.
  Rows in the pane open the windows, each a modal that stores its whole content in one `PATCH`:
  - **If the model fails**: two provider/model reserves, tried in order, refused when equal to the
    main model or to each other; both empty saves None.
  - **Notes**: memory and handoff instructions.
  - **Tools** and **Skills**: the catalogue in a searchable list with ticks; tools also choose
    every tool, every tool except the ticked, or only the ticked; a stored name no longer in the
    catalogue stays marked and can be unticked; no skill chosen reads "Every skill".
  - **Versions**: published versions, newest first, the one in use marked, and the difference
    from the chosen version to the draft; restore copies it onto the draft only (a wide mode asks
    for the approval secret first; the version in use stays until Publish).
  - **Test**: runs the draft with one message, shows the cost warning before, and the answer with
    provider, model, tokens and cost; a note says when a reserve answered.

  A window closes on Cancel without a question; Escape, the mask and the close button ask when
  something changed; the focus goes back to the button that opened it. A refused wide save asks
  the shared `ngx-decaf-harness-approval-question` (PIN once, credential for the page).
- **Team**: the persisted teams (hierarchies) on the left; the selected team on the right: its
  metadata (name, description, root agent, maximum depth and places) saved in that team alone,
  delete after a question, the add-child form, the editable graph of places (select, move among
  siblings, label and instructions, remove a subtree after a question) and the resolved preview
  with "Run this team", which opens `/studio/team-run?team=<id>`. Refusals of the server (a circle,
  the depth, the number of places) show their issues and store nothing; a refused place save keeps
  the editor and what was typed, and closes it when the save is stored; the graph arrow keys follow tree
  order and move the focus; switching or closing a dirty team asks first (the core discard question), and
  deleting a team or a place uses the core delete dialog.
- **Rules**: the rules that exist, the built-in `ask-user` rule first, each with its name, text
  (wrapped, never cut), Global mark, on/off switch, Edit, Delete after a question (off on the
  built-in rule) and "Restore default text" when the built-in rule text changed. "New rule" opens
  a window with name, text and, when editing, the on and Global switches; a new rule comes on and
  not Global; a failed save says why and keeps what was typed. The total size of the on+Global
  rules is shown in characters and approximate tokens. The same tab has a separate card with the
  switch "Open the question card when an answer ends with a question" (on by default), which
  saves by itself and returns to its stored value when the save fails. The agent editor has a
  **Rules** section that lists the rules that are on, each with a checkbox and the Global mark,
  and the total size of the rules ticked for this agent; the agent stores only what differs from
  the Global default, and the choice travels with the agent's versions, difference and restore.
- **Limits**: `AgentsSettings` in two cards, "Team run" and "Test", each read and saved through a
  settings handler; a value over the bounds or over the operator ceiling shows the refusal in its
  field.

## Team run screen (`/studio/team-run`)

Mounted by `TeamRunPage` with no guard. `?team=<id>` chooses the team (its root becomes the
orchestrator); without a team the orchestrator is chosen by hand. The workspace the run works in is
asked for and sent when workspaces exist. Run and Stop control the run; the screen follows it by
`HARNESS_PAGE_UPDATES` and shows state, tokens, the delegation tree, each conversation (messages by
role, tool calls and results, delegation and status markers) and the tool calls waiting for a
human with a link to their conversation. A start wider than the default answers `401`: the screen
asks for the approval PIN (one call) or the configured credential (kept for that screen only and released
when the screen is destroyed) and starts again. The answer of a run names the team it used (`hierarchyName`).
