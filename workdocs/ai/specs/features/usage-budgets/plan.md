# Usage and budgets

**Requested**: 2026-12-29, owner; not read by him yet

## Problem

A person can set a limit of spend only by sending a request to `PUT /ai/budget` by hand: no screen has it. The limit adds up calls with no regard to the month, so once reached it stays reached. It knows the installation, a project and a provider; it does not know an agent, one run, or a task with no limit of its own. When it is near, nobody is told. The usage page draws a budget, its rules and the limits of the providers, and nothing gives them to it; it names projects, tasks and agents by their ids; and it cannot say what an agent costs for each task it finishes, nor what the tries that failed cost.

Who pays is the person: the product plan says "Agentic products fail on trust when a run silently costs $20", and "Cost per agent/task/project is the question a buyer asks in the first demo".

When this ships, a person sets the limits in Usage, is told at 80%, chooses whether a limit stops or asks, sees what each project, conversation, task and agent costs, closes the month with a statement, and sees what the next message is about to cost.

## Shape

This reuses the budget, its gate, the stored calls, the accounts of the providers and the usage screens the repository has; it writes the sum of the present month and the readings that the screens lack. The rules that change an outcome run in `src/backend/core/cost` and `src/backend/server/services/BudgetService.ts`, tested with the real services on the RAM and file adapters.

1. a call ends -> `CostService` (exists) - stores the row, and `CostService.all` (slice 14 of `teams`) has it at once
2. `BudgetService` (exists) - adds up the calls of the present month and compares them with the limits (door 1): installation, project, provider, agent, task, run
3. `BudgetGate` (exists after slice 14 of `teams`) - before each call: goes on, goes on with the cheaper model, asks, or stops
4. `BudgetWatch` (door 3) - when a limit reaches its alert or its end, tells once
5. `UpdateSourceService` (exists) - tells the page
6. a person changes a limit -> `BudgetService` (exists) - stores it, and `ChangeLogService` (exists after slice 2 of `projects-page`) keeps who and what
7. out: `CostReportService` (door 3) - answers conversations, agents, the statement of a month and what the next call may cost

```mermaid
sequenceDiagram
    participant C as CostService
    participant B as BudgetService
    participant G as BudgetGate
    participant W as BudgetWatch
    participant U as UpdateSourceService
    participant L as ChangeLogService
    participant R as CostReportService
    participant P as Person
    C->>B: 1. the calls
    G->>B: 3. may this call go on?
    B->>B: 2. sums of the month
    C->>W: 4. a limit was reached
    W->>U: 5. tell the page once
    P->>B: 6. new limits
    B->>L: 6. who, before, after
    P->>R: 7. conversations, agents, statement
```

### Who owns each decision

| Decision | Owner after this | What the present callers do |
| --- | --- | --- |
| what a call cost, and that it is stored once | `CostService` (exists) | unchanged |
| the calls that count in a limit | `spentIn`, a pure function (`src/backend/core/cost/spent.ts`, new) over `CostService.all` | `BudgetService.view` and `check` ask it, and add nothing up by themselves |
| the limits, and whether one is reached | `BudgetService` (exists), stored where it is today, in the settings row of the server | the gate, the watch and every route ask it |
| what happens at a limit | `BudgetGate` (slice 14 of `teams`) | still the only listener; the blocks of a workflow that call a model by themselves ask the same `BudgetService.check` before each call |
| about how much is left to spend in a task | `projectCost` (`src/backend/core/task/cost.ts`, slice 15B of `teams`) | the graph draws it already; the card asks it, and nothing calculates it again |
| when to tell | `BudgetWatch` (new) | nobody does it today |
| sums that a screen needs and are not of a limit | `CostReportService` (new) | `GET /ai/cost/groups` and `/page` stay in `CostService` |
| what is left at a provider | `UsageAccountsService` of the usage plugin (exists) | the page draws it for the first time |

"One settings model for each plugin" holds: the limits are not settings of the usage plugin. They belong to the server, hold with the plugin off, and stay where they are.

### The screens

The rule of every screen is `workdocs/ai/specs/features/teams/SCREENS.md`. The bases are `usage` (tabs, tiles, charts, "Budgets & guardrails") and `usage-cost` (four tiles, limits of the providers, the table project → task → agent, "Budget controls"). The two draw the same page twice; the tabs of `usage` are the frame, and what `usage-cost` adds enters them.

The present page compared with the bases:

