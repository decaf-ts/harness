# Teams, tasks, board and workflows: what must not be lost

- Date: 2026-12-28
- Status: input of the spec, closed by the owner on 2026-12-28. The last column says where each row lands: `S` and a number is a slice of `plan.md`; a name in code style is a later spec.
- Rule of the owner (2026-12-28): the product plan of `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md` does not regress; the orchestration of the fork is joined to it.
- Method: source reading only; nothing was run. `P` is the product plan, by section; `F` is the orchestration of the fork, at `5bd00cae`.

Every row below has its place: in this spec, in another named one, or changed by the owner's word. None is dropped in silence.

## 1. From the product plan

| Item | Where | State in the code today | Lands in |
| --- | --- | --- | --- |
| Board: columns, cards with priority, source, agent, progress, cost, blockers | P 5.4 | `plugins/board` drawn, no route | S1, S3 |
| Columns and sources added by plugins | P 7.1 | sources yes (`board-jira`, `board-github`); columns announced only | `board-columns` for the columns; sources stay as they are (S1) |
| Card moved by drag and by keyboard | P 5.4 | drag in the page; the server validates (`TaskService.transition`) | S1, S3 |
| Drawer: acceptance criteria, agent, subtasks, activity, budget, evidence, approve, retry, cancel | P 5.4 | no acceptance criteria and no evidence on `Task` | S1 to S3, S9 to S12, S14 |
| Decompose a ticket into subtasks; parent not done with an open child | P 5.4, 5.5 | `TaskService.decompose`, `transition` | S3, S5, S11 |
| Graph: dependencies, priority, run now, dependencies start by themselves, critical path, cost by subtree, re-plan with a diff before applying | P 5.5 | projection in `TaskService.graph`; no page; nothing starts by itself | S3 (starts by itself), S15 |
| Task given to an agent, a workflow or a conversation | P 5.4 | `TaskRoutingService` | S3 (agent), S17 (workflow), S1 (conversation) |
| Agents: identity, persona, models and reserves, tools, memory scope, test bench, versions | P 5.6.1 | built (`plugins/agents`, `AgentProfileService`) | built; used from S3 on |
| Handoff rules: who reviews, who approves, escalation, repeated failure | P 5.6.1 | text only | S4, S10, S11; three failures S3 |
| Trees of agents with several levels, limits of depth, children, steps and tokens | `AgentHierarchyService`, `AgenticRunService` | built; one call at a time | S3, S5; at the same time S5 and S18 |
| Task list of the model: claim with revision, release, reopen, reassign, write scopes, wait for completion | `TeamTaskService`, `TeamRunner` | built, apart from the board | S2, S20 |
| Workflows: nine block kinds on one canvas, validation, versions, run view, pause, resume, cancel, cost by block | P 5.6.2, 5.15 | engine built; canvas has no route | S17; triggers by an event `workflow-triggers` |
| Projects own tasks, budgets, credentials; a task never mounts a workspace of another project | P 5.3.1 | core model; page has no route | S1, S2 (a task keeps to its project); page `projects-page` |
| Cost by agent, task and project; caps asked before each call, resumable stop | P 5.8 | cost rows built; the caps of `BudgetService` are not asked by a run | S14, S16; editor of caps `usage-budgets` |
| Runner: native, Codex, Claude Code, opencode | P 5.13 | the program belongs to the **agent**, through its provider (owner, 2026-12-28): Claude Code answers as the provider `claude-cli` (`plugins/providers/src/cli`); Codex and opencode are not there yet. The catalogue of `plugins/runners` is read by no run. The tools of a CLI run inside the program, so the spec says how an agent on a CLI reaches the team tools | S19 for Claude Code; the others wait for the owner's word |
| Decision card that blocks a run or follows the recommendation after a time | P 5.14 | approvals and questions exist | S12 |
| Card linked to session, graph, diff and evidence | P 5.4 | link to the session only | S1, S11, S15 |

## 2. From the orchestration of the fork

