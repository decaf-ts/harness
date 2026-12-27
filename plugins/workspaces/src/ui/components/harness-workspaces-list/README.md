# HarnessWorkspacesList (`ngx-decaf-harness-workspaces-list`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Workspaces list of the harness workspace (`plugins/workspaces/src/ui/components/harness-workspaces-list`, entry
`@decaf-ts/harness-workspaces/ui`). It loads the registered workspaces through
`HarnessUiApi.workspaces()` (`GET /workspaces`) and renders the shared toolbar (library
`ngx-decaf-searchbar`, filter select, sort select, "New workspace" button), a library `ngx-decaf-tab` pair
(Cards / Table), and the two views. The component root wraps the content in
`ngx-decaf-container size="large"` > `ngx-decaf-card`, like the settings `main` component.
The Cards tab renders two sections: `Pinned` (only when at least one filtered workspace is
pinned; its own grid) and `All workspaces` (the rest). Each uses the library `ngx-decaf-list` in
infinite mode (pages of 12) with `ngx-decaf-harness-workspace-card` items inside a responsive
3-column grid (1 column narrow); the Table tab renders `ngx-decaf-table` with the same rows
(title, path, updated, actions). Loading, empty and error states use library components.
Every visual class comes from `harnessWorkspacesListTheme` (`theme.ts`); the component
implements `IDecafComponent`, carries `@Dynamic()` and OnPush, and follows the media
service's dark palette.

## Consumer API

```html
<ngx-decaf-harness-workspaces-list
  (sessionStart)="onSessionStart($event)"       <!-- { workspaceId } -->
  (workspaceDeleted)="onDeleted($event)"        <!-- workspaceId -->
  [className]="extra"
  [enableDarkMode]="true"
/>
```

| Member | Kind | Contract |
| --- | --- | --- |
| `sessionStart` | output | Emits `{ workspaceId }` when a workspace's start action runs, then navigates to `/workspace?workspaceId=<id>` through the Angular router. |
| `workspaceDeleted` | output | Emits the deleted workspace id after `DELETE /workspaces/:id` succeeds. |
| `workspaces` | signal | Registered workspaces from `GET /workspaces`. |
| `filteredSorted` | computed | Search (title/path), filter (`all`, `withSessions`, `withoutSessions`) and sort (`updatedDesc`, `updatedAsc`, `titleAsc`). |
| `activeTab` | model | Selected tab: `0` cards, `1` table. |
| `uid` | input, generated | Unique `IDecafComponent` instance id. |
| `locale` / `refreshing` | models | Shared `IDecafComponent` state. |
| `className` | input | Caller classes appended to the root slot. |
| `enableDarkMode` | input | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

`HarnessWorkspaceCardComponent` (`ngx-decaf-harness-workspace-card`) is the dynamic item
renderer: it accepts `item`/`model` (`WorkspaceView`), renders an `ngx-decaf-card` with the
title, pin (bookmark) toggle (persisted in `localStorage` under `dcfh.workspace-favorites`,
accented when pinned), `Code` badge, formatted updated timestamp, monospace path and
right-aligned `Excluir` / `Iniciar sessão` buttons, and bubbles `startEvent` / `deleteEvent` /
`pinEvent` through the list's `listenEvent`. The `Start Session` button overrides the library
primary solid fill with the harness primary pair
(`bg-[var(--dcf-harness-color-primary)]` / `text-[var(--dcf-harness-color-primary-contrast)]`,
`theme.startButtonTheme`) so text contrast stays at least 4.5:1 in both palettes.

## New workspace action

The toolbar row ends with a primary `ngx-decaf-button` (`data-testid="new-workspace-open"`,
`harness.workspaces.new`, styled by `theme.startButtonTheme`); on wide screens the flexible search
pushes it to the right edge. A click sets `createOpen` and renders
`ngx-decaf-harness-new-workspace-dialog` in place (no navigation). The dialog sits outside the
container and card at the end of the template; `createdEvent` runs `handleWorkspaceCreated`, which
reloads `GET /workspaces` so the new workspace appears. Cancel closes it without reloading.

## Delete and state contracts

`Excluir` opens the library confirm modal (`presentModalConfirm` with the translated title and
message) and calls `HarnessUiApi.deleteWorkspace(workspaceId)` (`DELETE /workspaces/:id`) only
when the dialog dismisses with role `confirm`; the row is removed locally and
`workspaceDeleted` emits. A failed request shows `workspaces-list-action-error` and keeps the
row. The cards infinite list is recreated whenever the filtered records change, so the page
cursor resets on search/filter/sort.

## Translation keys

App-catalog keys under `harness.workspaces.list.*`: `searchPlaceholder`, `loading`, `empty`,
`emptyFiltered`, `loadError`, `filter.{all,withSessions,withoutSessions}`,
`sort.{updatedDesc,updatedAsc,titleAsc}`, `tab.{cards,table}`, `kind.code`, `pinned`, `all`,
`pin.{pin,unpin}`, `favorite.{add,remove}`, `delete`, `startSession`, `deleteTitle`, `deleteConfirmMessage`
(single-brace `{title}` interpolation), plus `harness.workspaces.list.table.title` and
`harness.workspaces.list.table.<column>.label` for the table headers and caption
(`workspaceTitle`, `workspacePath`, `workspaceUpdated`, `workspaceStart`, `workspaceRemove`).

## Gotchas

- **Dynamic item registration**: `HarnessWorkspacesList.ngxProviders` keeps the value import
  of `HarnessWorkspaceCardComponent` alive so its `@Dynamic()` registration exists before the
  list materializes the card tag. Do not remove the import.
- **Table action columns**: the library table renders action columns through mapped cells with
  `children` click handlers (the built-in CRUD icons only navigate routes). The handlers read
  the raw record from the 5th handler argument and dispatch start/delete.
- **Forced overrides stay in the component SCSS**: the responsive card grid targets the
  library `ion-list` inside the non-BEM `.dcf-harness-workspaces-grid` hook; Tailwind
  utilities cannot reach that internal element. The card entrance keyframes
  `dcf-harness-workspaces-enter` live in the component SCSS for the same reason.
- **Palette only**: theme slots are literal Tailwind class strings with `dark:` pairs; the
  app Tailwind `@source` includes `../../ui/harness/**/*.{html,ts}` so the classes compile.

## Spec

No bespoke spec is included in this step (delegate task instructed no tests).

## Spec

```bash
npm run test:frontend -- '../../../plugins/workspaces/src/ui/components/harness-workspaces-list/*.spec.ts'
```

`harness-workspaces-list.component.spec.ts` proves the toolbar placement of the New workspace
button, the in-place open without navigation, the reload after creation and the cancel path.
