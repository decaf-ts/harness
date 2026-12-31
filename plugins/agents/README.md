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
  `POST /agents/:id/versions/:revision/restore`, `POST /agents/:id/pause`,
  `POST /agents/:id/resume`, `POST /agents/:id/test`. Pause stores `{ reason, since }` (reason up
  to 500 characters, empty by default; a second pause keeps `since` and takes the reason) without
  changing `revision`, `updatedAt` or the published content; Resume clears it. Both are refused
  to a limited remote device (`403`).
- `GET`/`POST /agents/rules`, `PATCH`/`DELETE /agents/rules/:id` and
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
  `maxChildren`, `maxSteps`, `maxTokens`, `maxOutputTokens`), the defaults of
  every team (`worktrees` on, `afterMerge` `remove`, `tasksAtOnce` 3,
  `reviewRounds` 2, `talk` `under`, `checkMinutes` 5, `stallMinutes` 20,
  `chainDepth` 4 (1 to 10), `chainRequests` 24 (1 to 200), `chainTurns` 48
  (1 to 500), `chainTotal` 300 (10 to 5000), `chainFailures` 5 (1 to 50),
  `protectedBranches` `main, master`, `taskNotices` off,
  `followPullRequests` `fix` (`fix`, `ask` or `off`), `pullRequestSeconds` 30
  (15 to 3600)), the
  instructions of the lead, of an agent on a task and of the reviewer (a
  template: blank reads as its default text and storing the default stores the
  empty text) and the limits of the test bench (`testCalls`, `testSpend`). A
  switch, an option, a text and a template are
  checked by their own table (`AGENTS_SETTINGS_CHOICES`); a wrong value is
  refused `400` naming the field. The team defaults reach
  `AgentHierarchyService.configureTeamDefaults` at the start and after every
  save, with no restart. The operator ceilings win over the row and, and the `questionCardOnQuestion` switch (on
  by default, also for old rows) that lets the loop force a question card when an answer ends
  with a question. The operator ceilings win over the row and  over the defaults at the start and after every save: `HARNESS__AGENTIC__MAX_DEPTH`,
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
  `AgenticRunService.initialize`, `AgentProfileService.configureTestBenchLimits`
  and `TaskFlowService.configure` and `AgentLoopService.configure` (the five limits of a chain of conversations
  between agents go with the rest) at the start and after every save. The bounds, defaults and ceilings have one
  home in `@decaf-ts/harness-plugin-sdk/shared`, given out by `src/shared/agents`.
  The option "Who an agent may talk to" (`talk`, `under` by default) decides whom
  an agent may ask with `task_talk`: `under` the agents strictly under it in its
  teams, `team` every member of its team, `any` every other agent of the
  library. A question of a task with `any` wakes only an agent working on the
  same request, so it behaves as `team` there. The agent itself and the agents
  waiting for its answer, at any distance up the chain of requesters, are never
  included; in a main conversation and in a lead's conversation the person's
  `@agent:<call name>` in the last message adds that agent.

An agent also holds an optional instructions folder (`instructionsFolder`,
absolute path up to 4,096 characters, outside the forbidden places) and the
name of a file inside it (`instructionsFile`, up to 255, default `AGENTS.md`);
`null` clears either. The save refuses them with `400` naming the field when the
path is not absolute, in a protected place or the file leaves the folder; a
limited device sending either key gets `403`. `publish` accepts an empty
persona when the agent has a folder. At each turn `runtimeOfSession` reads
`SOUL.md` and the file with the persona text between them (a folder that cannot
be read keeps the text of the form and warns once per conversation); a run start
(`runtimeForRun`) refuses a folder it cannot read with the error text, and
`runtimeOf` never reads files.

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
on `/agents`; `tools`, `settings`, `rules`, `restore`, `pause` and `resume` are not on that list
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
  each agent. The header says which version runs (or since when it is paused and why), publishes (off when there is nothing to publish),
  pauses or resumes it from the menu (Pause asks for an optional reason first), and deletes after a
  question that names the agent and its versions; an agent in a team is not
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

  Under the project-instructions switch the Instructions card holds the folder
  field (`ngx-decaf-harness-folder-field`) and, while a folder is set, the file
  field; both save on leaving the field and a refusal shows under it.
  In What it may use, right after Memory, "May ask for code" (`agents-ask-code`,
  `agents.field.askCode`) shows `askCode`; absent it is on for an agent that
  leads others in a team, off otherwise, and it is disabled until the teams are
  read.
  A window closes on Cancel without a question; Escape, the mask and the close button ask when
  something changed; the focus goes back to the button that opened it. A refused wide save asks
  the shared `ngx-decaf-harness-approval-question` (PIN once, credential for the page).
