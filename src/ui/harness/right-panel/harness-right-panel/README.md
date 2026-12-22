# HarnessRightPanelComponent

Tabbed host of the Workspace page `right` slot. Lists the panels registered with
`registerRightPanelEntry` (`right-panel.registry.ts`) as launcher cards and opens them in tabs.

- The app registers the entries and provides `HARNESS_UI_API_BASE` and `HARNESS_UI_API_TOKEN`.
- Entries with `showInLauncher: false` never render a launcher card; they open only through
  `requestRightPanelEntry(id, data?)` from the same registry module.
- `requestRightPanelEntry(id, data?)` sets `rightPanelRequest` (latest request, watched by the
  root shell to open the right region — or the narrow drawer — on every new request token) and
  `pendingRightPanelRequest` (unserved request). The panel serves the pending request once: it
  opens or activates the entry's tab, forwards `data` as component inputs over the entry's static
  `data`, and calls `acknowledgeRightPanelRequest(token)`. A panel mounted after the request
  serves it; a remounted panel does not serve an already-served request. Requesting an entry
  whose tab is already open activates it and replaces its tab data, so the mounted component
  receives the new inputs (for example a new skill name in `skill.source`).
- The spec (`harness-right-panel.component.spec.ts`) proves `[C35]`: opening/activating the tab,
  hidden launcher card, request before mount, remount not re-serving, and reopening after close.
  Run with `NO_COLOR=1 npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts'`.
