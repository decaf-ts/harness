# pinned

`DcfHarnessWorkspacesPinnedComponent` (`ngx-decaf-harness-workspaces-pinned`): the section of the side
menu of the Workspace that lists folded rows, in one-workspace mode. It draws the Pinned section and,
through its optional inputs, the Orchestrations section.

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
- `toggleEvent` (`output<void>`) — asked to fold or unfold when `folded` is given; the host owns the state.

## Behaviour

- Draws the section header (`<testId>-toggle`, chevron and title) that folds the section: with `folded` bound it
  emits `toggleEvent`, else toggles `foldedPinned` / `handleTogglePinned` of the store. When open, it draws
  either the empty text (`<testId>-empty`, `harness.sessionsList.pinned.empty`) or the list (`<testId>-list`) of
  rows, each drawn by `ngx-decaf-harness-workspaces-row`.
- The Orchestrations section of the list binds `rows` to `group.orchestrationRows`, `titleKey` to
  `harness.sessionsList.section.orchestrations`, `folded` to `store.foldedOrchestrations()`, `testId` to
  `sessions-list-orchestrations` and `hideEmpty` on. With no orchestration the section is absent.
- The host element is `display: contents`.

Spec: `pinned.component.spec.ts`.
