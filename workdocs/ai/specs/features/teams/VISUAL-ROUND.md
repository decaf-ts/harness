# Visual round of the team mode

Not proof of anything: no screen was seen. The owner opens each address in the browser
(`npm start` with the board, projects, agents, studio-workflows, usage and git plugins on).

| Address | Base image | Do | Must happen |
| --- | --- | --- | --- |
| `/orchestration` | `workspace-light.png` | Open Orchestration in the side menu of the Workspace | Leads to `/orchestration/<last workspace>`; with no workspace leads Home; with the board plugin off leads Home and the menu item is absent |
| `/orchestration/<workspaceId>` | `board.png` | Open the page; change scope to "Whole project" and back | Six columns of real tasks (backlog, todo, in progress, in review, blocked, done); each card with id, priority, source, title, agent, progress, cost, state and open needs; scope only when the workspace has a project |
| `/orchestration/<workspaceId>` | `board.png` | "New task": empty title, then a valid title, description, criteria and agent | Empty title refused beside the field, nothing created; valid card appears with no reload |
| `/orchestration/<workspaceId>` | `board.png` | Change a task from another page or tool | Open board shows it at once, no refresh and no timer |
| `/orchestration/<workspaceId>?task=<id>` | `board.png` | Open a card's drawer | Change, evidence (checks, verdict, summary), thread by page; Approve, Ask for changes, Review again, Stop the agent, Try again, Cancel, Open conversation, message to the agent; cost and budget lines; after-merge choice |
| `/orchestration/<workspaceId>?task=<id>` | `chat-decisions.png` | Open a task with an open question | Decision card between meta and waiting: options as radio group, recommendation marked, free answer, follow line; Approve disabled while busy |
| `/orchestration/<workspaceId>?view=projects.orchestration-graph` | `board.png` | Open the Graph view: sort by order and priority, drag a node, "Move under..." | Layers keep their order, nodes order inside a layer only; cost and branch projection; critical path; a refused move shows its reason; keyboard move works |
| `/orchestration/<workspaceId>?view=agents.team-at-work` | `studio-agents.png` | Open the Team view of a running orchestration | Tree of the team with each agent's state and task links to `?task=<id>&view=` |
| `/orchestration/<workspaceId>?view=usage.orchestration` | `usage-cost.png` | Open the Usage view | Calls of lead and tasks once each, by task, agent and model; no heading joined |
| `/orchestration/<workspaceId>?view=history` | `board.png` | Open the History tab | Past orchestrations of the workspace, newest first, with state, leaf tasks, cost and archived mark |
| `/orchestration/<workspaceId>?sessionId=<main>` | `workspace-light.png`, `workspace-dark.png` | Send a request to the lead; reopen the same conversation in the Workspace | Lead plans and cards appear; same conversation in both doors; side menu lists orchestrations in a folded section (absent when none) |
| `/workspace` side menu | `workspace-light.png` | Toggle the orchestration section | Section between Pinned and Sessions, not counted in rows/total; row opens the conversation; button opens `/orchestration/<workspaceId>` while the board plugin is on |
| `/agents/settings` (Teams, Instructions, Limits) | `studio-agents.png` | Edit team rules, phases, instructions, lead check, limits | Save; phases show instructions and skills; team copy adds "(copy)", "(copy 2)"; instructions folder fields refuse relative or protected paths |
| `/studio/workflows` | `studio.png`, `workflow.png` | Open the workflows page and a workflow | Side list, canvas, inspector; follows the address; "a card given to a workflow" starts its run |
| `/studio/team-run?team=<id>` | `studio-agents.png` | Run a team on the team-run screen | Root and workspace chosen, waiting approvals with links, PIN/credential on a wide 401 |
| Any code task of a team | `board.png` | Approve a task whose checks file was not approved, then approve the file | Task waits with "See the checks"; after approval the setup runs, then the checks; a failure sends the last 20 lines to the agent |
| A workspace's project settings / integrations | `integrations.png` | Open the scoped credentials and integrations sections | Drawn by the projects pages with the core shared components |

From the screen maps of the reports in `workdocs/ai/reports/`: none of the reports of the
earlier slices is present in this worktree, so there is no row marked `differs` to carry here.
