# HarnessWorkspaceSessionsList (`ngx-decaf-harness-workspace-sessions-list`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Reusable sessions list of the harness workspace surface (`src/ui/harness`, entry
`@harness/ui`). It supports two modes: **scoped** when `workspaceId` is set (workspace
header with folder icon and title, Fixadas and Sessões sections, local title search) and
**all-workspaces** when `workspaceId` is `null` (one foldable group per workspace in host
order plus an ungrouped bucket). In scoped mode the header title becomes a workspace
selector dropdown when `workspaceOptions` has more than one entry; picking an option emits
`workspaceSelected` (with one entry or none the title stays plain and non-interactive). It
self-loads `workspaces` and `sessions` through `HarnessUiApi`, hides archived sessions by default
and offers show/only archived filters plus row-menu archive and unarchive, maps
workspace activity (`running`/`waiting` as separate fields, with pending questions/approvals as
`waiting`) onto row marks, applies the tab's live notices, and keeps all interaction state
local (section/group fold, 5-row overflow, search box, selector menu; nothing is persisted).
The "Orquestração" pill is hidden unless `showOrchestration` is true. Styling comes from
`harnessWorkspaceSessionsListTheme` (`theme.ts` with the non-BEM `dcf-harness-sessions-list` root
and Tailwind utilities plus `dark:` pairs; `hostFull` is bound on section toggles and overflow
controls and `rowButtonHost` on session rows and search-result button hosts so they grow beside the
in-flow row action); the component implements `IDecafComponent`, carries `@Dynamic()` and
OnPush, and follows the media service's dark palette.

## Consumer API

```html
<ngx-decaf-harness-workspace-sessions-list
  [workspaceId]="workspaceId()"          <!-- string | null; null = all workspaces -->
  [workspaceOptions]="workspaceOptions()" <!-- [{ workspaceId, label, path? }] -->
  [activeSessionId]="activeSessionId()"  <!-- highlighted row -->
  [showOrchestration]="false"            <!-- pill hidden by default -->
  [headerActions]="true"                 <!-- scoped header search/refresh/new buttons -->
  [searchResultLimit]="50"
  (sessionSelected)="onSelect($event)"   <!-- { sessionId, workspaceId? } -->
  (newSession)="onNew($event)"           <!-- { workspaceId? } -->
  (workspaceSelected)="onWorkspace($event)" <!-- { workspaceId? } -->
  (orchestrationClick)="onOrchestrate($event)" <!-- { workspaceId } -->
  (sessionArchived)="onArchived($event)" <!-- { sessionId } -->
  (sessionUnarchived)="onUnarchived($event)" <!-- { sessionId } -->
  (refreshDone)="onRefreshed()"
/>
```

| Member | Kind | Contract |
| --- | --- | --- |
| `workspaceId` | input, default `null` | Non-null scopes to that workspace (sessions from `workspace.sessionIds` union matching `workspaceId`); null groups every workspace. |
| `workspaceOptions` | input, default `[]` | Scoped header selector choices (`{ workspaceId, label, path? }`); two or more turn the title into a dropdown that emits `workspaceSelected`; zero or one keeps the plain title. |
| `activeSessionId` | input, default `null` | Marks the row/search result inner button with `aria-current="true"` and the selected fill. |
| `showOrchestration` | input, default `false` | When false nothing of the Orchestration pill is rendered; when true the pill emits `orchestrationClick`. |
| `headerActions` | input, default `true` | When true the scoped header renders the search, refresh and new-session buttons; when false only the workspace selector (or plain title) renders and the three buttons are absent from the DOM. Other hosts keep the default. |
| `searchResultLimit` | input, default `50` | Cap of local search results; overflow renders the `search.hasMore` status line. |
| `sessionSelected` | output | Row or search result click: `{ sessionId, workspaceId? }`. |
| `newSession` | output | Header new-session button: `{ workspaceId? }`. |
| `workspaceSelected` | output | Scoped header selector option pick, multi-mode group header click or the first group's 4th switch icon (only when that group has a workspace id): `{ workspaceId? }`. |
| `orchestrationClick` | output | Pill click with the owning workspace id. |
| `sessionArchived` | output | Emitted after a session is archived from the row menu or the stop-and-archive confirmation: `{ sessionId }`. |
| `sessionUnarchived` | output | Emitted after an archived session is restored from the row menu: `{ sessionId }`. |
| `refreshDone` | output | Emitted after a manual refresh/retry completes (success or failure). |

