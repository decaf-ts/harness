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
phases are sent as `null` and an unchanged field is not sent. All four read one state,
`DcfHarnessAgentsTeamsService` (`providedIn: "root"`).