| Part of the base | The present page (`plugins/usage/src/ui`) | Ends as |
| --- | --- | --- |
| tabs Overview, Sessions, Agents, Budgets, Invoices | one screen | tabs, new; "Invoices" is "Statement", since nobody is invoiced |
| list "Break down by" of `usage-cost`: project, task, agent, model, runner | cards by project and by model, a tree and a table | the tree and the cards stay; by agent is the tab Agents; runner is the provider, since the program that runs belongs to the provider |
| day, month, quarter | in the chart of the spend | stays |
| period "Last 14 days", provider, Export | 92 days fixed; two export buttons | the period and the provider are new; the buttons stay |
| tiles: today with yesterday, month with the budget, tokens, cache in money, projected with the limit | seven tiles without yesterday, budget and money of the cache | stay, with those three facts added |
| daily spend with the line of the budget; by project; by model; daily by project | drawn; the line has no data | stays, with data |
| provider usage limits | drawn, with no data | stays, with data |
| cost per project → task → agent with tokens, model, retries, cost for success, budget | tree with calls and cost | the tree stays and gains tokens, retries and budget; cost for each finished task is in Agents |
| "Budgets & guardrails" with Edit; "Budget controls" | drawn read-only, with no data | the card stays; Edit opens the window |
| alert banner of `usage-cost` | absent | an alert over the tabs |
| Creator mode | absent | not of this page: P 5.9, and its plugin has its own screen |

### New components

| Name | What it draws | Ready ones looked at | Why none serves |
| --- | --- | --- | --- |
| none | - | - | - |

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a limit had no period; now it is of the present month - `BudgetGate`, the information box of a conversation and the page Projects read it |
| domain | amounts of two currencies were added in the total of the installation; now only the currency of the limit counts, and the others are named |
| stored data | limits stored before read the new fields as absent and mean the same; calls stored before have no `attempt`, which reads as the first try; nothing to migrate |
| readers | `GET /ai/budget` answers more fields; the ones it has keep name and type |
| readers | the board starts again the tasks that waited for a budget when the limit is raised, or a new month or day begins |

```mermaid
erDiagram
    BudgetLayer }o--|| Project : "limits"
    BudgetLayer ||--o{ ChangeRecord : "was changed by"
    CostRow }o--|| Project : "is spent on"
    CostRow }o--|| Task : "is spent on"
    CostRow }o--|| Session : "was made in"
```

New: `CostRow.attempt` and the fields of door 1. One-way constraints: none.

```mermaid
stateDiagram-v2
    [*] --> ok
    ok --> warning : spend reaches the alert
    warning --> reached : spend reaches the limit
    warning --> ok : limit raised, or a new month
    reached --> ok : limit raised, or a new month
```

## Surface

Every route keeps the guard of its controller: with a credential configured and none sent, `401`. A limited remote device reaches the readings; `PUT /ai/budget` gives it `403`.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `PUT /ai/budget` | the fields of today, `limit` also `null`, and the new ones of door 1 | the limits with their state | `200`, `400`, `401`, `403` | person |
| `GET /ai/budgets` | - | every layer with its state, and the alerts | `200`, `401` | person, device |
| `GET /ai/cost/names` | `from`, `to` | names of the projects, tasks and agents of those days | `200`, `400`, `401` | person, device |
| `GET /ai/cost/sessions` | `from`, `to`, `projectId?`, `page?`, `limit?` | one line for each conversation, total | `200`, `400`, `401` | person, device |
| `GET /ai/cost/agents` | `from`, `to` | one line for each agent | `200`, `400`, `401` | person, device |
| `GET /ai/cost/statement` | `month` | one line for each project and currency | `200`, `400`, `401` | person, device |
| `GET /ai/cost/estimate` | `sessionId`, `provider`, `model`, or `taskId` | an amount, or that it is not known; for a task, the `CostProjection` of `teams` | `200`, `400`, `401`, `404` | person, device |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the limits | `BudgetLayer` gains `daily?: number`, `agentCaps?: Record<string, number>`, `perRun?: number`, `perTask?: number`, `onCap?: "stop" \| "ask"` (absent `stop`), `askAbove?: number`, `cheaperAtAlert?: boolean`, `alerted?: Record<string, string>`; `limit`, `providerCaps` and `agentCaps` are of the present local month | a period for each limit - every base says monthly, and the day is one more field |
| 2. what is stored of a call | `harness_cost_rows` gains `attempt?: number`, absent is 1; a sum is made from the calls each time | a table of sums - it would be a second truth beside the calls |
| 3. services of the server | `BudgetWatch` and `CostReportService` in `src/backend/server/services`; update item `Budget`, id `all`; notice `{ type: "budget"; scope; name; state }` | in the usage plugin - a limit has to hold and tell with the plugin off |
| 4. addresses | `/usage?view=overview\|sessions\|agents\|budgets\|statement&project=<id>` | one path for each tab - the settings draw the same tabs with no address |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a limit is of the month, and right (P1)

**Acceptance Criteria**

1. WHEN the state of a limit is read THEN the spend SHALL be the stored calls of the present local month, also after a restart
   - a call of the last day of the month before → not counted; one of the first minute of this month → counted
