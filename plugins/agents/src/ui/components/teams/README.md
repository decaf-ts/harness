# Agents teams

The Team tab of the agents settings: `list.component` (the teams as tabs on the left),
`pane.component` (the selected team: header, graph, chosen agent, the block "How the team works"
and team details), `graph.component` (the one editable graph of who calls whom) and
`new-team.component` (the New team window). The chosen place carries its name, instructions,
reviewer and failure rule; the team carries its reviewer, who approves a subtask and the main
task, how the work is delivered, review rounds (or no limit of them, which disables the number),
the minutes between two checks of the lead, the criteria of the review, the phases (`interview`,
`plan`, `research`, `execute`, `verify`, `repair`, `review`) with the instructions and skills of
each one, tasks at once and the rules for every agent. Choosing another phase loses nothing: the
draft holds the seven and is sent as the whole object. A skill of a phase that is no longer in
the catalogue stays chosen and can be taken out. An empty number means the default with the
placeholder `agents.team.rules.default`; a cleared field, `false`, `""` and an empty set of
phases are sent as `null` and an unchanged field is not sent. The menu of the team has Copy
first, then Delete: Copy calls `POST /hierarchies/:id/copy`, which creates a team with every
rule, phase, place and limit of this one, the same agents and a name that no team has
(`<name> (copy)`, `(copy 2)`, …), and chooses the copy; with unsaved changes it asks the same
question as choosing another team. All four read one state,
`DcfHarnessAgentsTeamsService` (`providedIn: "root"`).

## As the view Team of the orchestration page

`graph.component.ts` (`ngx-decaf-harness-agents-team-graph`) is also the view Team
(`orchestration.view`, panel `agents.team-at-work`, order 30) of the orchestration page. Given
`workspaceId` and `sessionId` (both `input<string | null | undefined>(undefined)`), with `hierarchy`
no longer required, it reads the conversation, the team of its `orchestration` (`hierarchy(teamId)`),
the agent profiles, the tasks of the board and whether the lead runs (`session(sessionId).running`),
and again at each `BOARD_UPDATES` update; an old answer never replaces a newer one. With no
orchestration open, or a team that was deleted, it draws `ngx-decaf-harness-settings-empty`
(`team-view-empty`) with `agents.atWork.empty` or `agents.atWork.gone` and reads nothing.

Under the tree (`team-view-tree`) it draws a settings card `agents.atWork.states` with one line per
agent, the lead first and then in tree order (`team-view-<agentId>`): its name, the reason it waits
or the last activity written with `Intl.RelativeTimeFormat` in the present language
(`agents.atWork.activity`), its task title (`team-view-task-<agentId>`, a clear button that opens
`?task=<id>&view=` on the board, since only the Board view draws the drawer) and its state badge
(`agents.atWork.works` success, `waits` warning, `rests` light).

`helpers/team-state.ts` decides the state (`agentStates`): an agent works on a task of it that is
`in_progress` with `lastActivityAt` (the server answers it only while a run is active), or while
reviewing a task `in_review` with `waiting.on` `reviewer` and `waiting.who` this agent; waits on a
task `in_review`, `blocked` or `in_progress` with no activity; else rests. Of several tasks in the
same state, the one changed last. The lead works while its conversation has a running turn, waits
while its main task is open, else rests. An agent in two places of the tree has one line. Without
`workspaceId` and `sessionId` nothing changes.

Proof: `graph.component.spec.ts` (view Team) and `helpers/team-state.spec.ts`.

