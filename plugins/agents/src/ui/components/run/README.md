# Team run (`ngx-decaf-harness-agents-run`)

The screen of `/studio/team-run`, mounted by `TeamRunPageModel` with no guard.

- `run.component.*` — starts and stops a run of a team (`?team=<id>` in the address, its root chosen as orchestrator) or of a chosen orchestrator, asks and sends the workspace it works in, follows the run through `HARNESS_PAGE_UPDATES`, draws the delegation tree, state, tokens and waiting approvals with a link to the conversation, and asks for the approval PIN or credential first when a wide start answers `401`.
- `conversation.component.*` — the conversation panel of the selected place: messages by role, tool calls and results, delegation and status markers.
- `theme.ts` — Tailwind class slots of both components.
- `harness-agentic-run-page.stories.ts` / `.stories.spec.ts` — the stories under the moved file name.

`helpers/run.ts` turns durable events and live frames into transcript entries and the delegation tree.
