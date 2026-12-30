# harness-workspace-session (undrawn)

`HarnessWorkspaceSessionPage` (`ngx-decaf-harness-workspace-session`): the `/workspaces/:workspaceId` detail
screen. No route, slot or template draws it today; it is kept in `undrawn/` until the owner decides (see `../README.md`).

## Behaviour

- Reads the workspaces and the selected session from `HarnessUiApi` (`GET /workspaces`, `GET /sessions/:id/events`,
  `GET /ai/cost`) and renders a read-only transcript (text, reasoning, tool cards, inline diffs) beside the Run graph,
  Files, Usage and Checks inspector tabs.
- Test ids `workspace-session-page`, `workspace-session`, `workspace-session-tab-*`, `workspace-session-changed` and
  `workspace-session-check` are its verification contract.
- Styles in `theme.ts` (`harnessWorkspaceSessionTheme`) and `harness-workspace-session.page.scss`.

Spec: `harness-workspace-session.page.spec.ts`; stories: `harness-workspace-session-page.stories.ts`.
