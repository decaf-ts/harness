# Team tab (`ngx-decaf-harness-agents-tree`)

The Team tab of Settings > Agents: the persisted teams (hierarchies) and the places (nodes) of each.

- `tree.component.*` — the container: the list of teams, the create and metadata forms, the team-delete question and the discard question. It reads and writes through `AGENTS_TRANSPORT` and hosts the two panels below.
- `graph.component.*` — the editable graph of the selected team (`helpers/tree.ts` lays it out) and the side panel to select a place, move it among its siblings, edit its label and instructions, and remove its subtree after a question. It stores nothing: it emits `reorder`, `saveNode` and `removeNode` to the container.
- `resolved.component.*` — the resolved preview of the team with its persona, model, provider, tools and place instructions; Refresh asks the container to resolve it again and "Run this team" opens `/studio/team-run?team=<id>`.
- `theme.ts` — Tailwind class slots of the three components.
- `harness-agent-hierarchy-page.stories.ts` / `.stories.spec.ts` — the stories of the tab under the moved file name.

Copy, validation issues (422) and errors follow the same rules as the other screens of the plugin.
