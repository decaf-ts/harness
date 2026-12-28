# Agents teams

The Team tab of the agents settings: `list.component` (the teams as tabs on the left),
`pane.component` (the selected team: header, graph, chosen agent, the block "How the team works"
and team details), `graph.component` (the one editable graph of who calls whom) and
`new-team.component` (the New team window). The chosen place carries its name, instructions,
reviewer and failure rule; the team carries its reviewer, who approves a subtask and the main
task, how the work is delivered, review rounds, tasks at once and the rules for every agent. An
empty number means the default with the placeholder `agents.team.rules.default`; a cleared field
is sent as `null` and an unchanged field is not sent. All four read one state,
`DcfHarnessAgentsTeamsService` (`providedIn: "root"`).
