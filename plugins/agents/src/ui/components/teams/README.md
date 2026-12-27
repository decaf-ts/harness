# Agents teams

The Team tab of the agents settings: `list.component` (the teams as tabs on the left),
`pane.component` (the selected team: header, graph, chosen agent and team details),
`graph.component` (the one editable graph of who calls whom) and `new-team.component` (the New team
window). All four read one state, `DcfHarnessAgentsTeamsService` (`providedIn: "root"`).