| Item | Where | Lands in |
| --- | --- | --- |
| Lead conversation that coordinates only; workers at the same time; roster, status, spawn, send, interrupt, archive, review | F `host/tools.ts`, `host/prompts.ts` | S5, S6, S16 |
| Worker reports: checkpoint, needs input, stuck, done | F `host/reports.ts` | S3, S12, S13 |
| One worktree and branch for each task; setup before the worker starts; retry of the setup | F README | S8, S9 |
| Checks of the workspace or of a repository file approved by hash | F `host/ci.ts` | S9 |
| Reviewer with a read-only guard, criteria, limit of rounds (absent is 2), refusal of an empty patch | F `reviewer-guard.ts`, specs `orchestration-review-loop`, `orchestration-live-run-fixes` | S10 |
| Merge, conflict sent back to the worker, cleaning, local or GitHub delivery, protected branches | F `host/delivery.ts` | S8, S11; following an open pull request `pull-request-follow` |
| Continue after a restart; one switch to the reserve model; waiting and retrying shown | F specs `orchestration-auto-resume`, `orchestration-events-and-reliability` | S13; the switch to the reserve exists, shown in S13 |
| Consumption by run, task and agent; history of runs | F `host/usage.ts` | S16 |
| Team: members, leader, reviewer, rules, phases, tasks at once | F `core/types.ts` | S4; phases are the needs between tasks (S5) |

## 3. Where the two disagree

| # | Point | Plan | Fork | Ends as |
| --- | --- | --- | --- | --- |
| 1 | owner of the board | the project, with the workspace as an attribute (P 11.3, question 1) | the workspace | the project (S1) |
| 2 | who moves a card | stored status, moved by a person or a run | lane derived from facts, never stored | stored, moved by the program or by an order of the person (S3) |
| 3 | who hands work over | workflows (P 11.3, question 4) | a lead conversation | both (S5, S17) |
| 4 | who approves | a person, in the drawer | the reviewer, with automatic merge on by default in local delivery | the reviewer for a subtask, the person for the main task (S10, S11) |
| 5 | levels | a tree | one lead and its members | a tree (S4, S5, S8) |

## 4. Decided by the owner (2026-12-28, for now)

1. The board belongs to the project; the card shows the workspace, and inside a workspace the board opens filtered by it.
2. A card moves by itself while an agent works; dragging is an order: to "In progress" it starts the task, to "Done" it approves.
3. Both hand work over: the lead in open work, the workflow in a fixed script.
4. The reviewer approves the subtasks; the main delivery waits for the person. Each team may change it.
5. The tree stays. A subtask is merged into the branch of the task above it; only the main task goes to the base branch.
6. The program that runs is of the agent, by its provider, never a choice of the task. An agent on a CLI receives the team tools.

In this spec: the graph page, acceptance criteria and evidence, the next task starting by itself, the budget that really stops a run, and who reviews each agent as a rule and not only text.

Not now: connecting Codex and opencode as providers ("trabalho para outro dia").

## 5. Hand-off between agents: decided by the owner (2026-12-28)

He gave an analysis of one engine for conversations and tasks, kept with the fork. Its sections 1 to 5 depend on no product. Decided there by him: the lead is the one the team already has; an agent hands work only inside its team, as a setting; asking for code is a permission of the agent, on for the lead and off for the others.

What it adds here: one stored **assignment** for each hand-off (kinds `talk`, `consult`, `code`); who asked rests and is woken by the result, never polls; one main conversation for each agent and workspace; limits of the chain and of the agent; questions to the person in one place; a rule for the work cut by a restart.

How it meets the plan of the product:

- an assignment is not a second task: `code` points to the board task, whose dependencies stay the only ones;
- the calls that wait today (`AgenticRunService`, the agent called in a conversation, the `agent` block of a workflow) become assignments, so there is one engine and not one more;
- a card made by a person, by Jira or by GitHub always shows on the board; `talk` and `consult` between agents show only in the conversation;
- already here: the write with an expected revision (`TeamTaskService`), the price of a call in the server (`CostRow`), the store of schedules;
- settled: the flow continues the conversations of teams after a restart, and `session-auto-resume` the others (S13).