Public methods: `refresh()` reloads `workspaces()` + `sessions()` and emits `refreshDone`;
`focusSearch()` expands and focuses the inline search box; `handleToggleSearch()` opens the
search box focused or closes it and clears the query. Signals `workspaces`, `sessions`,
`pinnedSessionIds`, `loading`, `error`, `query`, `searchExpanded`, `foldedPinned`,
`foldedSessions`, `groupKey`-keyed map signals and `groups`/`scopedGroup`/`searchResults`
computeds are exposed for hosts and specs. `className`, `uid`, `locale`, `refreshing` and
`enableDarkMode` complete the `IDecafComponent` surface.

## Behaviour contracts

- **Relative time** (`relativeTime` in `harness-session-list.model.ts`): `< 60 s` `now`,
  `< 1 h` minutes, `< 24 h` hours, `< 30 d` days, `< 365 d` months (30-day months), else years
  (365-day years), all floored; invalid timestamps render an empty string.
- **Scoped mode**: header title is a workspace selector when `workspaceOptions` has more than one
  entry (dropdown `ngx-decaf-dropdown` with checked active item and `workspace.selector.aria`
  label); otherwise it is a plain title with no chevron. The selector flexes to the full header
  row when the header actions are hidden (`headerActions=false`), and the trigger and its title
  span carry the full workspace name as `title`; the dropdown spans the selector row. The
  dropdown has a search field on top (same look as the panel of `chat-model-selector`) and the
  list below, which scrolls inside the panel. The field filters by name and path ignoring case,
  takes the focus on every opening and starts empty. The arrows walk the list, ArrowUp on the
  first item returns to the field, Enter in the field picks the first match, Escape closes and
  returns the focus to the trigger. The focus is set in the `read` phase of `afterNextRender`,
  because `ngx-decaf-dropdown` focuses its first item in the same render (do not regress). Fixadas
  (collapsible, starts open, empty text `pinned.empty`) then Sessões (collapsible, starts open,
  5 ordinary rows with overflow `sessions.expand` / `sessions.collapse`, blank rows always shown
  and not counted). The search button is disabled when the scope has no sessions.
- **Forks and rewinds** (`nestForkedRows`): a session with `origin: "fork"` renders directly below
  the row of its `parentSessionId`, indented by its level (`rowIndent`, 16 px per level, capped at
  4), with one `git-branch` icon and the hidden label `session.forked`; `data-depth` and
  `aria-level` carry the level. Forks nest recursively and per list (Fixadas and Sessões
  separately); a fork whose source is not in the list stays at the top level and keeps the icon.
  A source and its forks are listed at the place of the most recent of them.
  Nested rows do not count toward the 5-row limit: they show or hide with their top-level row.
  Sessions with `status: "archived"` are hidden under the default view filter, so a session with
  `origin: "rewind"` takes the place of its source and its fork relation: the rewind of a fork
  keeps the nesting and the icon, and the forks of a rewound source nest below the row that
  continues it (`conversationStart` follows any number of rewinds through the archived sessions
  of `GET /sessions`). Under the show/only archived filters archived rows render in place, grayed
  and without a pin, and are not openable.
- **All-workspaces mode**: host workspace order, foldable group headers (folder/chevron hover
  swap), no Pinned section (reference parity), 5-row collapse per group, ungrouped bucket
  trails, new-session button per workspace group, first group hosts search/refresh/4th button.