2. WHEN a new month begins THEN a limit that was reached SHALL let the next call go on
3. WHERE a limit for a day is set, WHEN the calls of the present local day reach it THEN the system SHALL stop as at the limit of the month and name the day
4. The system SHALL count in a limit only the calls of its currency, and name the amounts of the others
5. WHEN a person takes a limit away THEN the system SHALL store none, and that scope SHALL stop nothing
6. IF calls of the month have no known price THEN the state SHALL say how many
7. WHEN two calls end at the same time THEN the sum SHALL have both; a repeated event SHALL count once

### S2: limits of an agent, a run and a task, and what happens at one (P1)

**Acceptance Criteria**

8. WHEN an agent reached its limit of the month THEN the system SHALL make no further call for it, in any project, and other agents SHALL go on
9. WHEN a run reached the limit of a run THEN the system SHALL stop that run; the next message of the person is a new run
10. WHERE a task has no limit of its own THEN the limit for each task SHALL hold for it, the one of its project before the one of the installation
11. WHERE a limit asks, WHEN it is reached THEN the system SHALL ask in that conversation, and allowed it SHALL go on until the end of that turn; denied it SHALL stop as a limit that stops
   - nobody answers → it waits, as any approval; the person stops the turn → the question ends with it, and the task is not marked as stopped by the budget; the server stops → it is not allowed; a limited device cannot answer it
12. WHERE the cheaper model from the alert is on, WHEN a limit is at its alert THEN an agent SHALL use its first reserve model that costs less and whose provider is not at its limit, and the conversation SHALL say it; an agent with none SHALL go on with its model
13. The system SHALL not make a call after a limit is reached, in a conversation, a task or a block of a workflow; what is spent over it SHALL be at most the calls that were under way
   - a limit that asks, in a block of a workflow that calls the model by itself → it stops: there is no conversation to ask in

### S3: tell, and remember (P1)

**Acceptance Criteria**

14. WHEN a limit reaches its alert or its end THEN the system SHALL tell every open page once, and once more only in another month, another day or after the limit changed, also over a restart
15. WHEN a person changes a limit THEN the system SHALL keep who, when, before and after
16. WHEN a limit is raised, or a new month or day begins THEN the tasks that waited in `todo` for the budget SHALL start
17. WHEN all limits are read THEN the system SHALL answer the installation and each project with its state, and the ones at alert first

### S4: the page and the limits (P1)

**Acceptance Criteria**

18. WHEN a person opens Usage THEN the system SHALL show the tabs Overview, Conversations, Agents, Budgets and Statement, in this order, as their slices bring them, and the chosen one in the address
19. WHEN a person opens Overview THEN the budget, its line in the chart, its rules and the limits of the providers SHALL show with real numbers, and projects, tasks and agents by their names
   - one that was deleted → its id
20. WHEN a person chooses a period or a provider THEN everything of Overview but the month and the day SHALL be of it
21. WHEN a person uses "Change", fills the window and confirms THEN the system SHALL store the limits of the installation or of the chosen project; a refusal SHALL be shown and what was typed SHALL stay
   - another field changed elsewhere while the window was open → it keeps that change
22. WHILE a limit is at its alert or reached THEN the page SHALL say so over the tabs, with the way to it
23. WHILE there is no call THEN Budgets SHALL still be usable

### S5: conversations and agents (P1)

**Acceptance Criteria**

24. WHEN a person opens Conversations THEN the system SHALL list what each one cost, the most expensive first, by page, and open one into its calls
   - 300 conversations → 50, then "Show more", none repeated; a deleted one keeps its line with "deleted"
25. WHEN a person opens Agents THEN the system SHALL show for each agent calls, tokens, cost, finished tasks, cost for each finished one, tries again and what they cost
26. WHEN a task tries again after a failure THEN its calls SHALL be stored with the number of the try
27. The tile of the cache SHALL say the money that the cache saved, for the calls whose price is known

### S6: the statement (P2)

**Acceptance Criteria**

28. WHEN a person chooses a month THEN the system SHALL show for each project its billing code, calls, tokens and cost, one line for each currency, and the total of each currency
29. The total of a statement SHALL be the sum of the stored calls of that month
30. WHEN a person exports THEN the file SHALL have the name of the project, the billing code and the try of each call, and no cell that a spreadsheet runs

### S7: what the next call may cost (P2)

**Acceptance Criteria**

31. WHILE a conversation has an answer and the price of the model is known THEN the line under the composer SHALL say about how much the next message costs; else it SHALL say nothing
32. WHEN the card of a task that is not ended is looked at THEN the system SHALL say about how much is left to spend, from what finished tasks of the same agents cost, or that it is not known; it SHALL be the number of the graph
33. WHERE "ask above" is set, IF the next call is estimated above it THEN the system SHALL ask as in criterion 11

### S8: the end (P2)

**Acceptance Criteria**

