# Agents plugin: the agent roster, its settings page, and fields that do something

**Approved**: 2026-12-26 - user: "quando vc acabar, vc vai revisar esse spec e colocar pra implementar"; "Agora é contigo [...] Pode ir paralelizando ela conforme for possível". He did not read the plan as corrected by this review.

> **Reviewed on 2026-12-26** against `8e1737ef`. What changed is in [Review before implementation](#review-before-implementation), at the end. His later decisions of the same day are in "Decided by the owner".

## Problem

Agents can be registered through the server, but nobody can reach the screens, and much of what is registered does nothing.

- **No screen.** `plugins/studio-agents` is already a plugin, but it only announces the names of four screens (`plugins/studio-agents/src/index.ts:85-128`). The application draws no such announcement, and `src/frontend/src/app/AppRoutes.ts` has no `/studio` route. The screens themselves are in `src/ui/harness/studio`, outside the plugin.
- **Fields with no effect.** What was read in the code:

| Registered today | What really happens | Evidence |
| --- | --- | --- |
| provider | ignored: a team run, a workflow block and the test all go to the provider that is active in the application; only the model name changes. The cost is recorded under the provider that was not used | `AgenticRunService.ts:1025` wraps the selector (`BudgetedLlm`), so `AgentLoopService.ts:1708-1714` does not pick a client; `LlmSelector.ts:1391-1402`; `workflow/executor.ts:606-661`; `AgentProfileService.ts:655-693` |
| cheaper model, fallback model | stored and copied, never used. `registerAgentPolicy` has no caller outside the tests | `ai/routing/LlmRoutingService.ts:219` |
| published versions | never read: every run uses the draft | `AgenticRunService.ts:557`, `:1365`; `AgentHierarchyService.ts:906`, `:1126-1160`; `AgentProfileService.ts:568-605` |
| tools | chooses what the model is shown; it has to be the rule of the call too | `SystemPromptService.ts:776-789` |
| temperature, max tokens, cost cap | text on the screen, with no field | `harness-agent-editor.component.html`, the three `theme.kv` rows |
| memory scope, tool switches, `{{project}}`, `{{workspace}}`, `{{task}}`, "Reviews to" | drawings: no action, no replacement | same file; `AgentLoopService.ts:1163-1167` appends the persona as it is |

Who pays: whoever registers an agent and trusts what the form says. The source gives no numbers.

When this ships, Settings has an **Agents** section. A person registers an agent there, sees what each field does, tries it, publishes it, and what was published is what runs: in a team, in a workflow, and called by name inside a normal conversation. No field is drawn that nothing reads.

## Shape

It reuses the record, the versions, the hierarchy, the test and the run engine that exist (`src/backend/core/{studio,hierarchy,agentic}`), and the settings components of the core plugin; no second model is written. The rules that change an outcome (what a run receives, what is refused, what counts as a change) run in `AgentProfileService` and in the run engine, reached by Vitest without a screen.

**One owner of the decision.** Today each caller reads the profile its own way. `AgentProfileService.runtimeOf(id)` (door 3) becomes the only place that says what an agent is when it runs. Team run, workflow block, task, test and a call from a conversation ask it, and none reads the row. The conversation of an agent keeps which agent and version it is (door 6), so that every later turn of it asks the same place.

1. a person changes a field in Settings > Agents -> `DcfHarnessAgentsPaneComponent` (new) - hands the change to `AgentsHandler` (new), which extends the settings handler of the core plugin
2. `AgentsHandler` (new) -> `AgentsController` (new) - the routes of `/agents`, moved from the core controller (door 2)
3. `AgentsController` (new) -> `AgentProfileService` (exists) - checks and stores the draft `AgentProfile` (door 1)
4. "Publish" -> `AgentProfileService` (exists) - freezes the draft in an `AgentProfileVersion` (exists)
5. a team run, a workflow, a task or the test starts -> `AgentProfileService` (exists) - `runtimeOf(id)` answers the published version, or the draft when there is none (door 3)
6. `AgenticRunService` (exists) -> `AgentLoopService` (exists) - turns the answer into the options of the turn: text, provider and model, reserves, effort, output limit, tools, skills, approval mode
7. `AgentLoopService` (exists) -> `LlmSelector` (exists) - `clientFor(provider, model)` for this call only
8. out: the answer of the agent, and a cost row with its `agentId`, the provider and the model that answered

A call from a normal conversation (S7) enters at hop 5 by another door:

1. a person writes `@agent:<call name>` in the message, or the model uses `subagent_spawn` with `agent` -> `AgentCallService` (door 7) - finds the agent by its call name
2. `SubagentService` (exists) - opens the delegated conversation, in the folder of the one that called, never wider than it, and marks it with the agent (door 6)
3. `AgentLoopService` (exists) - runs it with `runtimeOf`, as above
4. out: the answer goes back as the result of the tool, and the conversation that called goes on

```mermaid
flowchart LR
    P((person)) -- 1 --> UI[DcfHarnessAgentsPaneComponent]
    UI -- 1 --> H[AgentsHandler]
    H -- 2 --> C[AgentsController]
    C -- 3, 4 --> S[AgentProfileService]
    R[AgenticRunService] -- "5. runtimeOf" --> S
    W[WorkflowService] -- "5. runtimeOf" --> S
    T[TaskRoutingService] --> R
    K[AgentCallService] --> Q[SubagentService]
    Q -- "5. runtimeOf" --> S
    Q -- 6 --> L
    R -- 6 --> L[AgentLoopService]
    L -- "7. clientFor" --> M[LlmSelector]
    L -- 8 --> O[answer and cost row]
```

### The plugin

| Question | Answer |
| --- | --- |
| Evolve, rename or replace | `plugins/studio-agents` is **evolved and renamed** to `plugins/agents`, package `@decaf-ts/harness-agents`, id `agents` (today `studio.agents`, which does not serve as an address `/settings/<id>` nor as the start of a selector). `RENAMED_PLUGINS` (`src/backend/core/config.ts`) gains the old name, so an installation that names it keeps working |
| What it owns | the settings page and every agent screen (`src/ui`), the routes `/agents` and `/agents/settings` (`src/backend`), its settings model, its texts |
| What stays in the core | the record, the versions, `runtimeOf`, the hierarchy, the run engine and the call from a conversation (OD-2) |
| On by default, locked | **both** (OD-3): in `DEFAULT_ENABLED_PLUGINS` and in `LOCKED_PLUGINS` (`src/backend/core/config.ts`), as the chat and the side panel. It shows no switch, and no route, environment value or tool turns it off |
| Turned off | does not happen. An installation that had turned the old plugin off gets it back; with no agent registered, nothing changes for who does not use it |
| The four announcements of today | removed with the old bundle: nothing draws them. `tests/unit/plugins/studio-bundles.test.ts`, `plugins/extensions-marketplace/src/catalog.ts`, `src/shared/constants/plugin-icons.ts`, `src/frontend/src/assets/i18n/{en,pt}.json`, `src/ui/harness/shell/harness-destinations.ts` and `workdocs/plugin-catalog.md` name them and follow; search the old name again in `src`, `plugins`, `tests`, `bin` and `package.json` |

**A trap of the addresses.** `HarnessPlugin` reads `GET /<id>/settings`, here `/agents/settings`. The core `AgentController` has `@Get(":id")` (`agents.controller.ts`) and is mounted before the controllers of the plugins (`src/backend/server/module.ts`, `controllers`), so it would answer "agent `settings` not found". That is why the controller moves to the plugin (door 2), with the fixed addresses written before `:id`.

**A trap of the names.** The service key `harness-agents` is already the loop of the turns (`src/backend/core/agent/AgentLoopService.ts:470`). The services of the plugin take longer keys, as `harness-agents-settings`.

### Models

| Model | Kind | Place | Note |
| --- | --- | --- | --- |
| `AgentsSettings` (new) | the **one settings model** of the plugin | `plugins/agents/src/shared/models/AgentsSettings.ts`, table `harness_agents_settings` | limits of a team run and of the test; each has a reader today, reachable only by environment variables |
| `AgentProfile` (exists) | list of records, one row for each agent | moves from `src/backend/core/studio/models.ts` to `src/shared/agents/`, as `SkillSettings` is in `src/shared/settings/` | the one definition, stored and drawn. The copies of its fields in `core/studio/types.ts` and `src/ui/harness/api/types.ts` go away |
| `AgentProfileVersion` (exists) | list of records, never changed | stays in `src/backend/core/studio/models.ts` | the screen sees a view type of `src/shared/agents/` |
| `AgentHierarchy`, `AgentHierarchyNode` (exist) | lists of records | stay in `src/backend/core/hierarchy/models.ts` | the teams (OD-1) |

### Field table

"Reference" is the reference roster, whose contract is written here in full; "ours" is what the repository has. The last column is the number of the criterion that proves the effect.

**In**

| Field | Type and limits | Origin | Who reads it, and the effect | Today in our repository | Criterion |
| --- | --- | --- | --- | --- | --- |
| `name` | text, required, 1 to 160 | both | list, title of the conversation of the run, roster given to the agent that delegates | works (`AgenticRunService.ts:218-248`) | 24, 40 |
| `role` | one line, up to 80, default empty | reference | line under the name in the list; roster of the agent that delegates | missing | 24, 5 |
| `description` | one line, up to 160 | both; here the limit was 20,000 | roster of the agent that delegates (`composeSystemPrompt`, `AgentDelegateTool`); list; search | works; longer texts stored before stay until the field is edited | 5, 18 |
| `department` | one line, up to 40, empty is none | reference | list: groups and search | missing | 25 |
| `avatar`, **hidden** | an object, optional; always empty in this plan, with its shape given by `TICKET-26-12-2026-13` | reference | nobody yet: the one exception to the rule of the readers, by the word of the owner. No screen draws it, and the initials show in its place | missing | 26, 49 |
| `persona` | text up to 50,000 | both (here 20,000) | first part of the system text, in runs, workflow blocks and test | works in the run; the test and the workflow send only it | 5 |
| `memory`, shown as "Notes" | text up to 20,000 | ours | system text, after the persona, under `Memory:` | works in the run only | 5 |
| `handoff` | text up to 20,000 | ours | system text, after the notes, under `Handoff:`: what the agent must give back | works in the run only | 5 |
| `replyStyle` | none or `conversational` | reference | system text: adds the paragraph below | missing | 6 |
| `provider`, `model` | texts up to 120 and 200; both or neither; empty is "the default of the application", decided when the run starts | both; the empty pair is of the reference | `LlmSelector.clientFor` | provider ignored; an empty model is frozen at creation (`AgentProfileService.ts:776-791`) | 1, 2 |
| `reasoningEffort` | one of the levels the model announces; empty is automatic; up to 64, no space | reference | `AgentTurnOptions.reasoningEffort` (`AgentLoopService.ts:148`, `:924`) | the option exists; no run fills it | 7 |
| `maxTokens` | whole number, 1 to the ceiling of the server; empty is the limit of the plugin | both: stored with no reader in the reference, only drawn here | output limit of each call of the run and of the test | missing; `settings.maxTokens` is drawn, never read | 8 |
| `cheapProvider`, `cheapModel` | pair, both or neither | ours (only the model) | first reserve when the model fails (OD-6) | stored, unread | 3, 4 |
| `fallbackProvider`, `fallbackModel` | pair, both or neither | both; unused also in the reference | second reserve | stored without the provider, unread | 3, 4 |
| `toolsMode` | `all`, `except`, `only` | reference: "inherit" or two lists, allow and deny | which tools the turn offers and accepts | missing: an empty list means **no tools** here and **every tool** in the reference (door 4) | 9, 10, 17 |
| `tools` | up to 500 names | both | the names of `except` or of `only` | works as `only` for what is shown | 9, 10, 51 |
| `skills` | up to 200 names; empty is all | reference, where nothing used it | catalogue of skills of the conversation of the run (`SkillCatalogPublisher`), and the `skill` tool refuses the others | missing | 11 |
| `approvalMode` | none, `agent`, `edits`, `auto`, `full` | reference (`ask`, `edits`, `full`) | `PermissionPresetService.select` on the conversation of the run, before its first turn; a child is never wider than its parent (`PermissionPresetService.effective`) | missing | 12, 13, 50 |
| `useMemory` | yes or no, default yes | reference, where nothing used it | the memory plugin adds nothing to the text and offers no memory tool | missing; the memory plugin serves every conversation (`plugins/memory/src/backend/bundle.ts:270-330`) | 14 |
| `projectInstructions` | yes or no, default yes | reference ("Inject AGENTS.md"), where nothing used it | the turn leaves out the instruction files (`src/backend/core/context/wiring.ts:141-146`) | missing; waits for `BUG-26-12-2026-05` | 48 |
| published versions | revision, date, frozen content | ours | `runtimeOf`: what runs | stored, never read | 15, 16 |
| place in a team | tree with a name, a root, a depth, a limit, and for each place a label and instructions | ours | which agents it may call in a team run (`AgentHierarchyService`, `AgenticRunService.ts:541-556`) | works through the API; the screen has no address | 45 to 47, 54 |

Text of `conversational`, added after the persona: "Reply style: conversational. Talk like a person in a chat. Keep replies short unless the person asks for detail. Use plain text with no headings, bullet lists, tables or bold unless the person asks for them or the content truly needs them; code always goes in a fenced code block. When it helps, end with one brief follow-up question. Match the person's language."

**Settings of the plugin** (`AgentsSettings`), read by `AgenticRunService` and `AgentProfileService` when the plugin gives them. Until the row exists, the values of today hold.

| Field | Limits, default | Reader | Criterion |
| --- | --- | --- | --- |
| `maxDepth` | 1 to 3, 1 | `AgenticRunService.initialize` (`:441-468`), which nobody calls today | 21 |
| `maxChildren` | 1 to 12, 6 | same | 21 |
| `maxSteps` | 1 to 8, 4 | same | 21 |
| `maxTokens` | 1,000 to 100,000, 24,000 | same | 21 |
| `maxOutputTokens` | 1 to 4,096, 1,024 | same method, which gains it | 8, 21 |
| `testCalls` | 1 to 300 each minute for an agent, 30 | `configureTestBenchLimits` (`AgentProfileService.ts:254`), which nobody calls today | 22 |
| `testSpend` | 0.01 to 100 each minute for an agent, 5 | same | 22 |

The upper limits are those of the environment variables of today (`HARNESS__AGENTIC__MAX_*`), which stay as the ceiling of the operator.

**Out**, because nothing reads them now and this plan gives no reader. Those marked (A) are in the analysis of the orchestration of agents, of 2026-12-26, in `workdocs/ai/analisys`.

| Field | Origin | Reason |
| --- | --- | --- |
| monthly budget and spent (A) | reference | the server has budgets for the company and for a project only, and they only show a state: nothing stops a run (`src/backend/server/services/BudgetService.ts:90-100`, `:166-235`). Without the automatic pause, which was left out, a budget for each agent would be a number on a screen. The spend of each agent is already in the cost rows, by `agentId` |
| cost cap (A) | ours, drawn only | same: needs a stop by money. The run has a stop by tokens, which works |
| status, pause reason, error reason, last heartbeat, runtime configuration (A) | reference | no engine changes them; decided to stay out |
| temperature | ours, drawn only | the request has the field (`LlmService.ts:179`), but no option of the turn carries it. Enters when somebody needs it |
| `{{project}}`, `{{workspace}}`, `{{task}}` in the persona | ours, drawn only | a task already sends its title, project and description in the message (`TaskRoutingService.ts:595-607`); a second way would say the same |
| folder of instructions, entry file | reference, unused there too | the persona holds the text; a path of the server read at each run opens access to files for no gain |
| link of an agent to a workspace, with its contract file | reference | nothing in our runs reads it |
| title | reference | drawn only, and says the same as `role` |
| capabilities | reference, out of its form too | `description` is what the other agents read |
| icon, accent colour | reference, legacy | the avatar takes their place when it comes |
| manager written on the agent | reference, with no reader there | the teams are trees of their own (OD-1); two places would say who calls whom |
| voice | reference | our voice plugin only listens; nothing here speaks |
| notifications | reference | nothing here raises a desktop notification |
| private | reference, with no control in its form | nothing would show or hide it |
| adapter, its configuration, environment (A) | reference | no code here runs an agent in Claude Code, Codex or opencode: `plugins/runners` has a catalogue, and `RunnerService` a choice that no run reads |
| free `settings` of the row | ours | `maxTokens` moves to its field; `delegates`, `children`, `team` go on being read when no tree is found, as today; the other keys stay stored and are not drawn |

### What the switch of source changes in the row

The tables keep their names, so no row is copied. What an older row lacks is filled where it is read:

- no `toolsMode` -> `only`, so an agent with an empty list keeps having no tools; a **new** agent starts with `all`;
- a cheaper or fallback model with no provider -> the provider of the agent, or the default one;
- `settings.maxTokens`, when it is a whole number -> `maxTokens`; everything else, the default of the table.

An older **version** is read by the same rule, and "has changes to publish" compares the two contents after it, never the stored hash: otherwise every published agent would look changed after the update.

```mermaid
stateDiagram-v2
    [*] --> Draft : created
    Draft --> Published : publish
    Published --> Changed : a field that runs is edited
    Changed --> Published : publish
    Changed --> Published : restore the published version
    Draft --> [*] : deleted
    Published --> [*] : deleted
    Changed --> [*] : deleted
```

Draft runs with the draft. Published and Changed run with the published version.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "published" meant nothing for a run; now it is what runs. `AgenticRunService`, `AgentHierarchyService.expand` and `WorkflowService` branch on it |
| domain | the reserves of an agent become real. A reserve today would call `selectProvider` (`AgentLoopService.executeSelection`, `:1802-1813`), which shuts down and restarts the provider **for every conversation**; the call has to use its own client |
| stored data | filled on read, as above; nothing to copy. The row of `AgentsSettings` is created on the first read |
| readers | board page (`src/ui/harness/board`) and team-run page read `GET /agents`; workflow, task, hierarchy and the call from a conversation read the service |
| domain | a delegated conversation gets the workspace of the one that opened it. Today it has none, and its tools use the folder of the server (`SubagentService.ts:311-326`, `AgenticRunService.ts:1103-1113`). One place changes: `SessionLogService.persistSession` |
| domain | the instruction files are read for the folder of each conversation, and no longer once for the server (`context/wiring.ts:141-147`) |

```mermaid
erDiagram
    AgentProfile ||--o{ AgentProfileVersion : "is frozen in"
    AgentHierarchy ||--|{ AgentHierarchyNode : "has"
    AgentHierarchyNode }o--|| AgentProfile : "places"
    Task }o--o| AgentProfile : "is given to"
    CostRow }o--o| AgentProfile : "is spent by"
    Session }o--o| AgentProfile : "is the conversation of"
```

New: `AgentsSettings`, one row; the new fields of `AgentProfile`; `agentProfileId` and `agentRevision` of `Session`. One-way constraints: provider and model stored in pairs (door 1).

### Screens

**The section** `/settings/agents` is a layout (`HarnessLayoutModel`), since it has a list, a form of the selected item and windows. Three tabs, by what the person came to do:

| Tab | Holds | Why apart |
| --- | --- | --- |
| **Agents** | the list on the left, the selected agent on the right | the daily work: one agent at a time |
| **Team** | the trees: who may call whom in each team, and "Run this team" | it is about many agents together, and does not fit beside one form |
| **Limits** | `AgentsSettings` in two cards, "Team run" and "Test" | rules of the machine, touched once; mixed with an agent they would look like fields of it |

**Tab Agents, in text** (a quarter for the list, three quarters for the agent; one column under 640 px):

```
 [ Agents ]  Team   Limits

 Agents                                                          [ + New agent ]
+---------------------+--------------------------------------------------------+
| [ search          ] | (RV) Reviewer            Changes to publish  [Test] [Publish] [...]
|                     |                                                        |
| ENGINEERING         | IDENTITY   name, role, description, department         |
| (RV) Reviewer     o | MODEL      provider, model, effort, output limit       |
| (IM) Implementer    |            If the model fails   None        [ Choose ] |
| NO DEPARTMENT       | INSTRUCTIONS  persona (large text)                     |
| (AR) Architect      |            Notes and handoff    2 texts     [ Edit ]   |
|                     | WHAT IT MAY USE                                        |
|                     |            Tools   Every tool               [ Choose ] |
|                     |            Skills  3 chosen                 [ Choose ] |
|                     |            Approval mode, memory                       |
|                     | BEHAVIOUR  reply style                                 |
+---------------------+--------------------------------------------------------+
```

The form saves each change by itself, as every settings page. A line with a button says **what is chosen now**, and the button opens the window. The menu `[...]` has Versions and, last and apart, Delete.

**Windows.** In a window goes what is a list of its own, is rarely changed, or would push the persona off the screen. What is read at each visit stays in the page.

| Window | Size | Why a window | Leaves by |
| --- | --- | --- | --- |
| New agent: name, role, description | `default` | nothing exists yet to save by itself | Create, Cancel |
| If the model fails: first and second reserve | `default` | two more pairs of provider and model beside the main one confuse which one runs | Save, Cancel |
| Notes and handoff | `large` | two long texts most agents do not have | Save, Cancel |
| Tools | `large` | hundreds of names with a search | Save, Cancel |
| Skills | `large` | same | Save, Cancel |
| Versions: list, content of one, Restore | `large` | history; looked at when something went wrong | Close |
| Test | `large` | an action, with an answer and a cost | Close |
| Delete | the core question | a question | Delete, Cancel |

Not in a window, against the first list of ideas: the **place in the team**, which has its own tab, where the others are seen.

**What each part uses.** Nothing here is a new look.

| Part | Component | Path today |
| --- | --- | --- |
| tabs | `DcfHarnessSettingsTabsComponent` | `plugins/core/src/ui/components/settings/tabs` |
| cards of fields, tab Limits | `DcfHarnessSettingsGroupComponent` with a `HarnessSettingsHandler` | `.../settings/group`, `plugins/core/src/ui/handlers/settings.handler.ts` |
| rows, card, long lists, empty | `...SettingsItemComponent`, `...CardComponent`, `...RowsComponent`, `...EmptyComponent` | `.../settings/{item,card,rows,empty}` |
| list on the left with keyboard | the way of `DcfHarnessProvidersListComponent` | `plugins/providers/src/ui/components/list` |
| windows | `DcfHarnessModalComponent` (AD-018, AD-069) | `src/ui/harness/modal/harness-modal` |
| delete | `DcfHarnessSettingsDeleteDialogComponent` | `.../settings/delete-dialog` |
| closing with changes not saved | `presentModalConfirm` of the library (AD-069) | `@decaf-ts/for-angular` |
| menu, selector with search | `DcfHarnessMenuComponent` | `plugins/core/src/ui/components/menu` |
| what changed in a version | `DcfHarnessGitArtifactDiffComponent`, the inline text diff the chat and git draw (its inputs for a text that is not a file: not verified) | `plugins/core/src/ui/components/artifact-diff` |

New components, one for each part the four searches of the skill did not find; the owner is told their names before they are written: `list`, `pane`, `route` (provider and model together, used by the page and by the reserves), `picker` (search and ticks, used by tools and skills), `reserves`, `notes`, `versions`, `bench`, `create`, `tree` and `run`.

**States.** Loading and failure of the list are drawn by the card, with Retry. Empty: "No agents yet" with the way to create one; a search with no result says so and keeps the search. No provider configured: the row of the model says it and links to Settings > AI providers. A provider or model that no longer exists stays selected and is marked. A save that failed shows over the page with Retry, and what was typed stays. Leaving the page with a save on its way does not lose it (the queue of the core).

**Accessibility.** The list is a set of tabs moved by the arrows, with one stop of Tab; the state "Changes to publish" is text, not only colour; every field and button of a row is named with the agent or the field; after a delete the focus goes to the next agent; contrast 4.5:1 in light and dark, faded text included.

**Texts.** Every text in `plugins/agents/src/ui/i18n/{en,pt}.json`, under `agents.*`; the texts `harness.studio.*` in use leave the application with their screens. The words that carry the meaning:

| Key | en | pt |
| --- | --- | --- |
| `agents.title` | Agents | Agentes |
| `agents.tabs.agents` / `team` / `limits` | Agents / Team / Limits | Agentes / Time / Limites |
| `agents.new` | New agent | Novo agente |
| `agents.empty` | No agents yet | Nenhum agente ainda |
| `agents.state.draft` | Not published: runs use what is on the screen | Não publicado: as execuções usam o que está na tela |
| `agents.state.changed` | Changes to publish: runs still use version {{n}} | Mudanças a publicar: as execuções ainda usam a versão {{n}} |
| `agents.state.published` | Version {{n}} is in use | A versão {{n}} está em uso |
| `agents.model.default` | Default of the application ({{model}}) | Padrão da aplicação ({{model}}) |
| `agents.tools.all` / `except` / `only` | Every tool / Every tool, except / Only these | Todas / Todas, exceto / Somente estas |
| `agents.reserves` | If the model fails | Se o modelo falhar |
| `agents.bench.cost` | This test calls the model and costs money. It uses no tools. | Este teste chama o modelo e tem custo. Não usa ferramentas. |
| `agents.call.group` | Agents | Agentes |

**Changes by the approved drawing (2026-12-27).** The owner approved a drawing of the screens
(`workdocs/ai/specs/features/agents-plugin/design/SPEC.md`, `agents.html` and its pictures) and
it replaced the sketches above where they differ:

- **Kit first, tokens only**: every control is a `for-angular` or core-plugin component; CSS only
  by token, in the `theme.ts` of each component. The menu of core keeps its right edge on its
  trigger on the right half and opens 4 px below it (the fixed marker now corrects for a
  transformed ancestor).
- **Shared text editor**: `ngx-decaf-harness-text-editor` (core plugin) is the CodeMirror editor of
  the Files tab, moved out of it, with Edit/Preview for Markdown. The files editor uses it with its
  behaviour unchanged; the agents screens use it for Instructions, Notes, Handoff and the team
  place instructions. It stays a form field (label tied to the content, error with
  `aria-invalid`/`aria-describedby`, focus, Tab leaves, Esc closes a window).
- **Tab Agents**: the list shows initials, name and state with a dot and its words (no role, no
  badge), department headings as typed; the pane has no cards inside the frame, header with its
  notices under it, then Instructions first, Model, What it may use and Identity, in the order
  of the drawing; empty, loading and failure use the whole frame; select fields whose empty
  value is an option hide the clear X.
- **Windows**: New agent, "If the model fails", Notes and handoff, Tools, Skills, Versions
  (`xlarge`, two columns that scroll alone) and Test follow the drawing's sizes, footers and focus;
  Tools and Skills have the tick at the right edge in a fixed-height list and "Every tool" hides
  the list and the search.
- **Tab Teams**: same skeleton as Agents — heading (Run without a team, New team), list, team pane
  and the New team window. One editable graph (the resolved second graph is gone), the chosen
  place under it with its facts from `resolveHierarchy`, its name and instructions always open, and
  the team details saved by their button. One root service holds the state of list and pane.
- **Tab Limits**: new texts; no required mark on fields whose value always exists.
- **Team run**: one title line drawn by the component, the request card, approvals over a card,
  the empty card before the first run, and the agents by level beside the conversation of the
  chosen one after it; the stream is mentioned only when it fails.
- **Texts**: pt-BR and en follow the words of the drawing (team, agent, main agent, levels,
  instructions, provider); keys no template uses were removed.

### What moves, and from where

> Every path of this table is of the day this was written. Part 4 of the spec `src-ui-move` takes `src/ui/harness/studio` to the `src/ui` of this plugin, which already has its new name by then (slice 2): the screens move once. After it, look for each file there. It is **moved and adapted**, never written again.

| Today | Lines | Target in `plugins/agents/src/ui/` | What is done |
| --- | --- | --- | --- |
| `src/ui/harness/studio/harness-agent-library/` | 259 | `components/list/` | keeps search and states; loses the page, the fixed English messages and the links; gains groups and delete |
| `.../harness-agent-editor/` | 185 | `components/pane/` | keeps the fields that work; the drawings go; saves by itself |
| `.../harness-agent-test-bench/` | 146 | `components/bench/` | same answer view, inside the window; "dry run" goes, since it calls the model |
| `.../agent-hierarchy-graph.ts` | 388 | `helpers/tree.ts` | as it is: only calculates positions |
| `.../harness-agent-hierarchy.page.*` | 1,167 and 972 | `components/tree/` | split and adapted to the tab Team; keeps what it does today |
| `.../harness-agentic-run.page.*`, `harness-agentic-model.ts` | 663, 294, 280 | `components/run/`, `helpers/run.ts` | moved, and gets its address back (OD-5) |
| `.../harness-agentic-sse.ts` | 128 | none | already deleted by step 4 of the spec `connections`; the screen follows the run by `HARNESS_PAGE_UPDATES` |
| `.../theme.ts` | 485 | the `theme.ts` of each component | split |
| the specs and stories beside them | | beside the new files | follow the component; no expectation loosened without the behaviour that changed |
| methods and types of agents in `src/ui/harness/api/{harness-api.service,types}.ts` | | `transport/`, `src/shared/agents/` | the board page still reads the list: it takes it from the shared type |
| exports in `src/ui/harness/public-api.ts:401-427`; `workflow/i18n.spec.ts:5` | | - | leave with the move |
| `plugins/studio-agents/src/{index,contracts}.ts` | 190 | `plugins/agents/src/backend/bundle.ts`, `plugins/agents/src/index.ts` | replaced by the layout of `plugins/dummy` |
| `src/backend/server/controllers/agents.controller.ts` | 147 | `plugins/agents/src/backend/agents.controller.ts` | moved (door 2) |

Stay in the core, with who proves it (OD-2): `core/studio` (used by `AgenticRunService.ts:5-7`, `WorkflowService.ts:1319-1340`, `AgentHierarchyService.ts`, `module.ts:153-156` and `:410`, `bootstrap.ts:43`); `core/hierarchy` (`AgenticRunService.ts:7-8`, `module.ts:246`, `bootstrap.ts:44`); `core/agentic` (`module.ts:411`, `server/live/streams.ts:85-91`, `agentic.controller.ts`, `bootstrap.ts:45`).

**Drawings that go away**: the four memory chips, the tool switches, the three variable chips, the rows of temperature, max tokens and cost cap, the row "Reviews to", the pill "dry run", and provider, model and tools typed as free text.

### Conformance with the rules of the repository

| Norm | Source | How this plugin meets it |
| --- | --- | --- |
| layout copied from `plugins/dummy`; `shared`, `backend`, `ui`; `ui` never imports `backend` | `harness-plugin` 1, 2 | `plugins/agents` starts from it, form B; `reference` removed |
| one class that extends `HarnessPlugin`, light `ui/shell`, `npm run plugin-list` | `harness-plugin`, `harness-settings` 2 | `AgentsPlugin` in `plugins/agents/src/ui/plugin.ts`, with `@panel` (`agents.settings`), `layout`, `texts` and `settings` (for the tab Limits) |
| decorators for each kind of file | `references/decorators.md` | layouts with `@uislot` only; models with `@table`, `@uimodel`; components with `@Dynamic`; handlers with none |
| positions with the six names; tabs outside the cards; title over its card | `harness-settings` 1 | `top`, `left`, `main` and so on; no `heading` or `detail` |
| one settings model; a list is its own model | `references/model.md`, `persistence.md` | `AgentsSettings`; `AgentProfile` and `AgentProfileVersion` are lists |
| state only through the persistence; no generated route around the service | `persistence.md` | already closed in `module.ts:308-311`; `expose("never")` for `AgentsSettings` |
| each change saved by the queue of the core; a window that edits a record keeps Save and Cancel | `references/saving.md` | the page and the windows as said above |
| settings routes that outlive the switch | `references/saving.md` | not needed: the plugin is locked on. Plain `register`, as the side panel |
| names: class `DcfHarnessAgents<Part>Component`, selector `ngx-decaf-harness-agents-<part>`, folders with no repeated name | `harness-ui-components` | as in the list of new components |
| one menu; windows in the harness modal; yes or no in the library or in the core question | `menus-and-dialogs.md`, AD-018, AD-069 | table above |
| transport behind a token; no request in a component | `transport.md` | `AGENTS_TRANSPORT`, used only by the handlers |
| texts in both languages | `RULES.texts` of the structure test | table above |
| what arrives by itself comes from the one entry; no constructor for a plugin with nothing special | `references/updates.md` | the page receives nothing by itself, so it opens nothing; no constructor. The run is an item of the updates entry, by the spec `connections` |
| structure tests, a new plugin starts at zero | `plugin-structure`, `settings-layouts` | no row in the table of pending work |
| `PARITY.md`, module map of `AGENTS.md`, `DESIGN.md` updated | root `AGENTS.md` | in the slice that changes each |

**Where a norm does not fit**, nothing is bent; the owner decided: a plugin "owns its whole capability", but the core uses the agents, so the record stays there (OD-2). One case to check in the review: `settings-screen-rules.ts`, whose list of allowed elements has no modal and no tick box, is applied today only to `plugins/dummy` (checked again on 2026-12-26: `tests/unit/structure/dummy-reference.test.ts`); Skills, Commands and Providers use the modal in their pages. If the rule is extended before this is built, the windows need a component of the core.

### Preconditions

- The review of step 4 of `workdocs/ai/specs/features/connections/plan.md` approves its last fix, before slices 1c and B11: they change the same file.
- The server half of `conversation-menu` is committed and approved, before slices 1c, 2, B05 and B11: it changes the log, the tool registry, the module and the base bundle.
- Part 4 of `src-ui-move` is approved, before slices 3, 4, 5 and 7b.
- `BUG-26-12-2026-11` (slice B11) before slices 5 and 7a; `BUG-26-12-2026-05` (slice B05) before slice 6. On 2026-12-26 both were still in the code.

### Phases

Each slice is delivered and tested alone, and leaves the application working. One prompt each, `IMPLEMENTER-PROMPT-<slice>.md`.

| Slice | Criteria | Delivers | Owns | Waits for | May run beside | Score |
| --- | --- | --- | --- | --- | --- | --- |
| 1a | S1: 2, 5, 6, 13, 15 to 20, 49, 50 | the record, its versions, `runtimeOf`, the test with the provider of the agent | `src/shared/agents`, `src/backend/core/studio`, `src/backend/server/controllers/agents.controller.ts` | nothing | everything in the queue; 1b | 7 |
| 1b | S1: 3, 4, 7, 8 | reserves with a client of their own, output limit of a turn | `src/backend/core/agent/AgentLoopService.ts`, `src/backend/core/ai/routing` | nothing | everything in the queue; 1a | 7 |
| B05 | S8: 62 | instructions of the folder of each conversation | `src/backend/core/context`, `prompt/SystemPromptService.ts`, `info/SessionInfoService.ts`, a few lines of `base.bundle.ts` | server of `conversation-menu` | 1a, 1b, B11, `connections` 5 and 6, `src-ui-move` | 6 |
| B11 | S8: 61 | a run and a delegated conversation work in the folder of their workspace | `SessionLogService.persistSession`, `AgenticRunService.start` | server of `conversation-menu`, step 4 of `connections` | 1a, 1b, B05, `connections` 5, `src-ui-move` | 4 |
| 1c | S1: 1, 9 to 12, 14, 51, 63 | the callers use `runtimeOf`; tools, skills, mode and memory hold | `AgenticRunService`, `workflow`, `hierarchy`, `tools/ToolRegistry.ts`, `skills`, `plugins/memory/src/backend`, the fields of `Session` | 1a, 1b, B11 | B05, 2, `connections` 5 and 6, `src-ui-move` | 8 |
| 2 | S2: 21 to 23 (server) | the plugin renamed, locked on, its routes and settings | `plugins/studio-agents` to `plugins/agents`, `config.ts`, `module.ts`, `package.json` | 1a, server of `conversation-menu`, step 5 of `connections`; meant to come **before** part 4 of `src-ui-move`, so that the screens move once | 1c, B05, `src-ui-move` 1 and 2; not 3 nor 4 | 6 |
| 6 | S6: 48 | the switch of the project instructions | `context/wiring.ts`, one option of the turn | 1c, B05 | 2, 7a | 3 |
| 7a | S7: 52, 53, 55 to 57 | an agent called from a conversation: server | `src/backend/core/subagent`, `tools/builtin/subagent.*`, new `studio/AgentCallService.ts` | 1c, B11 | 2, 6, 3 to 5 | 7 |
| 3 | S2: 21, 22 (screen); S3: 24 to 35 | tabs Agents and Limits | `plugins/agents/src/ui` | 2 and the install after it, `src-ui-move` part 4 | 6, 7a, 7b | 8 |
| 4 | S4: 36 to 44 | the windows, the test included | `plugins/agents/src/ui` | 3 | 6, 7a, 7b | 7 |
| 5 | S5: 45 to 47, 54 | the teams and the team run, with its address | `plugins/agents/src/ui`, `src/frontend` (one route) | 4, 1c, B11 | 7a, 7b | 8 |
| 7b | S7: 58 to 60 | the agents in the `@` menu of the message box. The last to be delivered | `plugins/chat/src/ui` | 7a, `src-ui-move` part 4; no slice of `split-view` at work | 4, 5 | 6 |

3, 4 and 5 write the same files (`public-api.ts`, the layout, the texts): one after the other. "Beside" means other files in the same tree: each commits only its own paths. Part 3 of `src-ui-move` asks for the tree alone: no slice runs with it.

### Skills to load

Implementer and reviewer, in this order. The first nine are in `workdocs/ai/skills/`, the others are global.

| Skill | Why |
| --- | --- |
| `harness-plugin`, with `references/{decorators,persistence,feature-end-to-end,updates,porting}.md` | the plugin, its models, its routes and what is ported |
| `harness-settings`, with its four references | the page with tabs, the settings model, saving |
| `harness-ui-components`, with its three references | reuse before creating; windows, menus, transport |
| `decaf-angular` | the entry to the library |
| `decaf-angular-renderer` | the form drawn from `AgentProfile`, and its handlers |
| `decaf-angular-component` | files, `theme.ts`, `@Dynamic` |
| `decaf-angular-styling` | tokens, dark mode, contrast |
| `decaf-angular-testing` | the specs |
| `decaf-code-smells` (reviewer) | templates and class strings |
| `security-check` | approval mode, tool list, routes that write, call from a conversation |
| `accessibility-audit` | keyboard, names, contrast |
| `vitest` | the tests of the server |
| `spec-lean` | how this folder is used |

## Surface

The call from a conversation adds no route: the message goes by `POST /sessions/:id/messages`, and the names of the `@` menu come from `GET /agents`.

Under `/agents`. A remote device keeps what the one list of `src/shared/remote/device-routes.ts` already gives it on these addresses; the routes added here (`tools`, `settings`, `restore`) stay out of the list, so they are refused to it, until who owns that list says otherwise. Every route goes through `RemoteMethodGuard`: with a token configured it is asked; without one, only this computer.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /agents` | - | list of `AgentProfileView`, with `state` (`draft`, `changed`, `published`) and `callName` | `200`, `401` | guard; the rest `401` |
| `POST /agents` | fields of the table; `name` required | `AgentProfileView`, with `callName` | `201`, `400`, `401`, `403` | guard; the rest `401`; a wider mode without the check `401`; a mode over the ceiling of a device `403` |
| `GET /agents/:id` | - | `AgentProfileView` | `200`, `401`, `404` | guard; the rest `401` |
| `PATCH /agents/:id` | only the fields that changed | `AgentProfileView` | `200`, `400`, `401`, `403`, `404` | same as `POST` |
| `DELETE /agents/:id` | - | `{ id, removed: true }` | `200`, `401`, `404`, `409` | guard; the rest `401` |
| `POST /agents/:id/publish` | - | version | `201`, `401`, `404`, `409`, `422` | guard; the rest `401` |
| `GET /agents/:id/versions`, `GET /agents/:id/versions/:revision` | - | versions, newest first; one | `200`, `401`, `404` | guard; the rest `401` |
| `POST /agents/:id/versions/:revision/restore` | - | `AgentProfileView` | `201`, `401`, `403`, `404` | same as `POST` |
| `POST /agents/:id/test` | `input` | `output`, `provider`, `model`, tokens, `totalCost`, `currency` | `201`, `400`, `401`, `404`, `429`, `502` | guard; the rest `401` |
| `GET /agents/tools` | - | `[{ name, description }]`, without the tools of delegation | `200`, `401` | guard; the rest `401` |
| `GET /agents/settings`, `PUT /agents/settings` | fields of `AgentsSettings` | the settings | `200`, `400`, `401` | guard; the rest `401` |

`/agents/runs*` and `/hierarchies*` keep their addresses and answers. The names of the skills come from `GET /skills`, the providers and models from `GET /ai/providers`, which exist.

## Landing

Each slice writes its doors in `workdocs/ai/specs/STATE.md`, with the next free number, in its last commit: 1, 3, 5 and 6 (field names) by 1a and 1c, 4 by 1c, 2 by 2, 7 by 7a.

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. what is stored of an agent | table `harness_agent_profiles`; new fields `role`, `department`, `avatar` (kept empty), `replyStyle`, `reasoningEffort`, `maxTokens`, `cheapProvider`, `fallbackProvider`, `toolsMode`, `skills`, `approvalMode`, `useMemory`, `projectInstructions`; provider and model both or neither, in the three pairs | a second model for the new roster - two definitions of the same agent, which the rules of the repository call a defect |
| 2. the plugin and who answers `/agents` | package `@decaf-ts/harness-agents`, id `agents`, old name in `RENAMED_PLUGINS`; `AgentsController` in the plugin, with `settings` and `tools` before `:id` | leave the controller in the core - it is mounted first, and its `:id` answers `/agents/settings` |
| 3. what an agent is when it runs | `AgentProfileService.runtimeOf(id): Promise<AgentRuntime>`: published version, or the draft when there is none; `{ agentId, revision?, systemPrompt, route, reserves, effort?, maxTokens?, toolsMode, tools, skills, approvalMode?, useMemory, projectInstructions }` | each caller reads the row - it is how provider, reserves and versions came to have no effect |
| 4. the meaning of the tools | `toolsMode: "all" \| "except" \| "only"` with one list `tools`; a row without it reads `only` | "empty is every tool", as in the reference - an agent that has no tools today would have all of them, with no one asking |
| 5. the approval mode of an agent | `approvalMode?: "agent" \| "edits" \| "auto" \| "full"` (AD-002); absent follows the default | the three modes of the reference - its "ask" was read-only, another thing from our `agent`, which asks before each change |
| 6. whose conversation it is | `Session.agentProfileId?: string` and `Session.agentRevision?: number` (absent is the draft), written when the conversation is created and never changed; a turn that says nothing of its own takes text, model, tools, skills, mode and limits from `runtimeOf(agentProfileId, agentRevision)` | options given by the caller of each turn - a conversation is continued by many (a message, a goal, a schedule, a restart), and each would have to repeat them |
| 7. how an agent is called by name | text `@agent:<call name>` in a message, and the optional argument `agent` of the tool that exists, `subagent_spawn`. Call name: the name in small letters without accents, every other run of characters turned into one `-`; empty gives `agent`; when two are equal, the older keeps it and the others get `-` and the first four characters of their id | a tool of its own - two ways to delegate, with two sets of rules; `@<name>` without the prefix - it is already how a file is mentioned |

- Nothing else in this change is hard to reverse

## Criteria

### S1: what is registered takes effect (P1)

The server answers with what the agent says. No screen changes.

**Acceptance Criteria**

1. WHEN an agent with a provider and a model runs in a team run, in a workflow block or in the test THEN the system SHALL send the call to that provider and that model, and SHALL record the cost under them
   - application on provider A, agent on B → B receives it, A receives nothing; the orchestrator on A and its child on B → each one its own
2. WHEN an agent has neither provider nor model THEN the system SHALL use the default of the application at the moment the run starts
   - default changed between two runs → the second uses the new one; only one of the two sent → `400`
3. IF the call to the model fails THEN the system SHALL try the first reserve and then the second, once each, skip one equal to a model already tried, and record the exchange in the conversation
   - the failure is a cancellation by the person → no reserve is tried
4. WHILE an agent uses its own provider or a reserve the system SHALL keep the provider of every other conversation
   - a conversation on A with a turn running, the agent falls to B → the turn ends on A, and `GET /ai/providers` still says A is active
5. The system SHALL build one same system text for run, workflow block and test, in this order: persona, reply style, instructions of the place in the team, notes, handoff; and the roster given to an agent that delegates SHALL have name, role and description of each one it may call
6. WHERE the reply style is conversational the system SHALL add the text of the field table, and nothing otherwise
7. WHEN an agent has an effort THEN the system SHALL send it in each call; an empty one SHALL send none
8. WHEN an agent has an output limit THEN the system SHALL send in each call the smallest between it and the ceiling of the server; without it, `maxOutputTokens` of the settings
   - agent 3,000, ceiling 4,096, settings 1,024 → 3,000; agent 9,000 → 4,096; the run asked for 500 → 500
9. The system SHALL offer to the model every registered tool with `all`, every one but the listed with `except`, and the listed ones with `only`, without the tools of delegation, except the one of the run itself
10. IF the model calls a tool that was not offered to that turn THEN the system SHALL refuse the call, run nothing and tell the model
    - by the second name (alias) of the tool → refused too; an ordinary conversation, with no list → unchanged
11. WHERE an agent has skills chosen the system SHALL show it only those in the catalogue, SHALL offer it the `skill` tool, and SHALL refuse to load another
    - a chosen skill that no longer exists → left out, and the run goes on
12. WHEN an agent with an approval mode runs THEN the system SHALL apply that mode to its conversation before the first turn; a child SHALL never be wider than who called it
    - orchestrator `edits`, child `full` → the child works as `edits`; orchestrator `full`, child `agent` → the child asks
13. IF a mode wider than the default of the server is created, edited, or restored from a version, without passing the check of a human approval, THEN the system SHALL answer `401`, as `ApprovalAccessService.verify` does, and store nothing
50. IF a remote device creates, edits or restores an agent with a mode over the ceiling of a device THEN the system SHALL answer `403` and store nothing, whatever the check of the approval says
    - the most a device may use → stored; the mode above it → `403`
51. WHEN another turn of the conversation of an agent starts, whoever starts it (a message of a person, a goal, a schedule, a restart, the agent that delegated), THEN the system SHALL run it with the same agent, version, tools, skills, mode and limits
    - an agent with `only: ["fs_read"]`, continued by a message → the turn offers and accepts only `fs_read`; agent deleted meanwhile → the turn is refused with a message that names the reason, and nothing runs
63. IF an agent has a chosen list of tools or of skills and its model is of a program installed on this computer, which works with its own tools, THEN the system SHALL refuse the turn, say why and start nothing; as a reserve, that model SHALL be skipped and the skip recorded
    - every tool and every skill → it runs, in the mode of the agent
14. WHERE memory is off for the agent the system SHALL add no memory to its text and offer it no memory tool, with the memory plugin on
15. WHEN an agent has a published version THEN every run SHALL use that version, also with a draft edited later; WHEN it has none, the draft
    - published "A", draft edited to "B", run → "A"; publish, run → "B"; a run that already started → does not change midway
16. IF nothing that runs changed since the last version THEN publish SHALL answer `409` and create no version
    - version stored before this change, row untouched → not changed, `409`; only the department edited → not changed
17. WHEN a row stored before this change is read THEN the system SHALL fill it by the rules of "What the switch of source changes in the row", and a run of it SHALL have the same tools as before
    - list empty → no tools; list `["fs_read"]` → only it
18. IF a field is unknown, has another type or passes its limit THEN the system SHALL answer `400` naming the field, and SHALL store nothing
    - description of 161 characters or with a line break → `400`; an older description of 5,000 and an edit of the name → `200`
19. WHEN two edits of different fields of one agent arrive together THEN the system SHALL keep both
20. IF a deleted agent is in a team THEN the system SHALL answer `409` with the names of the teams; WHEN it is not THEN it SHALL delete the agent and its versions

### S2: the plugin and its limits (P1)

**Acceptance Criteria**

21. WHEN a person changes a limit of the team run in the tab Limits THEN the next run SHALL obey it without a restart; IF it passes the ceiling of the server THEN the field SHALL show the refusal and nothing SHALL be stored
    - `maxChildren` 1 and an orchestrator that calls two → the second call is refused by the limit
22. WHEN a person changes the limits of the test THEN the next test SHALL obey them; past them, `429`
23. The system SHALL load `@decaf-ts/harness-agents` on every start, and nothing SHALL turn it off or remove it: not `PLUGINS__DISABLED__N`, an explicit list at the start, the routes, the stored state nor the `harness_plugins` tool; the section SHALL show no switch. WHEN the old name `@decaf-ts/harness-studio-agents` is in a list THEN the system SHALL read it as the new one
    - `PLUGINS__DISABLED__0` with the old name, or with the new one → loaded, and `GET /agents` answers `200`

### S3: list and form (P1)

**Acceptance Criteria**

24. WHEN a person opens Settings > Agents THEN the system SHALL show the list with initials, name, role and state of each agent, and open the first one
25. The list SHALL group by department in alphabetical order, with those that have none last, and by name inside each; the search SHALL look at name, role, description and department
26. The system SHALL draw the initials of the name of each agent in the list, in the form, in the team tree and in the team run
    - "Code Reviewer" → CR; "Reviewer" → RE
49. WHILE the avatar has no feature the form SHALL not show the field, and a request that sends `avatar` SHALL answer `400` as an unknown field
27. WHEN a person uses "New agent", fills the name and uses Create THEN the agent SHALL be created with every tool and the default model, be selected in the list, and the focus SHALL be in the persona
    - empty name → the window stays open with the error in the field
28. WHEN a person changes a field THEN the system SHALL save it alone, a choice at once and a text when the field is left or on Enter; IF it fails THEN what was typed SHALL stay, with Retry
29. WHEN a person goes to another agent with a save on its way THEN that save SHALL land in the agent it was made for
30. WHEN a person chooses a provider THEN the models SHALL be those of that provider and the model SHALL wait for the choice, with nothing saved until the pair is complete; the efforts SHALL be those of the chosen model
    - a stored model the provider no longer has → shown, selected and marked as missing
31. IF no provider is configured THEN the row of the model SHALL say so and link to Settings > AI providers
32. The form SHALL say in words which version runs, by the three texts of the table; WHEN a person uses Publish THEN it SHALL change to the new version; the button SHALL be off when there is nothing to publish, and the refusal of an empty persona SHALL show in that field
33. WHEN a person uses Delete THEN the system SHALL ask, naming the agent and saying that its versions go too; after it, the focus SHALL go to the next agent; IF it is in a team THEN the question SHALL say in which and not delete
34. The section SHALL show loading, failure with Retry, no agents, and no result for the search, each with its own text
35. The section SHALL work by keyboard alone, at 390 px and at 1440 px, in light and dark, in English and Portuguese, with no control that does nothing

### S4: windows (P1)

**Acceptance Criteria**

36. WHEN a person opens Tools THEN the window SHALL show the three ways and the list of registered tools with a search; Save SHALL store the way and the list, and the row SHALL say what is chosen
    - "Only these" with none → allowed, and the row says "No tools"; a stored tool that no longer exists → listed, marked, and may be taken out
37. WHEN a person opens Skills THEN the window SHALL show the skills of the catalogue with their descriptions; none chosen SHALL read "Every skill"
38. WHEN a person opens "If the model fails" THEN the window SHALL take two pairs of provider and model, in the order they are tried, and SHALL refuse one equal to the main model or to the other
39. WHEN a person opens "Notes and handoff" THEN the window SHALL edit the two texts and say what each one does for the agent
40. WHEN a person opens Versions THEN the window SHALL list number and date, newest first, mark the one in use, and show what changed from the chosen one to the draft; WHEN Restore is used THEN the draft SHALL receive that content and the one in use SHALL stay until Publish
41. WHEN a person opens Test and sends a message THEN the system SHALL answer with the draft on the screen, not with the published version, using its text, its provider and model, its effort and its limit, and SHALL show the provider and model that answered, the tokens and the cost
    - a reserve answered → the window says which; the window SHALL say, before, that the test costs money and uses no tools
42. IF the test fails or passes its limit THEN the window SHALL say why and keep the message; WHILE it runs the button SHALL be off
43. IF a window with changes is closed by Escape, by the mask or by its button THEN the system SHALL ask before losing them; Cancel SHALL close without a question
44. WHEN a window closes THEN the focus SHALL go back to the button that opened it

### S5: the teams and their run (P2)

What the repository already has in the server, back on a screen.

**Acceptance Criteria**

45. WHEN a person creates a team, adds an agent under another, reorders, removes or edits the label and the instructions of a place THEN the system SHALL store it in that team alone; the same agent MAY be in several teams under different ones; IF the place makes a circle, or passes the depth or the number of places of the team, THEN the system SHALL refuse and store nothing
46. WHEN a team is run THEN each agent SHALL be able to call only those under it in **that** team, with the instructions of the place, down to the smaller of the depth of the team and `maxDepth`
    - agent R under A in team 1 and under B in team 2, team 1 run → B is not offered R
47. WHEN a run is asked with a root agent and no team, and more than one team has that root, THEN the system SHALL use the newest, as today, and the answer SHALL say which one was used
54. WHEN a person uses "Run this team" THEN the system SHALL open the team-run screen at its own address with that team chosen; the person writes the request, runs, stops, and sees the tree of calls, the conversation of each one, the tokens and the state

### S6: project instructions (P2, after `BUG-26-12-2026-05`)

**Acceptance Criteria**

48. WHERE the project instructions are off for the agent the system SHALL leave the instruction files out of the text of its turns, and SHALL keep them for every other conversation

### S7: an agent called inside a normal conversation (P1, the last)

A person writes a message as always, names an agent, and the answer comes in the same conversation.

**Acceptance Criteria**

52. WHEN a person sends a message that has `@agent:<call name>` of a registered agent THEN the system SHALL store the message as it was written, tell the model once, in the log, to give the work to that agent, and the agent SHALL work in a delegated conversation of its own; its answer SHALL come back to the conversation that called, which goes on
    - two agents named → both are told; a name that no agent has → plain text, nothing told; the message of a delegated conversation → nothing told
53. The agent called SHALL run with its text, model, reserves, effort, limits, tools, skills, mode, memory and instructions, by `runtimeOf`, in the folder of the conversation that called, and SHALL never be wider than it
    - conversation in `edits`, agent `full` → `edits`; conversation in `full`, agent `agent` → asks, and the question shows in the conversation that called
55. WHERE an agent has a description the model MAY call it by itself: `subagent_spawn` SHALL list call name and description of at most 50, in alphabetical order; an agent with no description SHALL be called only by a person
56. IF the call names an agent that does not exist THEN the tool SHALL refuse, say which names exist and open nothing; an agent that was called SHALL not call another
    - no agent registered → `subagent_spawn` is as today, with no argument `agent`
57. WHEN the conversation that called is stopped or archived THEN the agent SHALL stop with it, as every delegated one; WHEN the model writes to it again THEN it SHALL go on with the same agent and version
58. WHEN a person types `@` in the message box THEN the menu SHALL show a group Agents above the files, with initials, name and description, filtered by what is typed; choosing one, by click, Enter or Tab, SHALL write `@agent:<call name>` and close the menu
    - no agent registered, or the list failed → the menu is as today; the mention of files turned off → the agents still show
59. The name of a known agent SHALL be marked in the message box and in the message sent, with the name of the agent; the call SHALL show in the conversation by the row that a delegated conversation already has, with the name of the agent
60. IF the conversation runs in a program installed on this computer, which has its own tools and not `subagent_spawn`, THEN the menu SHALL not show the group Agents

### S8: what was wrong before (P1)

**Acceptance Criteria**

61. WHEN a team run starts with a workspace THEN its tools and those of each child SHALL work in the folder of that workspace; WHEN a conversation is delegated by another THEN it SHALL work in the folder of that one; IF the workspace does not exist THEN the run SHALL be refused and create nothing
    - workspace other than the folder of the server, a tool that writes a file → the file is in the workspace; fork and rewind → as today
62. WHEN a conversation has a workspace THEN the instruction files in its text SHALL be those of the folder of that workspace, and the ones of the user; the box of the session SHALL list the same files
    - server started in A, conversation in B → the text has the rules of B and none of A; no workspace → the folder of the server, as today; the file changed between two turns → the next turn has the new text; a folder with none → no text

## Out of scope

| Excluded | Why |
| --- | --- |
| state of an agent, interval, what wakes it, runs at once, pause by budget, approval to hire, and the engine around them | decided by the owner; studied in the analysis of the orchestration of agents, of 2026-12-26, in `workdocs/ai/analisys`. Nothing there is approved |
| every field of the table "Out" | no reader |
| a whole conversation that is the agent, chosen in the message box | S7 calls an agent for one piece of work, which is what the tools compared have in common. Door 6 is the field that it would use |
| an agent kept as a Markdown file with a header | the owner kept the plan as written: teams, tasks, workflows and versions point to the row by its id. `REPORT.md` says what the comparison showed |
| the workflow screens and `plugins/studio-workflows` | another plugin; only how a block reads an agent changes |
| tools inside a workflow block of an agent | the block makes one call and has no loop of tools (`workflow/executor.ts:606-671`); it gains text, provider, reserves, effort and limit |
| choosing what a run does with no workspace at all | it keeps the folder of the server, as every conversation with none. With one asked, today the tools of a team run still work in the folder where the server started, since its conversation has no workspace (`AgenticRunService.ts:588-596`). It is `BUG-26-12-2026-11`, solved by slice B11 |
| choosing and drawing an avatar | the field is kept and hidden; the feature has its own spec, when the owner is ready: `TICKET-26-12-2026-13` |
| import and export of agents | nobody asked |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| what runs when there are versions | the published one; the draft when none was published | a version with no effect cannot enter by the main rule; an agent never published keeps running as today | n |
| empty model | follows the default of the application at each run | contract of the reference; today it freezes the default of the day of creation | n |
| new agent | every tool, default model, approval mode of the server | what a person expects of an agent just created, and what the reference does | n |
| meaning of the two reserves | tried in order when the call fails | it is what `LlmRoutingService.chain` already does (`:313-345`) | n |
| the test | the draft, without tools | tools in a test would change files with nobody to answer the approval | n |
| deleting an agent used by a workflow or a task | allowed; the next run says that it does not exist | as today; finding every use would read each document | n |
| limits of the texts | persona 50,000, notes and handoff 20,000, description 160, role 80, department 40 | the largest of the two sources, but in the description, which goes in the text of the other agents | n |
| the look of the reference pages | used as a source of ideas, not as the look | the owner asked for the tabs of this repository | n |

**Decided by the owner, 2026-12-26**

The rule he gave: where the two sources differ, what the repository has wins.

| | Question | Decision |
| --- | --- | --- |
| OD-1 | who may call whom | **trees apart**, as the repository has: an agent may be in several teams under different ones. `AgentHierarchy` and `AgentHierarchyNode` stay; no manager on the agent |
| OD-2 | where the server code lives | **record, hierarchy and engine in the core**, where they are; screens, routes and settings in the plugin. By door 3 the callers use one method, so moving later stays possible |
| OD-3 | on by default | **yes, and never off**: `DEFAULT_ENABLED_PLUGINS` and `LOCKED_PLUGINS`. His words: "ela é ligada por fábrica e não pode desligar os agentes. Se o usuário quiser criar um ou não, é com ele, mas nunca fica desligado" |
| OD-4 | the face of an agent | **the field stays, hidden**, and the initials are shown. The avatar comes later (`TICKET-26-12-2026-13`) |
| OD-5 | from where an agent is started | **from its team**, by the team-run screen, which gets its address back, **and inside a normal conversation** (S7): "que eu consigo chamar dentro das conversas normais também. Que o objetivo é esse, né?" |
| OD-6 | what the cheaper model is for | **the first reserve**: the order primary, cheaper, fallback is of the code (`LlmRoutingService.chain`). Who makes the agent chooses both models in the form, and none is a choice too: "quem tem que configurar é quem for construir o agente" |

All six are now read by him, and the plan stays as it was written but for OD-3; S7 is added to it and changes nothing of the others. How S7 works (a mention, a delegated conversation, the model may call by the description) was chosen by this review and is flagged in `REPORT.md`.

**Open questions:** none - OQ-1 is answered: a page of a plugin with an address of its own is a route of `src/frontend/src/app/AppRoutes.ts` whose page model mounts the component of the plugin with `@uislot`, as the Usage page does (`pages/usage/UsagePageModel.ts`), with one more exception in `tests/unit/structure/plugin-list.test.ts` beside `USAGE_CONTRACT`. The team run gets back `/studio/team-run`, with `?team=<id>`; no guard, since the plugin is never off.

## Differences from the source

None - no source binds the look: the owner asked for the tabs of this repository, and the images of the proposal are a reference

## Risks

| Risk | What reduces it |
| --- | --- |
| the reserves restart the provider for everybody | criterion 4 is written before the reserves are turned on |
| old agents gain or lose tools | door 4 and criterion 17 |
| a wide approval mode reaches a run nobody watches | criteria 12 and 13; slice B11 comes before the screen of the run |
| an approval asked inside a team run has no screen to answer it | the server already gives the approvals of a conversation with those of its children (`GET /sessions/:id/approvals`), so a call from a conversation shows them where the person is. The team-run screen does not ask for them: slice 5 shows them there, by the same route |
| a call from a conversation is asked by a text the model read somewhere, not by a person | the agent called is never wider than the conversation, its tools are held by criterion 10 and 51, and it cannot call another; the mark in the log says whether a person asked |
| the first form of the page: one group for each card, for the agent selected, was only seen in pages with one record | prove it first in slice 3; if it does not serve, the form of Providers (`ProvidersLayoutModel`) |
| two teams of agents edit `src/ui/harness/studio` | slice 2 renames the plugin before part 4 of the move, and slices 3 to 5 come after it. The table of that part names the old folder: it is changed there, by who runs it |

## Sources

- request of the owner, 2026-12-26 - reference - plugin, tabs, secondary records in modals, the orchestration of agents out, everything in the folder of the plugin, review before building
- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md` section 5.6 and `images/studio-agents.png` - reference - library, editor, test, version in use
- the two board drawings of agents and of their chart, in `workdocs` - reference - list, reporting line, tools and skills of an agent
- the reference roster - reference - fields, limits and behaviour, copied into this plan
- the skills `harness-plugin`, `harness-settings`, `harness-ui-components` - reference - the rules of the conformance table
- the analysis of the orchestration of agents, of 2026-12-26 - reference - what may come later

## Review before implementation

Written on 2026-12-26 against `9b67b657e531`; checked again the same day against `8e1737ef`, with the work of other sessions in the tree. Each slice reads its files again before it starts: a cited line may be a few lines away.

- [x] **Paths.** The screens are still in `src/ui/harness/studio`; `harness-agentic-sse.ts` is gone. Lines corrected
- [x] **The skills and the structure tests.** No rule of `plugin-rules.ts` forbids what is planned; `settings-screen-rules.ts` is still only for the dummy
- [x] **The pattern of the page.** Tabs, group, handler, list, modal and delete question are where the table says. The modal is still in `src/ui/harness/modal`, and moves with part 3 of `src-ui-move`
- [x] **Who reads each field.** Nobody changed it. `registerAgentPolicy` has callers only in tests; `AgenticRunService.initialize` and `configureTestBenchLimits` have none in the product
- [x] **The table "Out".** No reader appeared
- [x] **The address trap.** Still there: the controllers of the core are mounted first
- [x] **The specs beside.** Step 4 of `connections` is committed and waits for the review of its fix. `BUG-26-12-2026-05` and `-11` are not solved: slices B05 and B11. A delegated conversation has the same fault as `-11`: the same slice
- [x] **The decisions.** OD-1 to OD-6 answered; OQ-1 answered
- [x] **What was not verified**: how an approval inside a team run is shown. See Risks
- [x] **The gate**: `validate_plan.py`