- **Team**: the persisted teams (hierarchies) on the left; the selected team on the right: its
  metadata (name, description, root agent, maximum depth and places), the block "How the team works"
  (reviewer, who approves a subtask and the main task, how the work is delivered, review rounds or
  no limit of them, how often the lead looks at the progress, the criteria of the review, tasks at
  once and the rules for every agent), the phases (`interview`, `plan`, `research`, `execute`,
  `verify`, `repair`, `review`) with the instructions and skills of each, and, on the chosen place,
  its reviewer and what happens after repeated failures, saved in that team alone. Copy in the
  team menu (before Delete) asks first about unsaved changes, calls `POST /hierarchies/:id/copy`
  and chooses the new team. An empty number
  means the default and shows `Default: {n}`; a cleared field, `""`, `false` and an empty set of
  phases are sent as `null`, and a field not changed is not sent. Delete after a question, the
  add-child form, the editable graph of places (select, move among siblings, label and
  instructions, remove a subtree after a question) and the resolved preview with "Run this team",
  which opens `/studio/team-run?team=<id>`. Refusals of the server (a circle, the depth, the number
  of places, a reviewer that does not exist or reviews its own work) show their issues and store
  nothing; a refused place save keeps the editor and what was typed, and closes it when the save is
  stored; the graph arrow keys follow tree order and move the focus; switching or closing a dirty
  team asks first (the core discard question), and deleting a team or a place uses the core delete
  dialog.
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
- **Instructions**: `AgentsSettings` in one card, "How each one behaves", with the three texts of
  the lead, of an agent on a task and of the reviewer, each with its default text and a Restore
  default button, saved on each change through the settings handler.
- **Limits**: `AgentsSettings` in four cards, "Team run", "Test", "Tasks of a team" and
  "Conversations between agents", each read and saved through a settings handler; a value over
  the bounds, over the operator ceiling or a wrong choice shows the refusal in its field. The
  tasks card holds "After the merge" after the worktrees and, last, the task-notices switch:
  turning it on asks the browser for the notice permission before saving, and a refusal or no
  `Notification` shows the `agents.settings.taskNotices.refused` toast while the switch stays on.
  The last two rows of the tasks card are "Pull requests of a team" (a select: correct and send,
  correct and ask before sending, or only tell) and "Seconds between two looks at a pull request"
  (a number from 15 to 3600); both reach `TaskFlowService.configure` through the settings
  service.
- **View Team** of the orchestration page (`/orchestration/:workspaceId?view=agents.team-at-work`):
  the graph of the team, with one line per agent under it — who works, waits or rests, its task
  (opens the board drawer) and the last activity — read from the conversation and followed by board
  updates. The panel is `agents.team-at-work` (`panels.ts`, order 30), the same graph component.

## Team run screen (`/studio/team-run`)

Mounted by `TeamRunPage` with no guard. `?team=<id>` chooses the team (its root becomes the
orchestrator); without a team the orchestrator is chosen by hand. The workspace the run works in is
asked for and sent when workspaces exist. Run and Stop control the run; the screen follows it by
`HARNESS_PAGE_UPDATES` and shows state, tokens, the delegation tree, each conversation (messages by
role, tool calls and results, delegation and status markers) and the tool calls waiting for a
human with a link to their conversation. The conversation panel
(`DcfHarnessAgentsRunConversationComponent`) also reads a conversation by its `sessionId` and follows
it through the `Session` update item; the agents plugin gives it to the board drawer on the slot
`orchestration.conversation` and to the Workspace conversation window on `workspace.conversation`
(`panels.ts`, listed in `panels` of `AgentsPlugin`). A start wider than
the default answers `401`: the screen
asks for the approval PIN (one call) or the configured credential (kept for that screen only and released
when the screen is destroyed) and starts again. The answer of a run names the team it used (`hierarchyName`).
