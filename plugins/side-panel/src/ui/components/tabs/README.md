# DcfHarnessSidePanelTabsComponent

Tabbed host of the side panel. Lists the panels registered with
`registerRightPanelEntry` (`../../registry.ts`) as launcher cards and opens them in tabs.

- The app registers the entries and provides `HARNESS_UI_API_BASE` and `HARNESS_UI_API_TOKEN`.
- Entries with `showInLauncher: false` never render a launcher card; they open only through
  `requestRightPanelEntry(id, data?)` from the same registry module.
- An entry may declare `shortcut: 'Mod+P'`. While the panel is mounted, a capture-phase
  document listener handles Ctrl+P or Meta+P without Shift or Alt (so a focused terminal
  cannot swallow it), calls `preventDefault` and requests that entry with a fresh
  `focusRequest` (`files.panel` in the app); it skips when a modal dialog is open and is
  removed on destroy. The root shell watches the same request signal and opens the right
  region or the narrow drawer.
- Host context inputs come from the page registered with `registerRightPanelPage` (`sessionId`,
  `workspaceId`, `workspacePath`) and settings (`defaultEditor`, `apiBaseUrl`, `apiToken`); only names
  listed in the entry's `hostInputs` are forwarded. `workspacePath` is the folder of the session on screen,
  `undefined` until it is known.
- `requestRightPanelEntry(id, data?)` sets `rightPanelRequest` (latest request, watched by the
  root shell to open the right region — or the narrow drawer — on every new request token) and
  `pendingRightPanelRequest` (unserved request). A request instance may carry `side` and `minWidth`:
  the shell grows the docked panel to `minWidth` (never shrinking it, leaving the floating panel), and
  the tab opens beside only once the final panel width the shell gives (`DcfHarnessSidePanelStateService.panelWidth`,
  never a mid-transition measurement) is 560 px or more; under that it stays a tab. A file already open as a tab
  in the pane of the tree moves to the side when `side` is asked again and the pane has room.
  The panel serves the pending request once: it
  opens or activates the entry's tab, forwards `data` as component inputs over the entry's static
  `data`, and calls `acknowledgeRightPanelRequest(token)`. A panel mounted after the request
  serves it; a remounted panel does not serve an already-served request. Requesting an entry
  whose tab is already open activates it and replaces its tab data, so the mounted component
  receives the new inputs (for example a new skill name in `skill.source`).
- The spec (`tabs.component.spec.ts`) proves C35 (opening/activating the tab,
  hidden launcher card, request before mount, remount not re-serving, reopening after close),
  C36 (workspace host inputs forwarded only when listed) and C41 (Mod+P opens one entry tab with a
  new `focusRequest`, Shift/Alt ignored). Run with
  `NO_COLOR=1 npm run test:frontend -- '../../../plugins/side-panel/src/ui/**/*.spec.ts'`.

## Instance tabs

`requestRightPanelEntry(id, data, { key, title })` opens one tab per `key`. Such a tab is
listed only in the session it was opened in (it stays mounted and keeps that workspace's
inputs, also while the user is in another workspace) and stays open when the mounted
component's `canClose()` resolves `false`.

## Entry hooks

All optional on `RightPanelEntry`:

An entry gives `component`, or `loadComponent: () => import(...).then(...)` to keep the body out of the
first load. The loader is asked once when a tab of the entry first exists; the tab shows a loading
state and, on failure, a Retry button. Hooks and requests work before the component is there, and a
plugin keeps them in its light `ui/shell` entry. `injector` creates the body and the title with the injector of the plugin.
While its plugin is off, the tab of an entry with no component shows the "Enable to use" link.

- `newInstance()`: each pick in the launcher opens a new tab; the host gives the component `instanceKey`
  (list it in `hostInputs`).
- `unavailable(openKeys, context)`: text key of why no further tab may open; the card shows it.
  `openKeys` holds the entry's open tabs of the panel on screen and `context` that panel's session
  and workspace.
- `closed(key, context)`: the person closed the tab (cross, Close, Close others, Close all) or its
  session was archived. Once, also without a mounted component; never on a change of session or
  workspace, reload or destroy.
- `tabActions(key, context)`: entries of the tab's right-click menu, above Close.
- `restore(context)`: tabs the server still holds, asked once per session and page load.
- `unsaved(key, context)`: marks the tab, and closing it asks when no component is mounted to ask (plugin off);
  `context.state` is what the tab saved. An update with a
  `workspaceId` changes only that workspace's tabs and recently closed entries.
- `badge(key, context)`: the context lets a count follow the tab's session.
- `loadTitle`: loader of a component drawn after the title of the tab, for a count a plugin draws itself. No
  inputs; asked with the first tab; it draws nothing, not even a box, when it has nothing to say.
- `setRightPanelGuests(entryId, instances)`: tabs the server decides; one guest tab per key in each
  session panel (a guest without `sessionId` goes to the panel on screen), leaving the list never
  calls `closed`, closing one does and keeps it closed in that panel while listed.

## Opening, closing, reopening

- Closing the last tab (of any pane) closes the panel; with the `closeWithLastTab` setting off the panel stays
  open with one "New tab". Opening an empty panel shows one "New tab".
- Open or closed is remembered per session from the person's own action; without one it is open when
  the session has tabs. An empty conversation starts closed, unless the `openInNewConversation` setting is on:
  it then starts open on one "New tab" and keeps it with the first message.
- The first message takes the draft's tabs and open state along; an untouched "New tab" stays behind.
- Right click (or the context menu key) on a tab: Close, Close others, Close all, on the pane of that
  tab. There is no middle click.
- "New tab" lists the last closed tabs of the session, at most the `closedTabs` setting says (8 by default);
  reopening takes one out of the list. A smaller number holds at once.
- A close whose answer comes late removes only the chosen tab, in the session where it was chosen.

## Memory only

Tabs, panes, active tab and open state live in `DcfHarnessSidePanelStateService`, per workspace and
session: they survive a change of session, workspace or route, and are gone after a reload. The 50
workspaces used last are kept.

## Split panes

Drag a tab to a pane edge to split, to its centre or strip to join; an empty pane goes away;
dividers resize with `ngx-decaf-harness-resize-handle`. Panels stay mounted while they move.

- `requestRightPanelEntry(id, data, { key, title, side })`: `side: "right"` opens in the pane beside the
  tab via `besideOf` and, when there is none, splits the tab's own pane; a pane below is never taken.
  `side: "down"` opens in the lower pane (split once, joined afterwards).
- `RightPanelEntry.badge(key?, context?)`: count or short text on the entry's tabs; nothing when empty.
- `hostInputs: ["savedState", "saveState"]`: state kept with the tab while the page lives.
- `hostInputs: ["split", "setSplit"]`: `split` is `true` when the pane of the tab has a pane beside
  it (a pane below is not beside), `false` when it has none but its own pane has another tab to put
  beside, `null` otherwise. `setSplit(true)` opens the tab at the right; `setSplit(false)` joins every
  tab of its pane to the pane beside, and the tab stays the active one. One function per tab.