- **Archive and archived view**: each session row has a `...` actions menu (`ngx-decaf-harness-menu`)
  offering `Archive session` or `Unarchive session`. The action stays hidden until the row is
  hovered, focused, its menu is open or the pointer is coarse (touch); while it shows, the relative
  time hides and the action takes its own space in the row flow so the title truncates before it.
  At rest the row keeps the previous list geometry (`px-2`, full title and time; no width is
  reserved while the action is hidden). The header view options trigger renders
  even with `headerActions=false`; its `ngx-decaf-harness-menu` lists `Hide archived` (default), `All conversations
  (show archived)` and `Archived only`. Archived rows are grayed, drop their pin, keep their
  status slot empty and cannot be opened (clicking shows `archivedNotOpenable`). `Archived only`
  hides Pinned and renders the empty state (`archived.empty`, `archived.viewOthers` returns to
  the default filter). Archiving calls `HarnessUiApi.archiveWorkspaceSession(sessionId)`; a 409
  `WORKSPACE_SESSION_ACTIVE` opens the shared `ngx-decaf-harness-modal` "Stop and archive this
  session?" listing the activity lines reported by the error `activity` (turn, sub-agents with
  their own names, background jobs, schedules as scheduled reminders, other; one line per item
  with each item's label) with Cancel autofocus,
  Escape/mask dismissal, a pending status and inline error. Confirm calls
  `archiveWorkspaceSession(sessionId, { stopActivity: true })`, adds the archived id locally,
  closes and emits `sessionArchived`; the sidebar then calls
  `WorkspaceService.forgetArchivedSession(sessionId)` (right panel tab, draft, queue and topbar
  tab, then a new empty conversation). Unarchive calls `unarchiveWorkspaceSession(sessionId)`,
  updates the local archived set and emits `sessionUnarchived`. No permanent delete entry is
  offered because the reference row menu has none.
- **Search**: local case-insensitive substring over session title and workspace title, NUL
  stripped, capped at 500 UTF-16 code units without splitting a surrogate pair, recency
  sorted, blank excluded and archived included only while the view filter shows them, results
  replace the list; `Escape` clears and collapses, the clear button clears and refocuses.
- **Data gaps**: the API exposes no pinned ids, pin/unpin, rename or read-state; `pinnedSessionIds`
  stays empty (Fixadas renders the empty text). The row menu offers archive/unarchive; rename,
  pin and permanent delete are absent.
- **Live notices** (`workspace-session-notices.ts`): `session-live` carries the whole state of a
  session (`running`, `waiting`) and the order of its reading (`rev`); the workspace activity has
  the same `rev`, and the higher one is right, whatever arrives first. A session of no workspace
  has no loaded state, so a load drops its mark until its next notice;
  `session-removed` moves the row into the local archived set (leaving the default view and
  clearing the open conversation's right panel, draft, queue and tab through
  `WorkspaceService.forgetArchivedSession`); `session-created`/`session-title` read that one session and
  skip reads the notice itself says are outside the list (another workspace or a child session
  with `origin` `subagent`/`agentic`/`workflow`). Reads are coalesced per session, a read older
  than a newer notice for that session is dropped, and a read answer older than a newer load is
  dropped. Rows that change during a list load are changed again on its answer; a
  newer load wins over an older one; a restored session is removed from the stale archived set
  before its row shows. A row keeps `running` and `waiting` separately; its single `status`
  shows `waiting` over `running` over `idle`.

## Gotchas

- Do not fake pin/unpin state; `pinnedSessionIds` is an input to the model only.
- The Orchestration pill must stay hidden by default: render it only under
  `showOrchestration() && workspaceId`.
- The 4th header icon renders only in all-workspaces mode on the first workspace group and emits `workspaceSelected` with that group's id; it never navigates (no router usage). Scoped mode has no 4th button; workspace switching goes through the header selector (`workspaceOptions` + `workspaceSelected`).
- The selector menu resets on `workspaceId` changes and after picking an option; the list never injects an app service and only emits `workspaceSelected`.
- **Controls are library components.** The search box renders through `ngx-decaf-input` with a
  visually hidden `ngx-decaf-label` (`<uid>-search`); the rows, section toggles and action icons
  render through `ngx-decaf-button` (`[unstyled]`, `[ariaLabel]`, `[ariaExpanded]`). Session and
  search-result rows carry `role="listitem"` and `aria-current` on the inner focusable `<button>`
  through `harnessInnerAria`, while `data-testid` stays on the `ngx-decaf-button` host.

## Tests

`harness-session-list.model.spec.ts` covers the pure helpers and
`harness-workspace-sessions-list.component.spec.ts` covers the rendered modes, search, fold,
overflow, outputs, theme slots, dark palette, `IDecafComponent` surface and axe A/AA.
