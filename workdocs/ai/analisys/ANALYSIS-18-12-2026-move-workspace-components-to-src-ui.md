# Analysis: moving Workspace components from the app to `src/ui/harness`

Date: 18-12-2026. Read-only survey; nothing was moved.

## Rule

`AGENTS.md` (Frontend): harness, gen-ui, slots and agent components live in `src/ui`, imported through
the `@harness/ui`, `@harness/gen-ui`, `@harness/slots` and `@harness/agent` aliases. Look for a ready
component in `src/ui/*` first and change it there. `src/ui` cannot import from `src/frontend/src/app`.

## What happened

The right panel, its registry, the inspector and the stub entries were created under
`src/frontend/src/app/` following the existing `components/workspace-*` pattern. `src/ui/*` was not
checked first. That is a miss against the rule above.

## Existing in `src/ui` that applies

- `harness/workspaces/harness-workspace-files-tab`, `harness-file-preview`,
  `harness-workspace-sessions-list`: the Files card of the launcher should open
  `harness-workspace-files-tab` instead of the stub.
- No launcher or right-panel component exists there.
- `harness/api/harness-api.service.ts` is a second API service next to the app's
  `HarnessApiClient` (1970 lines); overlap not yet compared.

## Dependency survey (imports leaving each folder)

| Folder | Depends on (app side) | Verdict |
|:--|:--|:--|
| `workspace-right-panel` | `plugins/right-panel.registration.ts` only | movable, but only together with the registry |
| `plugins/right-panel.registration.ts` | none | owner decision: stays in the app |
| `shell` | none relative; injects `MenuService`, `PageSlotsService` | needs a check |
| `workspace-panel-stubs` | registry | stays (provisional) |
| `workspace-inspector` | `HarnessApiClient`, `WorkspacePageService`, registry | blocked by services |
| `workspace-chat` | `HarnessApiClient`, `WorkspacePageService`, approval selector | blocked by services |
| `workspace-sidebar`, `workspace-topbar`, `workspace-approval-selector` | `WorkspacePageService` | blocked by service |
| `main`, `settings-menu`, `menu-footer` | `PageService`, `MenuService`, `ThemeModeService`, settings registry | stay in the app |

## Where the logic lives

- `pages/workspace/WorkspacePageModel.ts` has no business logic: it mounts the topbar, sidebar, chat
  and right panel in slots with `@uislot`, and imports the inspector and stub registrations.
- `services/workspace-page.service.ts` (387 lines) holds the shared state and actions: workspaces,
  sessions, open tabs, models, effort, approval mode, `init()` and the `select*` methods. Chat,
  sidebar, topbar, approval selector and inspector all inject it. It also pulls
  `transport/harness-session-transcript` and `AgentChatService` (`@harness/agent`).

## Decisions

1. The registry stays in the app (owner). Consequence: `workspace-right-panel` imports it, so the panel
   cannot move to `src/ui` either unless the registry moves with it.
2. Moving chat, sidebar, topbar, approval selector or inspector means moving `WorkspacePageService`,
   `HarnessApiClient` and the transcript transport, or replacing them with an injection token. That is a
   large refactor and first needs the `HarnessApiClient` vs `harness-api.service.ts` comparison.

## Open items

- Compare `HarnessApiClient` with `src/ui/harness/api/harness-api.service.ts`.
- Check `shell` (`root-shell`, `region-menu`) for movability.
- Wire the Files launcher card to `harness-workspace-files-tab`.
- Right panel currently opens one tab per registered entry on mount; intended behaviour is a single
  launcher tab.
