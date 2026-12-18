# Right panel as a tabbed multi-plugin panel

Date: 2026-12-18. Reference: ZCode desktop app (`/opt/ZCode/resources/app.asar`, read-only copy
extracted under a scratch directory and deleted after the review) and the print
`workdocs/ai/analisys/assets/handoff-18-12-2026-04/02-right-panel-reference.png`.

## 1. What the ZCode panel does

Source: `out/renderer/assets/styles-7PG7NJkP.js` (minified bundle; function names below are the
originals found in the file).

### 1.1 Tab strip (top bar of the side pane)

- A tab strip lives in a 48 px header row with a horizontal scroll viewport
  (`data-side-pane-tabs-viewport`), edge fade masks when the strip overflows and a leading
  tab-overview popover button (`Tt`, lists open and recently closed tabs with search and close
  actions).
- Each tab (`N3n`) is a rounded pill (~138 px, `h-7`) with an icon (per tab type: file, browser
  favicon, terminal, git diff, new-tab launcher, ...) and a truncated title. The active tab uses
  the selected surface (`bg-selected text-foreground`), inactive tabs are transparent with muted
  text and hover twice.
- Close: a small `x` button at the right edge of the tab, always visible on the active tab and
  revealed on hover/focus for inactive tabs; middle mouse button also closes (`onAuxClick`).
  Context menu has close, close other tabs and close all tabs.
- Tabs are drag-reorderable (dnd-kit sortable, `ZM`/`XM` sortable context), and a drag overlay
  shows the dragged tab. Dragging disables the hover card/tooltip.
- Selecting a tab activates it (`Xe`); closing the active tab moves the active state to a
  neighbour; closing the last tab falls back to the launcher or closes the pane.
- New tab: a `+` icon button (`data-side-pane-add-tab-trigger`) at the end of the strip adds a
  `new-tab` launcher tab and activates it (`k()`). The launcher is a regular closable tab
  titled "New tab", so several launcher tabs may exist.
- Keyboard: the bundle relies on the standard buttons (Enter/Space) plus a hidden "tab overview"
  popover for jumping between tabs; arrow-key roving focus is left to the browser. Our
  implementation adds the full WAI-ARIA tabs keyboard model (ArrowLeft/Right, Home/End,
  automatic activation).
- The strip sits below the app top bar (window controls, expand and sidebar toggle) — in the
  harness those controls belong to the shell right bar (`app-shell-right`), which stays
  untouched.

### 1.2 Launcher page ("New tab")

- Search combobox at the top (`new-tab-search`):
  - placeholder "Search files or enter a URL" (or "Search files" when the browser surface is
    unavailable);
  - a URL is detected and offered as "Open website" (first result);
  - workspace files are searched through the file service (12 results, loading/error/retry
    states);
  - recently visited browser URLs from the current workspace follow, filtered by the query;
  - keyboard: ArrowUp/Down move inside the listbox, Enter opens, Escape closes, Home/End.
- "Open" section (`new-tab-tools`): a 1-column (2 columns at `>= 36rem`) grid of tool cards
  (`wA`): 48 px rounded icon tile, bold title, muted description, and an "Open" pill at the
  right. Whole card is a button; opens the tool in the pane. The reference tools are Files,
  Terminal, Browser, Sites, Review, Side conversation.
- "Recently opened" section (`new-tab-recent`): 4/3-ratio preview thumbnails
  (`new-tab-recent-preview`) with title and URL, 8 visible at first plus "Show more", each with a
  remove button on hover. Only rendered when the browser surface is available.
- Below: session-scoped plugin UI recommendations and the app plugins section ("App plugins /
  View all plugins").
- Empty/loading/error states are inline `role="status"` rows inside the results listbox.

### 1.3 Content area

- Every open tab stays mounted; inactive tab panels are hidden (`forceMount` + `hidden`), so
  browser sessions and terminals keep their state while switching tabs.
- The panel content follows the active tab; a tab with no content shows its own empty state.

## 2. Design decision (harness)

**Chosen: a dedicated tab host (`WorkspaceRightPanelComponent`) mounted as the single
`shell.right` entry, fed by a small right-panel plugin registry (`app/plugins/right-panel.registration.ts`).**

Why:

- `shell.right` is a `list` slot and `ngx-decaf-slot-outlet` mounts every deduped entry as a
  sibling, so registering the inspector and the browser as `shell.right` entries renders them
  stacked, never tabbed. Reusing the same `list` slot entries as launcher cards would need the
  shell outlet, the shell right region, `PageSlotsService` or the slot decorator to change —
  all outside this task's scope (the shell and `PageSlotsService` are frozen while other
  delegates work on them).
- The host is therefore the only `shell.right` entry of `WorkspacePageModel` (same docking,
  expand and resize behaviour from the shell). Each panel plugin registers a
  `RightPanelEntry` (`id`, label/description i18n keys, icon, order, standalone component,
  optional input data) through `registerRightPanelEntry()`; the module that imports the plugin
  registration file registers it at load. Inspector and browser register themselves in
  `workspace-inspector.registration.ts` and `browser-panel.registration.ts`, so a new plugin
  only adds its registration file and an import in the page model.
- `DECISION FLAGGED FOR REVIEW: dedicated tab host + panel registry vs reusing shell.right list
  entries as launcher cards — the list slot outlet renders all entries stacked and cannot wrap
  them in a tab host without editing frozen shell/slot files (app.component, ShellRightComponent,
  SlotOutletComponent, PageSlotsService).`

## 3. Behaviour ported

- Tab strip: active pill with icon + title, close button (always on active, hover/focus on
  inactive), `+` button opening a launcher tab; horizontal overflow scroll.
- Launcher tab: filterable "Open" card grid (one card per registered panel entry, icon tile,
  title, description, "Open" pill); selecting a card converts that launcher tab into the plugin
  tab, or activates the existing tab for that plugin and closes the launcher tab.
- Tab lifecycle: closing the active tab activates the next (or previous) tab; closing the last
  tab shows an empty state with a button to open the launcher.
- Content keeps state: every open plugin tab stays mounted and inactive panels are hidden.
- Accessibility: `tablist` / `tab` / `tabpanel` roles with `aria-selected`, `aria-controls`,
  `aria-labelledby`, roving `tabindex`, ArrowLeft/ArrowRight/Home/End navigation, Enter/Space
  activation, labelled icon-only close and `+` buttons, focus-visible outlines.

## 4. Deliberately not ported (no data source in the harness yet)

- "Recently opened" URL/file previews: needs a persisted visit/preview history service.
- URL file search and "Open website": no workspace file-search service is exposed to the
  right panel (the files plugin has its own search); the launcher filter only filters the
  panel cards.
- Tab drag reorder, tab overview popover, recently closed tabs and the "App plugins" footer
  section: deferred; the tab strip scrolls horizontally and the `+` button is the launcher
  entry point.
- The reference top bar window controls / sidebar toggle belong to the shell right bar in the
  harness and are kept as they are.
