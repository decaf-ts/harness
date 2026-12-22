# HarnessRightPanelComponent

Tabbed host of the Workspace page `right` slot. Lists the panels registered with
`registerRightPanelEntry` (`right-panel.registry.ts`) as launcher cards and opens them in tabs.

- The app registers the entries and provides `HARNESS_UI_API_BASE` and `HARNESS_UI_API_TOKEN`.
- Entries with `showInLauncher: false` never render a launcher card; they open only through
  `requestRightPanelEntry(id, data?)` from the same registry module.
- An entry may declare `shortcut: 'Mod+P'`. While the panel is mounted, a capture-phase
  document listener handles Ctrl+P or Meta+P without Shift or Alt (so a focused terminal
  cannot swallow it), calls `preventDefault` and requests that entry with a fresh
  `focusRequest` (`files.panel` in the app); it skips when a modal dialog is open and is
  removed on destroy. The root shell watches the same request signal and opens the right
  region or the narrow drawer.
- Host context inputs come from the active workspace and settings: `sessionId`, `workspaceId`,
  `workspacePath`, `defaultEditor`, `apiBaseUrl` and `apiToken`; only names listed in the
  entry's `hostInputs` are forwarded.
- `requestRightPanelEntry(id, data?)` sets `rightPanelRequest` (latest request, watched by the
  root shell to open the right region — or the narrow drawer — on every new request token) and
  `pendingRightPanelRequest` (unserved request). The panel serves the pending request once: it
  opens or activates the entry's tab, forwards `data` as component inputs over the entry's static
  `data`, and calls `acknowledgeRightPanelRequest(token)`. A panel mounted after the request
  serves it; a remounted panel does not serve an already-served request. Requesting an entry
  whose tab is already open activates it and replaces its tab data, so the mounted component
  receives the new inputs (for example a new skill name in `skill.source`).
- The spec (`harness-right-panel.component.spec.ts`) proves C35 (opening/activating the tab,
  hidden launcher card, request before mount, remount not re-serving, reopening after close),
  C36 (workspace host inputs forwarded only when listed) and C41 (Mod+P opens one entry tab with a
  new `focusRequest`, Shift/Alt ignored). Run with
  `NO_COLOR=1 npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts'`.