Decided by the owner (2026-12-28):

- **What exists is not written again.** The engine we have stays, improved only where needed; the assignment above is a list of behaviours to add to it, never a second engine beside it.
- **Rest and be woken is the rule wherever it is possible**, because it saves tokens: teams, a task that depends on another, a workflow, a long command, checks, a review, an answer of a person. No agent asks for the state in a loop. A wake costs the reading of the conversation again, so: one wake when all the awaited work ended, not one for each result; at once only for a question, a failure or a block; the result arrives short, with the way to the detail; what the program can decide alone (start the next task, run the checks) wakes no model.
- **Report and status line** (the owner's model, from his orchestration mode). Who works writes a full report, kept with the task, and ends with one status line: done, blocked or question, with a short reason. The program reads that line first: "done" goes on to the checks, the review or the next task with no model woken. When the lead is woken it receives only the line of each work and the way to the report, and opens a report only when the line asks for it. The conversation of the lead stays short, so each wake is cheap.
- **The worktree is a choice, on by default.** A setting gives the default; the box of the composer, the one the chat already has, changes it for that request. Without it the team works in the folder of the conversation: code tasks that write run one at a time there, checks and review look at the changes made since the task began, nothing is merged, and the person approves the changes in place.
- **A question belongs to the task** (the owner chose the model of the reference for task questions). It is a saved card in the thread of the present task, never a new card on the board, and says who must answer: the person or an agent. While it waits, the task stays with the same agent and goes to "In review"; the board marks that it waits for an answer and from whom. The answer wakes that agent. Work that does not need the answer goes on. "Blocked" is only for another task, something outside or a missing permission, and always names who unblocks it. Asking for work is another thing: it creates a subtask, and that one is a card.
- **Orchestration is a new page of the front end**, with its own route and menu item; it mounts the ready pieces and looks like the Workspace in parts, and is not the Workspace. It shows the conversation with the lead and the board.
- **The conversation of the lead is one ordinary session with two doors**: the list of the Workspace and the orchestration page. In the Workspace it says that it is an orchestration and has the link to the page, where the details are. The conversations of the other agents are not in that list: they open from the card of the task.
- **A section of its own in the side menu of the Workspace** for the orchestrations, made as the pinned one (`plugins/workspaces/src/ui/components/pinned`), between the pinned and the ordinary conversations; absent when there is none; a pinned orchestration goes to the pinned section, as any other. The button "Orquestração" that the list already has (`showOrchestration`, `handleOrchestrationClick`) is the door to the page.
- **Kit only** (components and style system), no invented component. Ready code of other places is read to learn the behaviour and never copied. No browser validation until everything is implemented; then the owner looks and there is one round of UI correction.
- Who an agent may talk to is a setting of the agents plugin. Default: only those under it in the tree. Wider: anyone of its team.

Part of the code of the fork was adapted from a project under Apache-2.0. This spec copies none of it; if a file is ever copied, its notice comes with it.

### Where section 5 lands

| Decision | Lands in |
| --- | --- |
| one engine, nothing written again; the assignment is a list of behaviours | `plan.md`, "Who owns each decision"; S2, S3 |
| rest and be woken, once, short | S5; the calls that wait today S18 |
| report and status line | S3, S5 |
| the worktree is a choice, on by default | S4 (setting), S6 (box), S8 and S11 (with and without it) |
| a question belongs to the task | S12 |
| a new page, the conversation with two doors, the other agents only from the card | S1, S6, S11 |
| the section in the side menu of the Workspace, and its button | S7 |
| kit only, no browser until the end | the rules of a screen in every prompt; the round of the owner after S20 |
| action buttons at the right | the rules of a screen in every prompt |
| who an agent may talk to | S4 (setting), S5 and S12 (rule) |
| asking for code is a permission of the agent | changed: the tree and the kind of the task say it; the lead divides, only who has agents under it may (S5) |
| one main conversation for each agent and workspace; talk between agents | not in this spec: the analysis puts it last, and each task has its own conversation |
| limits of the chain and of the agent | S5 (who waits is never asked back), S4 and S14 |