34. The documentation, `PARITY.md` and the skills SHALL describe what exists, and the whole suite SHALL pass

## What was looked for and cannot happen

| Case | Why |
| --- | --- |
| a call is lost when the server stops | the row is saved as soon as the answer is stored, and `CostService.dispose` waits for the ones being saved (`src/backend/core/cost/CostService.ts`, `save`, `flush`, `dispose`); a kill in between loses at most the call under way |
| the usage plugin is off and the limits stop holding | limits, gate and routes `/ai/*` are of the server (`src/backend/server/module.ts`, `BudgetService`); the plugin draws |
| the providers plugin is off | `GET /usage/accounts` answers an empty list (`plugins/usage/README.md`), and the card of the limits of the providers is not drawn |
| cost tracking is off | `HARNESS__AI__COST=false` registers no cost service: the state is `unset` with no spend, and Budgets says that nothing is counted (slice 4) |
| a project of a limit is deleted | projects are archived, never deleted (`projects-page`) |

## Out of scope

| Excluded | Why |
| --- | --- |
| an alert by e-mail | the program sends no mail and has no address of the person; it tells in the page. Told to the owner |
| requests per minute of a provider | no provider account that is read today gives it (`plugins/usage/src/shared/accounts.ts`). Told to the owner |
| memory of the graphics card of a local model | it is not a cost; no reading of it exists. Told to the owner |
| asking before a tool by its price | a tool has no price; what costs is the call of the model, and "ask above" is about it. Told to the owner |
| the panel of creator mode | P 5.9: another capability, with its own plugin |
| the kind `usageWidget` of a plugin (product plan 7.1) as a place of the page | no plugin gives a view of cost today: the two entries of that kind are only a label and a text (`plugins/usage/src/backend/bundle.ts`), and stay as they are; the slot is made with the first plugin that needs it. Told to the owner |
| a limit for one folder | the folder belongs to a project, which has one; "workspace" in the base is the whole installation. Told to the owner |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| what a limit already stored means | the limit of a month | the word of every base; until now it had no period | n |
| a run in an ordinary conversation | one message and everything done to answer it; in a workflow, the whole run of it | `runId` is the id of the turn there, and the one of the run in a workflow | n |
| "Fallback to cheap model on cap" | from the alert on, until the limit | a cheaper model also spends: after the limit it would go over it | n |
| the statement | nobody is invoiced: it is the sum of a month by project and billing code | the base says "billing codes" | n |
| what an estimate is | the size of the last request at the price of the chosen model, and the usual length of the answers of that conversation; marked "about" | the plan: "the UI shows estimates and labels them" | n |
| a try again | a call made while the task had one failure or more in a row | the count that slice 3 of `teams` keeps | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - no source binds by capture: `SCREENS.md` settles the regions, and each prompt has the map of its screen, with the reason of each part that is not drawn.

## Slices

All start after the last slice of `projects-page`, one after the other. The order of the specs: `teams`, `pull-request-follow`, `workspace-checks-screen`, `projects-page`, `usage-budgets`, `agents-talk`, `board-columns`, `workflow-triggers`.

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 1 | the month, the day and the currency | `projects-page` 7 | - | `IMPLEMENTER-PROMPT-1.md` |
| 2 | agent, run, task, ask, cheaper | 1 | - | `IMPLEMENTER-PROMPT-2.md` |
| 3 | tell and remember | 2 | - | `IMPLEMENTER-PROMPT-3.md` |
| 4 | the page and the limits | 3 | - | `IMPLEMENTER-PROMPT-4.md` |
| 5 | conversations and agents | 4 | - | `IMPLEMENTER-PROMPT-5.md` |
| 6 | the statement | 5 | - | `IMPLEMENTER-PROMPT-6.md` |
| 7 | what the next call may cost | 6 | - | `IMPLEMENTER-PROMPT-7.md` |
| 8 | documentation, whole suite | 7 | - | `IMPLEMENTER-PROMPT-8.md` |

## Skills

Of the repository, mandatory: `harness-plugin` with `decorators.md`, `persistence.md`, `updates.md` (every slice); `harness-ui-components`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells` (4 to 7); `decaf-angular-pages`, `harness-settings` (4: the same layout is a section of the settings). Global: `typescript` (1 to 3), `accessibility-audit` (4 to 6), `spec-lean`.

## Sources

- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, 5.8, 5.8.1, 8.5, 8.10 - what must not be lost
- `workdocs/ui-ux-proposal/images`: usage, usage-cost - the bases of the regions, by `SCREENS.md`
- `workdocs/ai/specs/features/teams/plan.md`, slices 14, 15B and 18B - the gate, the limit of a task, `projectCost`, and the run of an `agent` block
- `workdocs/ai/specs/features/projects-page/plan.md` - the project of a call, the record of changes, the billing code
