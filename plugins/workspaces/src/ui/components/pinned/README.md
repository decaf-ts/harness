# pinned

`DcfHarnessWorkspacesPinnedComponent` (`ngx-decaf-harness-workspaces-pinned`): the section of the side
menu of the Workspace that lists folded rows, in one-workspace mode. It draws the Pinned section and,
through its optional inputs, the Orchestrations and Agents sections.

## API

- `sessionGroup` (`input.required<IHarnessSessionGroup>`) — the scoped workspace group; its `pinnedRows` are listed
  by default.
- `rows` (`input<readonly IHarnessSessionRow[] | null>`, default `null`) — the rows to draw; absent draws
  `sessionGroup.pinnedRows`.
- `titleKey` (`input<string>`, default `"harness.sessionsList.section.pinned"`) — translation key of the section
  title and the list's accessible name.
- `folded` (`input<boolean | null>`, default `null`) — whether the section is folded; absent follows
  `store.foldedPinned()`.
- `testId` (`input<string>`, default `"sessions-list-pinned"`) — prefix of the section's test ids: `-toggle`,
  `-empty` and `-list`.
- `hideEmpty` (`input<boolean>`, default `false`) — with it and no row, the section draws nothing, not even the
  heading.
- `agents` (`input<boolean>`, default `false`) — draws the Agents section additions: the talk button
  (`sessions-list-agents-add`) with its menu (`sessions-list-agents-menu`, the agents of the workspace), the
  approval question (`sessions-list-agents-approval`), the load failure alert (`sessions-list-agents-error`, with
  Retry that calls `store.loadAgents()`), the empty text `harness.sessionsList.agents.empty` and the five-row cut
  with "Show more" (`sessions-list-agents-more`).
- `toggleEvent` (`output<void>`) — asked to fold or unfold when `folded` is given; the host owns the state.

## Behaviour

- Draws the section header (`<testId>-toggle`, chevron and title) that folds the section: with `folded` bound it
  emits `toggleEvent`, else toggles `foldedPinned` / `handleTogglePinned` of the store. When open, it draws
  either the empty text (`<testId>-empty`, `harness.sessionsList.pinned.empty`) or the list (`<testId>-list`) of
  rows, each drawn by `ngx-decaf-harness-workspaces-row`.
- The Orchestrations section of the list binds `rows` to `group.orchestrationRows`, `titleKey` to
  `harness.sessionsList.section.orchestrations`, `folded` to `store.foldedOrchestrations()`, `testId` to
  `sessions-list-orchestrations` and `hideEmpty` on. With no orchestration the section is absent.
- The list binds `agents` to the Agents section with `rows` = `group.agentRows`, `titleKey` `harness.sessionsList.section.agents`,
  `folded` = `store.foldedAgents()`, `handleToggleAgents()` on toggle and `testId="sessions-list-agents"`; the
  section is drawn only when there is an agent row, an answer or an error. Its talk button opens the menu; the
  first row of the menu is `new-room` (`harness.sessionsList.room.new`, icon `users`), which calls
  `store.newRoom()`; the first agent after it carries a divider and choosing an agent calls `store.talkTo(agentId)`.
  Every row shows the agent name, its state mark and the `agent.on` tooltip. Rooms are in `group.agentRows`, so a
  workspace with a room and no agent still draws the section.
- The host element is `display: contents`.

Spec: `pinned.component.spec.ts`.
