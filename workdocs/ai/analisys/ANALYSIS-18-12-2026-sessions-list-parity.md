# Sessions list parity spec — `harness-workspace-sessions-list`

Date: 2026-12-18. Owner reference: left sessions panel of the engine page (`:3080`), screenshot
`workdocs/ai/analisys/assets/sessions-list/00-reference-print.png` (389×261 px). Target: a
reusable `@harness/ui` component replacing the sessions-list half of
`src/frontend/src/app/components/workspace-sidebar/`, with optional workspace scoping and an
input-gated (default hidden) "Orquestração" pill.

## 0. Evidence and live observation

- Live observation attempted with Playwright against
  `http://localhost:3080/#/engine?workspace=8d7baf0d-c172-450d-9416-4866f2b32118`. The page
  stops at the Sktai login gate (`Entrar no Sktai`, fields `Usuário`/`Senha`, button `Entrar`).
  No credentials were entered, no cookies/profile used, no gate bypassed. **Everything in §1–§2
  about the reference authenticated page is source-derived**, not measured live.
- Reference source (read-only) was read from `/home/demerson/development/saaskit/harness`:
  `DSH` = `dsh/` (the plugin aggregate loaded on `:3080`, including the scoped fork
  `src/core/overrides/workspace-sidebar/client/`), `ENG` =
  `engine/packages/client/` (shared workspace browser, ui-workspace, ui-primitives, theme).
- Our side: no source file was modified. Only this document (and, if ever needed, screenshots
  under `assets/sessions-list/`) is written by this task.

## 1. Reference behaviour specification

### 1.1 Container, scrolling and list rhythm

- Wide browser root: flex column, `min-height: 0`, `flex: 1`, right padding
  `--dsh-sidebar-inline-padding` (12 px in the dsh shell override:
  `DSH/src/core/overrides/sidebar-left/client/SidebarRoot.module.css:4,10`); sidebar column is
  280 px default (`DSH/src/web-pages/client/PageShell.module.css:8,12`).
- List area: `margin-left: -4px`, `padding-left: 4px`, `margin-right` cancels the shell inline
  padding; the scrolling list itself is `overflow-y: auto`, `padding-bottom: 16px`,
  `scrollbar-gutter: stable`, 8 px themed scrollbar with 2 px offset; bottom fade is removed
  (`display: none`) (`DSH/src/core/overrides/workspace-sidebar/client/WorkspaceBrowser.module.css:179-243`).
- Row/section vertical rhythm: `2px` between consecutive children in a group / flat list /
  search results; `4px` between workspace groups (`WorkspaceBrowser.module.css:245-270`).
- No pagination or virtualization: all rows are rendered inside the scroll container; large
  lists are bounded visually by a 5-row collapse per group (§1.5).

### 1.2 Header row (project row / scoped fixed header)

Screenshot top row: folder icon, workspace name, `Orquestração` pill, then four icon buttons
(search, new session, view options, switch workspace).

- Row: `display: flex`, `align-items: center`, `height: 34px`, `padding: 0 8px`, `gap: 6px`,
  `border-radius: 8px`, color `label-primary`, user-select none
  (`DSH/.../Rows.module.css:1-11,93-97`).
- Scoped/fixed variant: not foldable (`cursor: default`, no hover background); the folder icon
  stays visible instead of swapping to the chevron; row actions are always visible
  (`Rows.tsx:322-355`, `Rows.module.css:454-465,516-522`; fixed sets `rowActionsVisible` in
  `Rows.tsx:323-329`).
- Leading folder icon: 16 px (`IconFolderOpenMedium`/`IconFolderCloseMedium`, default artwork
  size 16; `Rows.tsx:343-347`; `ENG/.../ui-primitives/src/client/icons/artwork.ts:87-88`). In
  non-scoped groups, hovering swaps folder → filled chevron triangle (14 px, rotates 90° from
  closed to open over 150 ms; `Rows.module.css:221-239`, `Rows.tsx:343-352`).
- Title: flex 1, `min-width: 0`, single line ellipsis, 14 px / 20 px
  (`Rows.module.css:241-256`). No explicit title-attribute tooltip in the row.
- Scoped project header hover card: 500 ms dwell shows dark card with workspace title, abbreviated
  cwd and creation time; copy button copies cwd (`Rows.tsx:70-84,281-456`;
  `ENG/.../ui-primitives/src/client/HoverCard.tsx:61-86`).

#### "Orquestração" pill

- Reference renders `OrchestrationEntry` only when `git.status(path)` resolves ok and the
  workspace path is a git repository (`DSH/src/orchestration/client/OrchestrationEntry.tsx:19-24`;
  `DSH/src/tools/git-graph/client/api.ts:50-54`). Otherwise it renders nothing.
- It is a `Button variant="outline" size="sm"` (`OrchestrationEntry.tsx:23`): height 28 px,
  font 12 px / 18 px, padding `0 10px`, radius 6 px
  (`ENG/.../ui-primitives/src/client/Button.module.css:2-16,28-34`), transparent background with
  inset 0.5 px outline (`Button.module.css:55-66`), label from orchestration locale `settings`:
  en `Orchestration`, pt `Orquestração` (`DSH/src/orchestration/client/locales.ts:5,11`;
  bound at `DSH/src/orchestration/client/index.tsx:48`).
- Click navigates to `#/orchestration?workspace=<workspaceId>` (`OrchestrationEntry.tsx:23`).
- **Owner rule for our component:** hidden by default. Expose an input flag (proposed
  `showOrchestration`, default `false`) and an `orchestrationClick` output. When enabled it
  renders the same pill before the icon buttons; we have no `/git/status` endpoint, so
  availability is host-controlled (not probed by the component).

#### Search button

- `RowSearchControl` in scoped `boxBelow` mode renders only a 20×20 button (radius 4 px), icon
  `search-outline` at 14 px, tertiary color, hover background `interactive-bg-hover` + primary
  color; `aria-label = search.sessions.aria`, `aria-expanded` reflects the inline search box
  (`Rows.tsx:134-184`; `Rows.module.css:103-131`; sizes from
  `ENG/.../ui-primitives/src/client/icons/artwork.ts:29`).
- Disabled when the scoped workspace has zero sessions (`WorkspaceBrowser.tsx:614-619`,
  `Rows.module.css:524-529`).
- Click in `boxBelow` mode: if expanded, clears query; always toggles expanded
  (`Rows.tsx:172-181`). Expanded state puts the search box under the project header
  (`SearchBox`, §1.8).
- No custom tooltip component on this button; the accessible name is the aria-label.
- It has no visible "refresh" action. Data updates come from the live Host workspace/session
  stores; the guessed "refresh/new" button in the prompt is the **new session** button below.

#### New session button

- 16×16 button (radius 4 px), `TablerIcon name="message-circle-plus" size={16}`,
  `aria-label = actions.newSession.aria` → en `New session in {name}`, pt
  `Nova sessão em {name}` (`Rows.tsx:408-422`; `Rows.module.css:421-438`;
  `engine/.../ui-workspace/src/client/locales.ts:264`).
- Click: expands the workspace group and starts a new frontend session in that workspace; the
  scoped composition waits up to 3000 ms for main-view retention and then navigates to the new
  session (`WorkspaceBrowser.tsx:630-635`; `DSH/.../workspace-sidebar/client/index.ts:94-116`).
- No tooltip component; no row-visible shortcut badge.

#### View options button (the filter/settings glyph: sliders)

- Button 28×28, radius 50%, transparent, color `label-secondary`, hover
  `interactive-bg-hover` (`WorkspaceBrowser.module.css:17-35`); icon
  `personalization-outline` 16 px (`WorkspaceBrowser.tsx:186-198`;
  `artwork.ts:84`). Custom `Tooltip` label `viewOptions.label` (en `View options`, pt
  `Ver opções`), side bottom, 500 ms delay (`WorkspaceBrowser.tsx:186`;
  `ui-workspace/src/client/locales.ts:171`, pt 1016).
- Menu (portal, aligned end, dense; avoids header overflow clipping;
  `WorkspaceBrowser.tsx:127-201`):
  - Scoped mode (`hideGroup=true`): label `Sort by` (`orderBy.label`), items `Manual`
    (`orderBy.manual`) and `Last updated` (`orderBy.updated`); separator; `Rename`
    (`rename`, edit icon); `Delete workspace` (`delete.workspace`, trash icon, danger). Selected
    ids `[groupBy, orderBy]`.
  - Multi-workspace mode: label `Group by` (`groupBy.label`), `Workspace` (`groupBy.workspace`),
    `In one list` (`groupBy.flat`); separator; `Sort by` (`orderBy.label`), `Manual`,
    `Last updated`.
  - Strings: `ui-workspace/src/client/locales.ts:27-39,171-185` (en), `1004-1017` (pt);
    `DSH/.../workspace-sidebar/client/locales.ts:21,57` for `orderBy.label` fork copy.
- Changing order writes the view store; switching to manual copies current orders; drag reorder
  (§1.5) selects manual (`ENG/.../ui-workspace/src/client/stores.ts:101-105,121-126`).

#### Switch workspace button

- Same 28×28 circle button; icon `switch-horizontal` 16 px; `Tooltip` label
  `switchWorkspace.label` (en `Switch workspace`, pt `Trocar de workspace`), 500 ms delay
  (`WorkspaceBrowser.tsx:205-251`; `DSH/.../workspace-sidebar/client/locales.ts:37,73`).
- Hidden when there is only one workspace (`others.length === 0` → `null`,
  `WorkspaceBrowser.tsx:214-215`).
- Menu lists the other workspaces by title; selecting sets the engine hash to
  `#/engine?workspace=<targetId>`, dropping any session param (`WorkspaceBrowser.tsx:222-230`).

#### Shortcut catalog (source-derived caveat)

- ui-workspace registers `session.new` (desktop `Mod+N`, web `Mod+Alt+N`), `session.search`
  (`Mod+K`, web `Mod+Alt+K`), `workspace.add` (`Mod+O`), `session.rename` (`Mod+Alt+G`),
  `session.fork` (desktop `Mod+Alt+F`, web `Mod+Shift+F`), `session.archive` (desktop
  `Mod+Shift+A`, web `Mod+Alt+A`), `session.toggleRead` (`Mod+Shift+U`)
  (`ENG/.../ui-workspace/src/client/shortcuts.ts:90-161`).
- However, in the scoped fork composition the browser's shortcut request hooks are inert stubs
  (`requestSearch: () => {}`, `requestAddWorkspace: () => {}` and an inert
  `workspaceShortcuts` source; `DSH/.../workspace-sidebar/client/index.ts:140-145,180-183`).
  The shortcut commands therefore do not focus the fork's own search box or open its add flow.
  For our component: expose the search input via a public `focusSearch()` method or accept a
  host-driven `searchExpanded` input; do not bind global keyboard shortcuts inside the component.

### 1.3 "Fixadas" section (Pinned)

- Present only in scoped (single-workspace) mode (`sectioned = scopedWorkspaceId !== undefined`;
  `WorkspaceBrowser.tsx:357-365`). Non-scoped workspace groups render one flat run of sessions.
- Header: `SectionHeader` 28 px high, `margin-top: 0.5rem`; toggle button full width, padding
  `0 10px`, gap 6 px, chevron 14 px (`chevron-down` open / `chevron-right` closed), label
  12 px / 500 / 18 px in `label-secondary`; hover background `interactive-bg-hover` + primary
  label; focus-visible 2 px outline in `state-business-primary`, offset -2 px; `aria-expanded`
  (`Rows.tsx:736-746`; `Rows.module.css:467-515`; label `section.pinned`: en `Pinned`, pt
  `Fixadas`, `DSH/.../workspace-sidebar/client/locales.ts:11,47`).
- Collapse state: local `useState<string[]>` `foldedSections`, initially empty (all sections
  open); toggled per key (`pinned`, `sessions`, `documents`). **Not persisted**: resets whenever
  `SessionTree` unmounts (collapse/remount, reload) (`WorkspaceBrowser.tsx:356-359,659-699`).
- Empty state when not folded and no pinned nodes: plain text `pinned.empty` — en
  `No pinned sessions yet`, pt `Nenhuma sessão fixada ainda`; padding `6px 12px 6px 28px`,
  12 px, `label-tertiary` (`WorkspaceBrowser.tsx:666-668`; `Rows`/browser
  `WorkspaceBrowser.module.css:348-353`; `locales.ts:16,52`).
- Pinned row = normal session row plus an unpin button before the title: 20×20, margin-left
  4 px, radius 4 px, transparent, `label-secondary`; icon `pinned` 16 px; `aria-label` and
  `title` = `pinned.unpin` (en `Unpin session`, pt `Desafixar sessão`); title gets margin-left
  4 px after it (`Rows.tsx:687-699`; `Rows.module.css:575-597`;
  `DSH/.../workspace-sidebar/client/locales.ts:17,53`; `TablerIcon name="pinned"` resolves to
  the pinned glyph at 16 px).
- Ordering: pinned nodes are the subset of the group's ordered sessions whose id is in the
  registry-global `pinnedSessionIds` set; order follows the active order mode (manual host
  `sessionIds` order or recency), not the pin timestamp
  (`WorkspaceBrowser.tsx:359-365,496-498`; `tree.ts:215-254`; note `orderState` for ordering
  passes an empty pinned list at `WorkspaceBrowser.tsx:1009-1012`).
- Pin/unpin entry points:
  - Row hover quick action (slot `sidebar.workspaces.session.row.action`, order 200): icon
    `pin-outline`/`pin-fill` 14 px, button 24×24 hit area with -4 px margin (engine
    `Rows.module.css:446-474`), Tooltip `actions.pin`/`actions.unpin` (en `Pin`/`Unpin`), aria
    label `menu.pinSession`/`menu.unpinSession` (`PinSession.tsx:25-50`); always visible without
    hover when pinned on touch (`engine Rows.module.css:335-349`).
  - Session "..." context menu Pin/Unpin item (order 100; hidden for archived sessions)
    (`context-menus.tsx:44-51`).
  - Unpin button in the Pinned section row (§ above), calling
    `hostActions.unpinSession(node.id)` → `uiWorkspace.unpinSession` → host endpoint
    (`WorkspaceBrowser.tsx:572-576`; `index.ts:151`).
- Host contract: `POST /workspaces/sessions/:sessionId/pin` prepends the id to
  `pinnedSessionIds`; `POST .../unpin` removes it; archiving a session also removes its pin
  (`src/core/workspace/WorkspaceRegistry.ts:828-873,699-711`).

### 1.4 "Sessões" section (Sessions)

- Header identical `SectionHeader` with `section.sessions` (en `Sessions`, pt `Sessões`,
  `locales.ts:12,48`; `DSH/.../workspace-sidebar/client/locales.ts:12,48`).
- Empty state: `sessions.empty` — en `No Historic Yet`, pt `Nenhum histórico ainda`
  (`DSH/.../workspace-sidebar/client/locales.ts:10,46`), rendered with the same plain-text
  style as pinned empty (`WorkspaceBrowser.tsx:656-658,677-679`).
- Row anatomy (`Rows.tsx:598-734`; `Rows.module.css:175-288`):
  - `height: 32px`; flex, align center; `gap: 0`; `padding: 0 8px`; radius 8 px; color
    `label-primary`; cursor pointer; user-select none; background transparent.
  - Mount animation `row-in` 150 ms opacity fade (`Rows.module.css:176-196`).
  - Status slot: `16px × 20px`, flex-none, centered, `label-tertiary` by default
    (`Rows.module.css:198-206`). Idle rows render an empty slot (unless a slot occupant such as
    a schedule clock is registered); see status rules below.
  - Title: flex 1, `min-width: 0`, single-line ellipsis, 14 px / 20 px, margins
    `0 6px 0 4px` (`Rows.module.css:184-186,249-272`).
  - Time: flex-none, 12 px / 20 px, `label-tertiary` (`Rows.module.css:283-288`).
  - Hover: background `interactive-bg-hover`; time hides and row actions show (`risk`: the
    engine version also swaps ellipsis to a marquee title on hover, but the dsh fork override
    styles use `text-overflow: ellipsis` plus action reveal only; `Rows.module.css:310-333` vs
    engine `Rows.module.css:300-330`). Focus-within also reveals row actions
    (`Rows.module.css:319-328`).
  - Selected: `aria-selected="true"` and background `interactive-bg-hover` — the same fill as
    hover; no accent border (`Rows.tsx:641-649`; `Rows.module.css:18-20`). Selected id =
    main-view retained session unless a panel is active (`WorkspaceBrowser.tsx:352-355`).
  - Row menu open: keeps hover background (`Rows.module.css:335-340`).
  - Blank/provisional New Session row: title = localized `session.new` (en `New Session`, pt
    `Nova sessão`; `Rows.tsx:42-44`), no time, no row actions; excluded from search and from
    the 5-row count (`Rows.tsx:700-721`; `WorkspaceBrowser.tsx:71-84`, `tree.ts:161-174`).
  - Archived rows are filtered out everywhere (`tree.ts:161-165`).
  - Subagent children do not appear (they are accounted under their parent header catalog).

#### Relative time format and thresholds

`relativeTime(at, now)` (`ENG/.../ui-primitives/src/client/relative-time.ts:9-36`):

| elapsed `now - at` | bucket | en row label | pt row label |
|:--|:--|:--|:--|
| `< 60_000` ms | `now` | `now` | `agora` |
| `< 3_600_000` ms | `minutes` floor | `{n}min` | `{n}min` |
| `< 86_400_000` ms | `hours` floor | `{n}h` | `{n}h` |
| `< 30 * 86_400_000` ms | `days` floor | `{n}d` | `{n}d` |
| `< 365 * 86_400_000` ms | `months` floor (30-day months) | `{n}mo` | `{n} mês` (reference pt; note odd singular) |
| otherwise | `years` floor (365-day years) | `{n}y` | `{n}s` (reference pt; recommend fixing to `{n}a`; open decision) |

- Row labels use compact templates (`time.*`) without "ago" (`Rows.tsx:46-50`;
  `ui-workspace/src/client/locales.ts:283-289`, pt `1128-1134`).
- Hover card uses `time.ago`: `{t} ago` / `{t} atrás`, except `now` stays bare (`Rows.tsx:52-56`;
  `locales.ts:289,1134`).
- Hover card also shows absolute creation time `hover.created` (`Created {time}` / `Criado
  {time}`) with `date.ymd` (`{y}-{m}-{d}`) and padded `HH:mm` (`Rows.tsx:58-68`).

#### Status indicators

`sessionStatuses(node, t)` (`Rows.tsx:463-524`), primary precedence:

1. Pending interaction: `approval` → warning dot + `status.waitingApproval`; `plan-review` →
   warning dot + `status.planReview`; `question` → warning dot + `status.waitingAnswer`.
2. Running subagents count (`runningSubagentCount > 0`) → ongoing spinner +
   `status.subagentsRunning.one/.other`.
3. Own running → ongoing spinner + `status.running`.
4. Unread completion (`completionUnread`) → done dot + `status.unread`.
5. Otherwise idle (state `done` internally, label `status.idle`), which is hidden in the row
   (`showStatus = primaryState !== 'done' || completed`; `Rows.tsx:634-636,680-686`).

Visuals: solid dots keep a 10 px layout slot but paint a 6 px currentColor core; `done` =
success green, `warning` = warn amber, `error` = error red, `idle` = neutral step; `ongoing` is
a 14 px rotating ring/arc (1.5 s loop, track 25 % opacity, stroke-width 2; animations disabled
under reduced motion) (`DSH/src/web-components/StateDot.tsx:44-77`;
`DSH/src/web-components/StateDot.module.css:1-95`). Each status also emits a visually hidden
text label inside the row (`Rows.tsx:514-524`; `.visuallyHidden`
`Rows.module.css:208-215`), and all status lines are listed in the hover card
(`Rows.tsx:526-551`).

For our API: no direct equivalent of `pendingInteraction`, `completionUnread` or
`runningSubagentCount`; workspace `activeSessions[].state` (`running`/`waiting`/`idle`) and
`activity[]` are the only live signal available (§3).

#### Row actions and context menu

- Trailing strip `.rowActions` is hidden until hover/menu-open/focus-within, flex-none,
  `gap: 6px` in the fork override (`Rows.module.css:310-328`).
- "..." button: 16×16, radius 4 px, transparent, `label-tertiary`, icon
  `ellipsis-outline` 16 px; `aria-label = actions.session.aria` (en `Session actions for
  {name}`, pt `Ações de sessão para {name}`); click opens the shared session context menu at
  `{ x: rect.left, y: rect.bottom }` (`Rows.tsx:707-718`; `Rows.module.css:421-438`;
  `locales.ts:268`).
- Hover quick actions (slot `sidebar.workspaces.session.row.action`): archive/unarchive button
  order 100 (icon `archive`/`unarchive` 14 px, tooltip/aria `actions.archive` / `menu.*`) and
  pin/unpin order 200 (`ArchiveSession.tsx:31-58`; `PinSession.tsx:25-50`). Both use the engine's
  24×24 hit box (`-4px` margin) with 14 px glyph and `label-tertiary` → `label-primary` on hover
  (`engine Rows.module.css:446-474`).
- Context menu entries registered by ui-workspace (`session-actions/context-menus.tsx:44-90`):
  - order 100 Pin/Unpin (hidden when archived)
  - order 200 Rename (`rename`; shortcut hint `session.rename`)
  - order 250 Mark read/unread (`menu.markRead`/`menu.markUnread`; disabled until reading state
    ready; hidden for archived)
  - order 300 Fork (`menu.fork`; shortcut hint `session.fork`)
  - order 450 Copy Session ID (`menu.sessionId`, separator before; copies id + toast)
  - order 600 Archive/Unarchive (`menu.archiveSession`/`menu.unarchiveSession`, separator
    before, destructive styling, shortcut hint `session.archive`)
- Rename dialog (`RenameSession.tsx:28-108`): modal title `rename.session.title`
  (`Rename session` / `Renomear sessão`), input `renameInput` 44 px high, padding `7px 14px`,
  0.5 px `border-l4`, radius 22 px, 14 px / 22 px, aria-label `field.sessionName`; Enter
  confirms (IME composition guarded), empty title blocked, no duplicate-name client rule,
  error text `role="alert"`; Cancel/outline + Rename/primary footer buttons.
- Archive action (`ArchiveSession.tsx:61-165`): clicking archive on a session with running work
  opens a confirmation modal (`archive.confirm.title` "Stop and archive this session?", list
  of active work families, destructive confirm button, pending status, error alert). Without
  active work it archives directly. Archived sessions show toast with undo / archived filter
  link.
- Our backend has no session rename/fork/read-state endpoints; see §3 gaps. Archive has a
  confirmation-equivalent 409 contract (`WORKSPACE_SESSION_ACTIVE`, supports
  `{ stopActivity: true }`).

### 1.5 Grouping, sorting, collapse and drag

- View store defaults: `groupBy: 'workspace'`, `orderBy: 'updated'`, `groupExpansion: {}`,
  `sessionOrderByAccount: {}`, persisted in `localStorage` key `dsh.workspace.view.v5`
  (`ENG/.../ui-workspace/src/client/stores.ts:89-99`).
- Scoped mode forces `groupBy: 'workspace'`, hides group-by in the menu, fixes project header,
  and disables flat view (`WorkspaceBrowser.tsx:992-993,1307-1340`; `tree.ts:304-341`).
- Workspace groups (multi-workspace mode): one `GroupNode` per Host workspace in Host order;
  each group has a foldable project row (folder icon/chevron, title, orchestration pill, new
  session button, and — only for the first/controls-target group — search and view-options
  controls). Session rows follow in either host manual `workspace.sessionIds` order or
  recency (newest first; deterministic id tie-break) (`WorkspaceBrowser.tsx:494-704`;
  `tree.ts:149-254,304-341`). A loose-session bucket (`group.ungrouped`, en `Ungrouped`, pt
  `Desagrupado`) collects sessions not in any workspace; it has no workspace menu/hover card and
  no create button (`Rows.tsx:312-315,317-320,440`; `group.ungrouped` en `Ungrouped` / pt
  `Desagrupado` at `ENG/.../ui-workspace/src/client/locales.ts:24,1003`).
- 5-row collapse: `COLLAPSED_SESSION_LIMIT = 5` ordinary rows per workspace group; blank rows
  are always shown and not counted. Overflow button: full width, height 28 px, radius 8 px,
  padding `0 12px 0 28px`, transparent, left aligned, 12 px `label-tertiary`; text
  `sessions.expand` (en `Show {n} more sessions`, pt `Mostrar mais {n} sessões`) or
  `sessions.collapse` (`Show less` / `Mostrar menos`); `aria-expanded`; clicking toggles the
  group's expanded state (`WorkspaceBrowser.tsx:68-84,680-692`; `WorkspaceBrowser.module.css:320-340`;
  `locales.ts:183-184,1086-1087`).
- Group expansion is persisted (view store `groupExpansion` keyed by workspace id); a group
  containing the current session auto-expands if not explicitly set
  (`WorkspaceBrowser.tsx:373-380,1017-1035`; `stores.ts:106`). In scoped mode Pinned/Sessions
  sections are folded independently (§1.3) and not persisted.
- Drag reorder: session rows are draggable within their group; a 12 px insertion marker (blue
  chevron + 2 px rule) renders before/after the hovered row; drop persists manual order via
  `POST /workspaces/:id/sessions/:sessionId/order` (`insertSessionBefore`); workspace rows are
  draggable in multi-workspace mode via `POST /workspaces/:id/order`; drop sets the view order
  mode to manual (`WorkspaceBrowser.tsx:400-479`; `Rows.tsx:640-673`;
  `Rows.module.css:342-383`; `WorkspaceBrowser.module.css:272-318`).
- Manual order: stored per account (workspace id, `__flat_session_order__`, ungrouped key) and
  reconciled against new/removed sessions; updated mode recomputes recency every render
  (`WorkspaceBrowser.tsx:1013-1066`).

### 1.6 Search behaviour

- Entry: header search button toggles `searchExpanded`; in scoped `boxBelow` mode the box is
  rendered under the project header (`WorkspaceBrowser.tsx:1288-1305,1441-1470`).
- Search box (`SearchBox`): flex row, gap 4 px, margin `2px 4px 6px`; input flex 1, height
  28 px, box-sizing border-box, 0.5 px `border-l4`, radius 6 px, transparent outline,
  background `button-elevated-fill`, 13 px font, padding `0 8px`, color `label-primary`;
  focus border `state-business-primary`; clear button 28×28 ghost, icon `x` 14 px, shown only
  when query non-empty; `aria-label` `search.clear` (`Rows.tsx:228-266`;
  `Rows.module.css:531-573`). Placeholder `search.placeholder` (en `Search session names`, pt
  `Pesquisar nomes de sessões`); max length 500 UTF-16 code units (`search-constants.ts:2`).
- Keyboard: Escape clears query and closes/collapses search; outside click blurs and collapses
  if query is empty (`Rows.tsx:253-257`; `WorkspaceBrowser.tsx:1160-1173`).
- Query sanitization: strip NUL, cap at 500 code units without splitting surrogate pairs,
  trim (`WorkspaceBrowser.tsx:86-95,1124`).
- Matching: local metadata filter matches session title or workspace label (substring,
  case-insensitive) immediately, excluding blank/archived/non-visible rows; remote Host content
  search runs after 250 ms debounce (`SEARCH_DEBOUNCE_MS = 250`), cancels previous request via
  AbortController, loads states `loading` → `ready`/`error` (`WorkspaceBrowser.tsx:65,839-914,1122-1212`;
  `tree.ts:388-466`). No highlighting of matched substrings in row or snippet.
- Result merge: local matches sorted by recency first, then remote items deduplicated by
  session id and filtered to visible/scoped sessions; capped at `session.searchResultLimit`;
  `hasMore = remote.hasMore || ordered.length > limit` (`tree.ts:434-465`).
- Result row `SearchResultItem`: full-width button, min-height 48 px, padding `4px 8px`,
  radius 8 px, column flex; heading row (16 px status slot + 4 px gap + 14/20 px ellipsis
  title); meta row indented 20 px (workspace label 12 px tertiary max 40 %, optional snippet
  12 px secondary ellipsis); hover/selected `interactive-bg-hover`
  (`Rows.tsx:563-596`; `Rows.module.css:22-90`). `role="treeitem"`, `aria-selected`.
- Search messages/states (`role="status"` for status lines; empty via `.empty`):
  - pending: `search.pending` (en `Searching session history…`, pt `Pesquisando histórico da
    sessão…`), padding `10px 12px`, 12 px tertiary (`WorkspaceBrowser.module.css:251-261`).
  - error: fork copy `search.unavailable` (en `Session search is unavailable right now.`, pt
    `A busca de sessões está indisponível neste momento.`;
    `DSH/.../workspace-sidebar/client/locales.ts:9,45`).
  - no matches: `search.noMatches` (en `No matching sessions`, pt `Nenhuma sessão
    correspondente`), `.empty` padding `16px 12px`, 13 px tertiary.
  - has more: `search.hasMore` (`Showing the first {n} results. Narrow your search.` / pt
    `Mostrando os primeiros {n} resultados. Restrinja sua pesquisa.`).
  - Results container `role="tree"` aria-label `search.results.aria`.
- Scoped search results replace the Pinned/Sessions sections in place (`WorkspaceBrowser.tsx:653-655,1453-1469`).

### 1.7 Refresh / new session / loading / error

- No manual refresh button. Reference uses live Host stores; workspace list stream and session
  list updates repaint rows automatically. Our component will load through `HarnessUiApi` and
  expose a public `refresh()`; host can trigger after actions; optional later slice subscribes
  to `/workspaces/stream`.
- New session (§1.2) creates a blank provisional session and navigates once retained. Our host
  `WorkspacePageService.newSession()` generates a local session id and opens it; the component
  emits `newSession` with `{ workspaceId }`.
- Reference browser component itself renders no spinner: it renders empty/group states while
  stores settle; shell owns connection state. For our component add explicit loading/error
  states with existing library `ngx-decaf-spinner` / `ngx-decaf-empty-state` + retry (parity
  superset; see §5).

### 1.8 Hover card (secondary surface)

- 500 ms hover dwell on a session/workspace row shows a dark fixed-color portal card (dark
  surface in both themes): session card has full title, relative hover time (`{t} ago`), any
  scheduled-task slot, and every status dot + label; workspace card has title, abbreviated cwd
  (`~` for home), creation time. Copy button copies title/cwd. Suppressed while a menu is open
  or a row drag is active (`Rows.tsx:526-551,725-733,441-455`; `HoverCard.tsx:61-86`;
  `Rows.module.css:385-419`). Not visible in the owner screenshot; low priority.

## 2. Pixel values, tokens and look

### 2.1 Geometry (source-derived)

| Part | Value | Source |
|:--|:--|:--|
| Sidebar width / padding | 280 px column; 12 px inline padding in dsh shell | `DSH/src/web-pages/client/PageShell.module.css:8,12`; `DSH/src/core/overrides/sidebar-left/client/SidebarRoot.module.css:4,10` |
| List padding / scrollbar | list padding-bottom 16 px; scrollbar 8 px, offset 2 px, stable gutter; row gap 2 px; group gap 4 px | `WorkspaceBrowser.module.css:1-4,227-249,264-270` |
| Project row | height 34 px, padding 0 8 px, gap 6 px, radius 8 px | `Rows.module.css:1-11,93-97` |
| Project title | 14 px / 20 px, ellipsis | `Rows.module.css:249-256` |
| Folder / chevron icons | 16 px folder; 14 px triangle, 150 ms rotate | `artwork.ts:87-88,42`; `Rows.module.css:232-239` |
| Orchestration pill | height 28 px, 12/18 px, padding 0 10 px, radius 6 px, 0.5 px outline | `ENG/.../ui-primitives/src/client/Button.module.css:28-34,55-66` |
| Search row button | 20×20 px, radius 4 px, icon 14 px | `Rows.tsx:183`; `Rows.module.css:113-126`; `artwork.ts:29` |
| New-session button | 16×16 px, radius 4 px, icon 16 px | `Rows.tsx:420`; `Rows.module.css:421-438` |
| View-options / switch buttons | 28×28 px circle, icon 16 px | `WorkspaceBrowser.module.css:17-35`; `WorkspaceBrowser.tsx:188-198,236-247` |
| Section header | 28 px high, margin-top 8 px, padding 0 10 px, gap 6 px, chevron 14 px, label 12/18 px weight 500 | `Rows.module.css:467-515` |
| Empty section text | padding 6px 12px 6px 28px, font 12 px, tertiary | `WorkspaceBrowser.module.css:348-353` |
| Session row | height 32 px, padding 0 8 px, radius 8 px, gap 0 | `Rows.module.css:1-11,175-186` |
| Status slot | 16×20 px | `Rows.module.css:198-206` |
| Session title | 14/20 px, margin 0 6px 0 4px | `Rows.module.css:184-186,249-256` |
| Time | 12/20 px | `Rows.module.css:283-288` |
| Status dots | 10 px layout slot, 6 px core; ongoing spinner 14 px, 1.5 s loop | `StateDot.tsx:44-77`; `StateDot.module.css:1-62` |
| Row ellipsis button | 16×16 px, radius 4 px, icon 16 px | `Rows.module.css:421-438`; `Rows.tsx:717` |
| Hover quick actions | 24×24 px hit box (margin -4 px), icon 14 px, strip gap 6 px (fork) | `engine Rows.module.css:254,446-474`; fork `Rows.module.css:310-317` |
| Unpin button (pinned row) | 20×20 px, margin-left 4 px, icon 16 px | `Rows.module.css:575-597`; `Rows.tsx:687-698` |
| Overflow button | height 28 px, padding 0 12px 0 28px, radius 8 px, 12 px | `WorkspaceBrowser.module.css:320-340` |
| Search box | margin 2px 4px 6px, gap 4 px; input h 28 px, radius 6 px, 13 px, padding 0 8 px, 0.5 px border | `Rows.module.css:531-553` |
| Search clear | 28×28 px, icon 14 px | `Rows.module.css:555-573` |
| Search result row | min-height 48 px, padding 4px 8px, radius 8 px; title 14/20 px; meta ml 20 px, 12/17 px | `Rows.module.css:22-90` |
| Rename input | height 44 px, padding 7px 14px, radius 22 px, 14/22 px, 0.5 px border | `WorkspaceBrowser.module.css:355-369` |
| Focus ring | 2 px outline, business-primary | `ENG/.../ui-theme/src/styles/focus.css:3`; `Rows.module.css:497-501` |
| Transitions | row fade 150 ms; width/toggle 180 ms; search opacity 120 ms; ease `cubic-bezier(0.4,0,0.2,1)` | `Rows.module.css:181,234`; `WorkspaceBrowser.module.css:56-60,115`; `base.css:17` |
| Z-order | menus portal above header overflow; hover cards portal | `WorkspaceBrowser.tsx:182-185`; `HoverCard.tsx:61-86` |

### 2.2 Colour tokens (light / dark)

Reference token values from `DSH/src/tools/theme/client/tokens.css` (same in
`ENG/.../ui-theme/src/styles/design-platform.css`). Map to our Tailwind palette with `dark:`
pair in theme.ts (hard rule: no hex/rgb literals, only palette tokens).

| Reference token | Light | Dark | Source | Proposed Tailwind pair |
|:--|:--|:--|:--|:--|
| `label-primary` | rgb(15,17,21) | rgb(249,250,251) | tokens.css:372,629 | `text-gray-900 dark:text-white` |
| `label-secondary` | rgb(97,102,107) | rgb(207,211,214) | :375,630 | `text-gray-600 dark:text-gray-300` |
| `label-tertiary` | rgb(129,133,140) | rgb(173,178,184) | :381,632 | `text-gray-500 dark:text-gray-400` |
| `label-caption` | rgb(173,178,184) | rgb(129,133,140) | :340,613 | `text-gray-400 dark:text-gray-500` |
| `interactive-bg-hover` | rgba(38,49,72,0.06) | rgba(255,255,255,0.08) | :337,612 | `hover:bg-gray-100 dark:hover:bg-white/[0.08]` (selected same) |
| `border-l4` | rgba(0,0,0,0.16) | rgba(255,255,255,0.2) | :247,574 | `border-gray-300/70 dark:border-white/20` |
| `button-elevated-fill` | rgb(255,255,255) | rgb(67,69,74) | :265,582 | `bg-white dark:bg-gray-700` (or `dark:bg-white/[0.06]` if lighter) |
| `state-business-primary` | rgb(65,118,230) | rgb(122,170,255) | :426,653 | `primary-500 dark:primary-400` (drop indicator/focus/active folder) |
| `state-success-primary` | rgb(34,197,94) | rgb(34,197,94) | :468,667 | `success-500` |
| `state-warn-primary` | rgb(245,158,11) | rgb(245,158,11) | :480,671 | `warning-500` |
| `state-error-primary` | rgb(236,19,19) | rgb(242,90,90) | :459,664 | `error-600 dark:error-400` |
| `state-idle-primary` | rgb(212,212,212) | rgb(84,85,87) | :465,666 | `gray-300 dark:gray-600` |

Radii: `--dsw-radius-sm: 6px`, `--dsw-radius-md: 8px`, ease
`cubic-bezier(0.4, 0, 0.2, 1)` (`ENG/.../ui-theme/src/styles/base.css:17,22,23`). Radius 50%
for icon circles. Hover card uses fixed dark colors `#ffffff`, `#cfd3d6`, `#adb2b8`
(`Rows.module.css:385-419`); skip in v1 unless hover card slice is accepted.

## 3. Data contract, mapping and gaps

### 3.1 Row/session fields the component needs

Proposed `HarnessSessionsListItem` (derived, not persisted):

| Field | Type | Purpose | Reference source |
|:--|:--|:--|:--|
| `sessionId` | string | identity/open/key | `SessionNode.id` (tree.ts:51-65) |
| `title` | string | row/hover title; blank uses localized `session.new` | `displayTitle` Rows.tsx:42-44 |
| `blank` | boolean | provisional row (hides time/actions, not counted in 5) | `SessionNode.blank` |
| `createdAt` | number (epoch ms) | hover card created label | `SessionNode.updatedAt` + summary createdAt |
| `updatedAt` | number (epoch ms) | recency sort + relative time | `SessionNode.updatedAt` |
| `workspaceId` | string? | scoped filter/grouping | `WorkspaceView.sessionIds` / `session.workspaceId` |
| `workspaceTitle` | string? | search result meta / grouping label | `WorkspaceView.title` |
| `pinned` | boolean | Pinned section split / pin state | `pinnedSessionIds` |
| `archived` | boolean | hidden rows | `archivedSessionIds` |
| `running` | boolean | ongoing spinner | `SessionStatusFact.running` |
| `pendingInteraction` | `'approval' \| 'plan-review' \| 'question'`? | warning dot + label | `SessionNode.pendingInteraction` |
| `runningSubagentCount` | number | secondary ongoing status | `SessionNode.runningSubagentCount` |
| `completed` (unread) | boolean | done dot after finish | `SessionNode.completed` |
| `activity` | `WorkspaceSessionActivity[]`? | archive confirmation list | `WorkspaceActiveSessionView.activity` |

Workspace item: `workspaceId`, `title`, `path`, `sessionIds` (ordered), `createdAt`,
`updatedAt`, `activity?: { activeSessions?, archivedSessionIds?, index? }`.

### 3.2 Relative-time rules

Implement pure `relativeTime(at: number, now: number)` exactly as §1.4 (60 s / 1 h / 24 h /
30 d / 365 d thresholds; floors; no "ago" in row; `ago` template only for hover card). Add a
unit spec with boundary cases at 59_999 / 60_000 / 3_599_999 / 3_600_000 / 86_399_999 /
86_400_000 / 30*86_400_000-1 / 30*86_400_000 / 365*86_400_000-1 / 365*86_400_000 and invalid
timestamps. Our existing `harness.workspace.relative.*` keys carry "há {{count}}h" strings and
only up to days; replace with compact keys (see §5.4).

### 3.3 Mapping from our APIs

| Reference need | Our source | Mapping / note |
|:--|:--|:--|
| Session list | `GET /sessions` → `HarnessSession[]` (`src/frontend/src/app/services/harness-api.client.ts:29-46,802-804`; server `sessions.controller.ts:77`) | fields: `sessionId,title,createdAt,updatedAt,model,provider,status,projectId,workspaceId,rootTaskId,settings`. `status` is only `active\|archived` (`src/shared/session/models.ts:52-59`), not live running-state. `HarnessUiApi.sessions()` returns `SessionSummary[]` without `workspaceId` (`types.ts:1514-1521`) — prefer HarnessSession or widen type. |
| Workspace membership/order | `GET /workspaces` → `WorkspaceView[]` (`types.ts:541-560`; `harness-api.service.ts:328-330`) | `workspaceId,path,title,sessionIds(ordered),createdAt,updatedAt,activity?`. Use `workspace.sessionIds` for membership+manual order; fall back `session.workspaceId`. |
| Pinned / archived ids | `GET /workspaces/baseline` (`src/server/controllers/workspace.controller.ts:74`; `WorkspaceRegistry.ts:894-915`) returns `{items, workspaceIds, archivedSessionIds, pinnedSessionIds, activeWorkspaceId?}`; pin/unpin/archive return the updated arrays (`WorkspaceRegistry.ts:717,851,873`) | Add missing types/`baseline()`/`pin`/`unpin` to `HarnessUiApi` (currently only `workspaces/create/delete/archive/unarchive`). |
| Active/running state | `WorkspaceView.activity.activeSessions[]` (`WorkspaceActiveSessionView : runing/waiting/idle`, optional `activity[]`; `types.ts:487-560`), or `GET /workspaces/:id/activity` (`workspace.controller.ts:203`) | map `state === 'running'` → running spinner; `waiting` → warning/dot label "waiting" (no fine-grained approval/plan/question kind); no unread completion data. |
| Archive/unarchive | `POST /workspaces/sessions/:sessionId/archive` (`workspace.controller.ts:162`, accepts `{stopActivity:true}`; 409 `WORKSPACE_SESSION_ACTIVE` when active) and `/unarchive` (`:175`); client `HarnessUiApi.archiveWorkspaceSession` / `unarchiveWorkspaceSession` (`harness-api.service.ts:476-498`) | Catch 409 to open "Stop and archive this session?" confirmation listing active work from `activity.activeSessions[].activity`, then retry with `{stopActivity:true}`. |
| Pin/unpin | `POST /workspaces/sessions/:sessionId/pin|unpin` (`workspace.controller.ts:183-193`) | host prepends/removes id; no client method yet. |
| Workspace rename/delete | `PATCH /workspaces/:id` (`:277`), `DELETE /workspaces/:id` (`:341`); `HarnessUiApi.deleteWorkspace` exists, rename missing | add `renameWorkspace` method. |
| Session reorder / workspace reorder | `POST /workspaces/:id/sessions/:sessionId/order` (`:351`), `POST /workspaces/:id/order` (`:337`) | body `{beforeSessionId?}` / `{beforeWorkspaceId?}`; supports drag reorder parity. |
| New session | `WorkspacePageService.newSession()` (local id until first send; no server blank row) `src/frontend/src/app/services/workspace-page.service.ts:231-238` | host listens to `newSession` output; blank row can be synthesized client-side from activeSessionId while unsaved. |
| Open session | `WorkspacePageService.openSession(sessionId, title, workspaceId)` (`workspace-page.service.ts:205-219`) | host listens to `sessionSelected` output. |
| Switch workspace | `WorkspacePageService.selectWorkspace(workspaceId)` (`workspace-page.service.ts:222-228`) | clears session and updates route; host listens to `workspaceSwitch`. |
| Current session | `WorkspacePageService.activeSessionId` | pass as `activeSessionId` input. |
| Search content | none (no `/sessions/search` endpoint in `sessions.controller.ts:47-295`) | local title/workspace filter only; placeholder provider hook for later server search. |
| Session rename | none (no `PATCH /sessions/:id`; `sessions.controller.ts` defines POST/GET only) | gap: add `PATCH /sessions/:id { title }` or hide/disable rename action. |
| Fork/read-state | none in backend; `/sessions/:id/rewind` exists via rewind plugin if ever needed | omit Fork/Mark read-unread menu items (or gate by capability input default false). |
| Orchestration | no `/git/status` endpoint | input-gated; default hidden per owner. |
| Live updates | `/workspaces/stream` SSE baseline/follow (`workspace.controller.ts:95-113`) | optional later slice; initial load + refresh after actions is enough for first delivery. |

### 3.4 Gaps (explicit)

1. No `HarnessUiApi.workspaceBaseline()`, `pinWorkspaceSession()`, `unpinWorkspaceSession()`,
   `renameWorkspace()`, `reorderWorkspaceSession()`, `reorderWorkspace()`, or
   `workspaceActivity()` — add thin methods to `src/ui/harness/api/harness-api.service.ts` +
   types (`src/ui/harness/api/types.ts`).
2. `WorkspacePageService.WorkspaceSummary` drops `sessionIds/updatedAt/createdAt/activity`
   (`workspace-page.service.ts:23-28,258-267`); either keep full `WorkspaceView` or let the new
   component consume `HarnessUiApi.workspaces()` directly.
3. No session rename endpoint, no content search endpoint, no pending-interaction/unread
   subagent status source, no git-status endpoint.
4. Live running/unread semantics differ: `Session.status` is lifecycle only; workspace
   `activeSessions[].state` gives running/waiting/idle; archive admission exposes `activity`
   kinds.
5. Existing i18n relative-time keys are non-compact and missing months/years
   (`src/frontend/src/assets/i18n/en.json`/`pt.json` `harness.workspace.relative`); replace/add
   compact keys in §5.4.
6. Existing `workspace-sidebar` has no tests of its own (only e2e journey
   `tests/e2e/workspace-sidebar-journey.e2e.ts` covering a different chat-sidebar surface).

## 4. Two required modes

### 4.1 `workspaceId` given (scoped single-workspace mode — print)

- Fixed non-foldable project header: folder icon + workspace title; optional Orchestration pill
  (input default off); search/new-session/view-options/switch-workspace icon buttons; search
  box expands below header.
- Sections in this order: **Fixadas** (collapsible, starts open, empty text, pinned rows with
  unpin button) → **Sessões** (collapsible, starts open, empty text, rest rows with 5-row
  collapse + overflow control). Documents section of reference is out of scope for this
  sessions-list component; keep a content projection or slot-free future extension.
- Only sessions of that workspace (`workspace.sessionIds` ∪ sessions with matching
  `workspaceId`) are shown; archived hidden; blank row handling as §1.
- Switching workspace emits `workspaceSwitch`; host route/pages decide session clearing
  (reference drops the session param).

### 4.2 No `workspaceId` (all workspaces)

- dsh **does** group multiple workspaces (default `groupBy: 'workspace'`): Host workspace order,
  one foldable project header per workspace with folder/chevron swap on hover, title, pill,
  new-session button; search box + view-options menu are hosted on the first group's header
  only (`isControlsTarget`: `WorkspaceBrowser.tsx:499-502,610-622`); group membership from
  `workspace.sessionIds`; group sessions ordered by `orderBy` (newest first by default, manual
  order if selected); 5-row collapse + overflow per group; groups collapse/expand persisted in
  the view store; sessions outside any workspace trail in an `Ungrouped` bucket (recency
  order, no workspace actions); optional flat `In one list` mode via view options; search shows
  a flat result list with workspace labels/snippets across all workspaces.
- Pinned section: **not** rendered in multi-workspace mode in dsh (`sectioned` false;
  `WorkspaceBrowser.tsx:360-365`). Proposal (mark as proposal): keep parity — Pinned section
  only in scoped mode; in all-workspaces mode pin state still drives row pin action and manual
  head order. If the owner wants a global Pinned section in all-workspaces mode, add an input
  `showPinnedInAllMode` default `false` (later).
- Workspace row actions: "..." menu / hover controls for rename & delete workspace (modals);
  workspace drag reorder; workspace header click toggles fold; no workspace selection navigation
  in reference browser (clicking header only folds). Our component emits optional
  `workspaceOpened`/`workspaceSelected` if host wants; default none.
- Empty/loading/error: `empty.none` when no groups; `sessions.empty` per empty workspace group;
  loading spinner/error with retry in our component (reference has none).

## 5. Component design — `harness-workspace-sessions-list`

### 5.1 Location, public surface and files

Path: `src/ui/harness/workspaces/harness-workspace-sessions-list/`

- `harness-workspace-sessions-list.component.ts`
- `harness-workspace-sessions-list.component.html`
- `harness-workspace-sessions-list.component.scss` (only if Tailwind utility classes cannot
  express something; preference: no stylesheet, theme.ts only)
- `harness-workspace-sessions-list.component.spec.ts`
- `theme.ts`
- `harness-session-list.model.ts` (+ `harness-session-list.model.spec.ts`) — pure derivation
  helpers: `relativeTime`, `sanitizeSearchQuery`, `collapseSessionRows`,
  `deriveGroups`/`partitionPinned`, `deriveSearchResults`, `timestampOf`.
- `README.md` (harness-ui component contract)
- Export `HarnessWorkspaceSessionsList` + types from `src/ui/harness/public-api.ts`.

Component contract (follow `HarnessWorkspaceFilesTab` conventions,
`src/ui/harness/workspaces/harness-workspace-files-tab/harness-workspace-files-tab.component.ts:20-80`):
`@Dynamic()`, standalone, `OnPush`, selector `ngx-decaf-harness-workspace-sessions-list`,
implements `IDecafComponent`; common inputs `className`, `uid`, `locale`, `refreshing`,
`enableDarkMode`; dark palette toggling through `NgxMediaService` and
`AngularEngineKeys.DARK_PALETTE_CLASS`.

Functional inputs:
- `workspaceId = input<string | null>(null)` — scope mode when non-null, all-workspaces when null.
- `activeSessionId = input<string | null>(null)` — selected row highlight.
- `showOrchestration = input(false)` — owner-required default hidden; renders pill when true.
- `orchestrationAvailable = input(false)`? Keep single flag; pill shown only when
  `showOrchestration && workspace` (host sets true solely when the feature exists). Optional
  `orchestrationLabel` not needed; use i18n key.
- `searchResultLimit = input<number>(50)` (server limit fallback; remote search later).
- `capabilities = input<{ renameSession?: boolean; forkSession?: boolean; readState?: boolean }>({})`
  — optional capability gates; defaults all false until backend endpoints exist.
- Optional `persistKey = input<string>('harness.workspace.sessions-list.v1')` for view-state
  persistence (orderBy/groupBy/groupExpansion); set `''` to disable.
Outputs:
- `sessionSelected = output<{ sessionId: string; workspaceId?: string }>()`
- `newSession = output<{ workspaceId?: string }>()`
- `workspaceSwitch = output<string>()` (workspaceId target)
- `orchestrationClick = output<{ workspaceId: string }>()`
- `sessionPinned = output<{ sessionId: string; pinned: boolean; pinnedSessionIds: string[] }>()`
- `sessionArchived = output<{ sessionId: string; archived: boolean; archivedSessionIds: string[] }>()`
- `sessionRenamed = output<{ sessionId: string; title: string }>()`
- `workspaceRenamed = output<{ workspaceId: string; title: string }>()`
- `workspaceDeleted = output<string>()`
- `actionError = output<string>()`
- `searchChanged = output<string>()` (optional for host analytics/no-op).

State signals: `workspaces`, `sessions`, `pinnedSessionIds`, `archivedSessionIds`, `loading`,
`error`, `actionError`, `query`, `searchExpanded`, `foldedPinned`, `foldedSessions`,
`groupBy`, `orderBy`, `expandedGroups`, `expandedSessionGroups`, `openMenu` (`'view'|'switch'|
'row:<id>'|'workspace:<id>'|null`), `renameTarget`, `deleteTarget`, `archiveConfirmTarget`,
`pendingAction`. Loading: load `workspaces()`, `sessions()`, and baseline (`workspaceBaseline`)
in parallel; derive groups in a `computed`; reload after mutations; public `refresh()` method.

Actions call `HarnessUiApi` (`archiveWorkspaceSession`, `unarchiveWorkspaceSession`, plus new
`workspaceBaseline`, `pinWorkspaceSession`, `unpinWorkspaceSession`, `renameWorkspace`,
`deleteWorkspace`, `reorderWorkspaceSession`, `reorderWorkspace`); clipboard copy for session id
is UI-only, no API. Optimistic update not needed; refresh after success; 409 archive triggers
confirmation modal then retry with `{ stopActivity: true }`.

### 5.2 Mapping screenshot parts → library components / new pieces

| Print part | Implementation | Reuse / new |
|:--|:--|:--|
| Header container row | new template block + theme slots | new layout in component; folder icon `ngx-decaf-icon name="folder"` (Tabler sprite has `tabler-folder`, `tabler-folder-open`, `tabler-folder-close`) |
| Workspace name | new span | theme title slot, ellipsis, `title` attribute optional |
| Orchestration pill | `ngx-decaf-button` (outline, small variant className or unstyled+theme) | reuse button; hidden by default input; i18n `harness.workspace.sessionsList.orchestration` (`Orchestration` / `Orquestração`); emits `orchestrationClick` |
| Search toggle button | `ngx-decaf-button` unstyled + `ngx-decaf-icon name="search"` | new behavior, reuse button/icon |
| Search input box | `ngx-decaf-searchbar` with `[debounce]="250"`, `[showCancelButton]="'never'"`, `[showShortcutBadge]="false"`, `[showClearButton]="'focus'"`, theme className sizing 28 px (library searchbar styled to 28 px via className; verify visually; if library cannot shrink to 28 px, wrap/override via theme and file ticket) | reuse searchbar; fallback: native input styled in theme.ts |
| New session button | `ngx-decaf-button` unstyled + `ngx-decaf-icon name="message-circle-plus"` | new output `newSession` |
| View options button/menu | `ngx-decaf-button` unstyled + `ngx-decaf-icon name="adjustments-horizontal"`; menu with `ngx-decaf-dropdown` + `ngx-decaf-dropdown-item` (pattern from current workspace-sidebar `workspace-sidebar.component.html:17-41`) | reuse dropdown; tooltip: `title` attribute (library has no tooltip component); i18n labels |
| Switch workspace button/menu | same dropdown pattern + `ngx-decaf-icon name="switch-horizontal"`; hidden when ≤1 workspace | reuse dropdown |
| Section header (Fixadas/Sessões) | `ngx-decaf-button` unstyled full-width + `ngx-decaf-icon` `chevron-down`/`chevron-right`, 14 px | new section header inside component; role/aria-expanded |
| Pinned/Sessions rows | native `<button type="button">` row (like current sidebar rows `workspace-sidebar.component.html:90-102`) with theme slots; status dot new small component/template block (CSS dot + spinner, role `status`/aria-hidden + visually hidden text) | row behavior new; no library row/status dot exists; use `ngx-decaf-icon` for action glyphs |
| Unpin button in pinned row | `ngx-decaf-button` unstyled + `ngx-decaf-icon name="pinned"` | new, reuse button/icon |
| Row actions (... / archive / pin) | `ngx-decaf-button` unstyled icon buttons + `ngx-decaf-icon` (`dots`, `archive`, `pin`/`pinned`); row context menu: `ngx-decaf-dropdown` + items (`pin`/`edit`/`archive`/`copy`) | reuse dropdown/button/icon; new menu wiring |
| Empty texts | styled `<p role="status">` with theme slot (reference plain small text) — do **not** use oversized `ngx-decaf-empty-state` unless styled transparent like current wrapper `theme.emptyState`; recommend the plain p | new text slot; keep `ngx-decaf-empty-state` for load/error block only |
| Loading / error | `ngx-decaf-spinner` + `ngx-decaf-empty-state` with Retry button (reuse current sidebar pattern `workspace-sidebar.component.html:54-68`) | reuse |
| Rename/delete workspace dialogs | `ngx-decaf-modal` or `presentModalConfirm` + input field (library `ngx-decaf-input-field` or native input styled in theme; verify existing modal usage in `harness-workspaces-list` / `HarnessWorkspaceFilesTab` for consistency) | reuse modal; new rename form |
| Archive confirmation | `presentModalConfirm` / `ngx-decaf-modal` listing activity items, destructive confirm | reuse modal |
| Relative time | pure helper in `harness-session-list.model.ts`; pipe/template call | new |
| Search remote states | template status lines/classes for pending/error/noMatches/hasMore; local filter now; optional `searchSessions` provider input later | new |
| Documents/Specs/Artifacts sections (reference) | out of scope; can be added later as projected content/section after 5-row control | not built |

### 5.3 Template structure outline

```
<ng-template / component host>
<div [class]="theme.root" role="region" [attr.aria-label]="...sessionsAria">
  header: project row (scoped fixed or per group)
    icon + title + gates + [orchestration pill] + buttons (search, new, view options, switch)
  search box (when searchExpanded and scoped)
  loading -> spinner/status
  error -> empty-state + retry
  else:
    view options dropdown (global/portal) + switch dropdown
    if search results (query non-empty):
      results region role=tree aria-label=search.results.aria
        result rows + status lines
    else for each group:
      header (foldable in all-workspaces; fixed in scoped)
      if scoped: pinned section header + empty text + pinned rows
      sessions section header + empty text + visible/collapsed rows + overflow button
  dialogs: rename workspace, delete workspace, archive confirmation, rename session (gated)
</div>
```

### 5.4 `theme.ts` class map outline (Tailwind only, `dcfh-` hooks)

Every visual value is a utility class string in `theme.ts`; each colour carries its `dark:`
companion; no hex/rgb; no BEM/semantic styling hooks (AGENTS.md hard rule); hook classes use
`dcfh-` prefix sparingly on root/test anchors and tests use `data-testid`/roles.

Suggested `IHarnessWorkspaceSessionsListTheme` keys:
`root`, `header` (project row 34 px etc. `dcfh-hws-list__header`),
`headerFixed`, `folder`, `folderActive`, `headerTitle`, `headerActions`,
`orchestrationButton`, `iconButton` (28 px circle, 20 px for search variant: `iconButtonCompact`),
`sectionHeader`, `sectionHeaderButton`, `sectionChevron`, `sectionTitle`,
`emptySection`, `list` (scroll region), `group`, `groupHeader`, `groupHeaderHover`,
`groupChevron`, `groupActions`, `sessionRow`, `sessionRowSelected`, `sessionRowMenuOpen`,
`sessionStatusSlot`, `statusDot`, `statusDotDone`, `statusDotWarning`, `statusDotError`,
`statusDotIdle`, `statusSpinner`, `statusVisuallyHidden`, `sessionTitle`, `sessionTime`,
`sessionActions`, `sessionActionButton`, `unpinButton`, `overflowButton`, `searchBox`,
`searchInput`, `searchClear`, `searchResultRow`, `searchResultSelected`, `searchResultHeading`,
`searchResultTitle`, `searchResultMeta`, `searchResultWorkspace`, `searchResultSnippet`,
`searchStatus`, `searchWarning`, `searchEmpty`, `empty`, `menuPanel`, `menuItem`, `menuItemDanger`,
`menuLabel`, `menuSeparator`, `renameInput`, `renameError`, `deleteStatus`, `loading`,
`emptyState`, `alert`, `spinner`, `dragMarker`, `visuallyHidden`, `hoverCard*` (if deferred,
omit). Provide dark pairs throughout.

### 5.5 i18n keys

Add under `harness.workspace.sessionsList` in both
`src/frontend/src/assets/i18n/en.json` and `pt.json` (the app owns `harness.workspace.*`
resources; harness-ui components resolve keys through `DcfTranslatePipe`/`TranslateService`).
Values must match reference:

| Key | en | pt (reference) |
|:--|:--|:--|
| `section.pinned` | `Pinned` | `Fixadas` |
| `pinned.empty` | `No pinned sessions yet` | `Nenhuma sessão fixada ainda` |
| `pinned.unpin` | `Unpin session` | `Desafixar sessão` |
| `section.sessions` | `Sessions` | `Sessões` |
| `sessions.empty` | `No Historic Yet` | `Nenhum histórico ainda` |
| `sessions.expand` | `Show {{n}} more sessions` | `Mostrar mais {{n}} sessões` |
| `sessions.collapse` | `Show less` | `Mostrar menos` |
| `empty.none` | `No sessions yet` | `Ainda não há sessões` |
| `group.ungrouped` | `Ungrouped` | `Desagrupado` |
| `session.new` | `New Session` | `Nova sessão` |
| `search.sessions.aria` | `Search sessions` | `Buscar sessões` |
| `search.placeholder` | `Search session names` | `Pesquisar nomes de sessões` |
| `search.clear` | `Clear search` | `Limpar pesquisa` |
| `search.results.aria` | `Search results` | `Resultados da pesquisa` |
| `search.pending` | `Searching session history…` | `Pesquisando histórico da sessão…` |
| `search.noMatches` | `No matching sessions` | `Nenhuma sessão correspondente` |
| `search.hasMore` | `Showing the first {{n}} results. Narrow your search.` | `Mostrando os primeiros {{n}} resultados. Restrinja sua pesquisa.` |
| `search.unavailable` | `Session search is unavailable right now.` | `A busca de sessões está indisponível neste momento.` |
| `viewOptions.label` | `View options` | `Ver opções` |
| `groupBy.label` | `Group by` | `Agrupar por` |
| `groupBy.workspace` | `WorkSpace` | `Espaço de trabalho` |
| `groupBy.flat` | `In one list` | `Em uma lista` |
| `orderBy.label` | `Order by` | `Encomendar por` |
| `orderBy.manual` | `Manual` | `Manuais` |
| `orderBy.updated` | `Last updated` | `Última atualização` |
| `switchWorkspace.label` | `Switch workspace` | `Trocar de workspace` |
| `actions.session.aria` | `Session actions for {{name}}` | `Ações de sessão para {{name}}` |
| `actions.newSession.aria` | `New session in {{name}}` | `Nova sessão em {{name}}` |
| `actions.workspace.aria` | `Workspace actions for {{name}}` | `Ações do espaço de trabalho para {{name}}` |
| `actions.pin` / `actions.unpin` | `Pin` / `Unpin` | `Fixar` / `Desafixar` |
| `actions.archive` / `actions.unarchive` | `Archive` / `Unarchive` | `Arquivo` / `Desarquivar` |
| `menu.pinSession` / `menu.unpinSession` | `Pin session` / `Unpin session` | `Fixar sessão` / `Desafixar sessão` |
| `menu.archiveSession` / `menu.unarchiveSession` | `Archive session` / `Unarchive session` | `Sessão de arquivamento` / `Desarquivar sessão` |
| `menu.fork` | `Fork session` | `Bifurcar sessão` |
| `menu.sessionId` | `Copy Session ID` | `Copiar ID da sessão` |
| `rename` / `delete.workspace` | `Rename` / `Delete workspace` | `Renomear` / `Excluir espaço de trabalho` |
| `rename.workspace.title` | `Rename workspace` | `Renomear espaço de trabalho` |
| `rename.session.title` | `Rename session` | `Renomear sessão` |
| `field.workspaceName` / `field.sessionName` | `Workspace name` / `Session name` | `Nome do espaço de trabalho` / `Nome da sessão` |
| `delete.desc` / `delete.pending` | from `ui-workspace` locales | from `ui-workspace` pt locale (`locales.ts:1035-1037`) |
| `status.running` / `status.waitingApproval` / `status.planReview` / `status.waitingAnswer` / `status.unread` / `status.idle` / `status.subagentsRunning.one` / `.other` | en from `ui-workspace` locales:182-190? (`locales.ts:265-274` etc) | pt `locales.ts:1091-1100` |
| `time.now` / `time.minutes` / `time.hours` / `time.days` / `time.months` / `time.years` / `time.ago` | `now` / `{{n}}min` / `{{n}}h` / `{{n}}d` / `{{n}}mo` / `{{n}}y` / `{{t}} ago` | `agora` / `{{n}}min` / `{{n}}h` / `{{n}}d` / `{{n}} mês` (recommend `{{n}}mo` or `{{n}}mês`) / `{{n}}a` (reference has `{{n}}s` — decide) / `{{t}} atrás` |
| `hover.created` / `date.ymd` / `hover.copied` | `Created {{time}}` / `{y}-{m}-{d}` / `Copied` | `Criado {{time}}` / `{y}-{m}-{d}` / `Copiado` |
| `orchestration` | `Orchestration` | `Orquestração` |
| `archive.confirm.*` | from `ui-workspace` en `locales.ts:210-235` | pt `locales.ts:1047-1073` |

Update existing `harness.workspace.relative.*` usage: the new component should not reuse the
old "há {{count}}h" strings; either change those values in `en.json`/`pt.json` to compact
formats (only current `workspace-sidebar.component.ts:149-154` uses them) or add the new keys
above. Keep keys stable for existing i18n tests if any.

### 5.6 Accessibility roles & interaction floor

- Root region `role="region"` / accessible name from i18n; list `role="tree"` with
  `aria-label`; each session row `role="treeitem"` / `aria-selected` (or `aria-current`),
  focusable button with Enter/Space opens, `Escape` closes open menu/search, `Shift+F10` or
  ContextMenu key opens row menu (improves reference's non-focusable row div).
- Section toggles are `<button aria-expanded>`; icon buttons require `aria-label` and optional
  `title`; menu items have labels; dialogs trap focus via library modal.
- Status dots: `aria-hidden` visual + visually hidden status text (reference pattern
  `Rows.tsx:514-524`); ongoing spinner respects `prefers-reduced-motion`.
- Minimum 24×24 pointer target for row actions where visual glyph remains 14–16 px; contrast
  from palette labels (all pairs pass AA as in existing palette); focus-visible ring 2 px.
  Tests: axe A/AA via `expectNoAxeViolations` from `../../../testing/harness-ui-testing`
  (same helper used by `harness-workspace-files-tab.component.spec.ts:20-45`).

### 5.7 What current `workspace-sidebar` already has that is reusable

| Current piece | Reuse in new component |
|:--|:--|
| `workspace-sidebar.component.ts:58-166` page service wiring, signals, error/loading states, relative-time formatter skeleton, sorted sessions | Data/UX pattern reference; move derivation into pure model helper; relative-time thresholds must be replaced with reference bucketing; page-service coupling becomes outputs/wrapper |
| `workspace-sidebar.component.html:1-120` project selector dropdown, searchbar, loading/error/empty state pattern, row button markup, `data-testid` conventions | Reuse dropdown/searchbar/empty-state/button patterns and test ids (`workspace-sidebar-*`); row markup extends with status slot/time hover/actions |
| `theme.ts:28-55` Tailwind slot style, focus rings, dark pairs, truncation, empty state class | Reuse conventions; new slot map with `dcfh-` hooks and reference geometry/tokens |
| Existing i18n `harness.workspace.sidebar.*` / `common.retry` / `relative.*` | Keep compatible keys where sensible; add compact/new keys (§5.5) |
| Project selector dropdown (`workspace-sidebar.component.html:2-42`) | Map to `WorkspaceSwitchMenu` in scoped mode (same library dropdown) |
| `WorkspacePageService` (`workspace-page.service.ts:205-238,258-289`) | Host wrapper listens to new outputs (`sessionSelected→openSession`, `newSession→newSession`, `workspaceSwitch→selectWorkspace`) and passes `workspaceId`/`activeSessionId` inputs; no change to other page parts |

Not present today (must be added): Pinned/Sessions sections and collapse, pinned unpin button,
5-row overflow, row menu/quick actions, pickup/archive actions, context menu, dialogs, search
box expand/collapse behavior, compact relative times, status dots, grouping modes, drag reorder,
turn/workspace switch menus, Orchestration pill.

## 6. Open decisions, risks and batch plan

### 6.1 Open decisions (recommended default in bold)

1. **Orchestration pill visibility:** owner explicitly says hidden by default → **input
   `showOrchestration` default `false`; only render when true; no git probe**.
2. **Data ownership:** component self-loads via `HarnessUiApi` (matching
   `HarnessWorkspacesList`/`HarnessWorkspaceFilesTab`) vs host-controlled inputs. **Recommend
   self-loading with `workspaceId`/`activeSessionId` inputs and action outputs; app wrapper maps
   outputs to `WorkspacePageService`/router.** Avoids duplicating data contracts in host;
   requires extending `HarnessUiApi` with baseline/pin/unpin/rename/reorder methods (small,
   first slice).
3. **All-workspaces grouping:** **follow dsh parity:** grouped by workspace by default,
   foldable group headers, first-group header hosts search/view options, 5-row collapse per
   group, Ungrouped bucket, optional flat list via view options; **Pinned section scoped-only**
   (parity); expose `showPinnedInAllMode` later if owner wants.
4. **Archived visibility:** **hide archived sessions** (reference tree filter); no archived
   filter in this component for v1; add `viewOptions.archivedFilter` later.
5. **Session rename/fork/read-state:** backend lacks endpoints. **Default `capabilities`
   all false; hide Rename/Fork/Mark read-unread unless capability enabled. Recommended next
   backend slice: `PATCH /sessions/:id { title }` + rename dialog;** fork/read-state deferred
   (file ticket if owner wants them).
6. **Search:** **local title + workspace substring filter with 250 ms debounce and reference
   states; reserve provider/endpoint for server content search later** (no highlight in
   reference).
7. **Relative-time months/years pt labels:** reference pt `{n} mês` / `{n}s` is inconsistent;
   **use `{{n}}mo` / `{{n}}a` or exact reference?** Recommend exact reference for parity in
   tests except fix `{{n}}s` typo if owner approves; default use exact reference strings
   (`{{n}} mês` / `{{n}}s`) and note.
8. **Tooltip / hover card:** library has no Tooltip/HoverCard. **Use `title` attributes for
   icon buttons (no 500 ms custom tooltip) and defer hover cards to a later slice** (low
   visual priority, not in print).
9. **Drag reorder:** backend endpoints exist, reference has drag; **include in a later slice
   after core list; default order `updated`; support manual order display from
   `workspace.sessionIds` immediately**.
10. **View-state persistence:** **persist `groupBy`/`orderBy`/`groupExpansion` in
    `localStorage` under `harness.workspace.sessions-list.v1` (reference persists in its view
    store); do not persist §-section folded state (reference local state)**.
11. **Live updates:** **initial baseline load + explicit refresh after mutations; optional
    later SSE subscribe to `/workspaces/stream`**.
12. **Row semantics:** **accessible `<button>`/`role=treeitem` rows with keyboard support**
    over reference's non-focusable div, preserving visuals.
13. **Existing component replacement:** **make `app-workspace-sidebar` a thin wrapper around
    `ngx-decaf-harness-workspace-sessions-list`** (keeps `WorkspacePageModel` wiring and route
    params; page service stays owner of active ids), or mount new component directly in
    `WorkspacePageModel` and remove wrapper. Recommend thin wrapper first for minimal risk,
    then delete old markup/theme/ts code in same slice.

### 6.2 Risks

- No live authenticated reference observation; CSS/behaviour depend on dsh source snapshot
  (fork override differs from engine rows in places: rowActions gap 6 vs 12, hover title
  marquee missing, tooltip/hover-card not ported). Verify with owner screenshot/visual check
  once a server with reference is accessible.
- Library `ngx-decaf-searchbar`, `ngx-decaf-dropdown`, `ngx-decaf-button` geometry differs
  from pixel specs; Tailwind class overrides may be needed; check rendered output against
  `00-reference-print.png` before closing.
- Backend gap for session rename/read-state/fork/live status; component must degrade cleanly
  via capability inputs.
- Workspace list staleness between `WorkspacePageService` and component; explicit wrapper
  outputs/refetch avoids drift.
- i18n test/runners: harness-ui component specs live under `src/ui/harness` and existing
  scripts (`test:unit` regex) only match `/tests/unit|/src/frontend/src/`; verify
  `npm run test:frontend` discovery (`bin/vite-runner.mjs`) and add path/include config only if
  the spec is not picked up (do not silently skip tests). Root package docs mention
  `test:fast` (absent in `package.json`); use the existing `test:frontend` / `test:unit`
  commands and document the exact gate in the implementer slice.
- Accessibility: reference row div/menu buttons are small; keep 24 px hit boxes and keyboard
  behaviour; ensure axe clean.

### 6.3 Batch plan (small slices, each compilable/tested)

Assumption: implementer follows repo rules: Angular component `theme.ts` with Tailwind only,
`@Dynamic`/`IDecafComponent`, specs beside source under `src/ui/harness/...` using
`testing/harness-ui-testing`; no code in this planning task.

**Slice 1 — UI API + model helpers (no UI).**
- Files: `src/ui/harness/api/types.ts` (add `WorkspaceBaselineView`,
  `WorkspacePinValue`, `WorkspaceMutationValue` if absent), `src/ui/harness/api/harness-api.service.ts`
  (`workspaceBaseline`, `pinWorkspaceSession`, `unpinWorkspaceSession`, `renameWorkspace`,
  `reorderWorkspaceSession`, `reorderWorkspace`, optionally `workspaceActivity`),
  `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-session-list.model.ts` +
  `.spec.ts`.
- Model spec covers: relativeTime thresholds/invalid, sanitize query (NUL, 500 code units,
  surrogate), 5-row collapse/blank exclusion, pinned partition, grouping/order mode, search
  merge/limit/hasMore, workspace membership filter.
- Gate: model spec via the repo’s available unit runner (verify `npm run test:frontend` /
  `npm run test:unit`; if `src/ui` not included, add explicit include config in this slice),
  `npx tsc -p src/frontend/tsconfig.app.json --noEmit`, `npm run lint`.

**Slice 2 — Component skeleton + scoped print parity (read mostly).**
- Files: `.../harness-workspace-sessions-list/harness-workspace-sessions-list.component.{ts,html,scss?}`,
  `theme.ts`, `README.md`, `public-api.ts` export, `en.json`/`pt.json` keys (§5.5).
- Implement: data load (workspaces/sessions/baseline), fixed project header (folder/title),
  `showOrchestration` hidden default pill, search toggle + `ngx-decaf-searchbar` box/local
  filter, new session button/output, Fixadas section (fold/open local, empty text, pinned rows
  with unpin button), Sessões section (fold/open, 5-row collapse + overflow, rows with status
  slot/time/title/hover actions), empty/loading/error with retry, selected/hover/focus states,
  relative time labels, view options menu (sort manual/updated, rename/delete workspace
  entries), switch workspace menu, outputs wired; export from `@harness/ui`.
- Spec beside component: rendering every print part, scoped filtering, pinned empty/unpin
  call, 5-row overflow/expand, search open/close/filter/escape/clear, menu order changes,
  new session/session select/workspace switch emissions, theme slot coverage, IDecaf surface,
  dark palette reaction, axe A/AA. Use `createFakeHarnessApi` extensions for new methods.
- Gate: component spec + model spec + `npm run lint` + frontend typecheck
  (`npx tsc -p src/frontend/tsconfig.app.json --noEmit`).

**Slice 3 — Session actions and dialogs.**
- Files: same component + `harness-session-list.model.ts` if helpers; maybe separate
  `harness-sessions-actions` internal? Keep in component for laziness; theme slots; i18n keys
  for menus/dialogs/archive confirm; `capabilities` inputs.
- Implement: row "..." menu (`ngx-decaf-dropdown` portaled/positioned) with Pin/Unpin
  (`HarnessUiApi` pin/unpin, refresh baseline), Archive/Unarchive (409 → confirm modal with
  activity list → retry `{stopActivity:true}`), Copy Session ID (clipboard), optional Renamed
  gated; workspace rename/delete modals (rename input validation, duplicate conflict message,
  delete confirmation), hover quick actions if feasible. Update `pinnedSessionIds` /
  `archivedSessionIds` after responses; emit outputs.
- Spec extend: menu entries visibility/capabilities, pin/unpin API payloads + state refresh,
  archive 409 confirmation path + stopActivity retry, copy clipboard, rename/delete workspace
  modals + error alerts, axe.

**Slice 4 — Multi-workspace mode, grouping/sorting persist, drag reorder, polish.**
- Files: component/model/theme; `localStorage` view-state helper (pure model); wrapper later.
- Implement: when `workspaceId` null → grouped workspace sections (foldable header, first
  group hosts search/view options, per-group new-session, 5-row collapse/overflow, ungrouped
  bucket), flat `In one list` mode via menu, `orderBy` manual/updated (manual uses
  `workspace.sessionIds`), group expansion persistence, pinned scoped-only parity; optional
  drag reorder calling order endpoints (if within slice budget; otherwise separate slice 5).
- Spec gates: grouping/folding/collapse, ungrouped bucket, flat mode, menu group-by/order-by,
  persistence, drag marker/drop API call if implemented, axe.

**Slice 5 — Replace app sidebar with wrapper and e2e/integration.**
- Files: `src/frontend/src/app/components/workspace-sidebar/workspace-sidebar.component.{ts,html}`,
  `theme.ts` (thin wrapper mounting new component; keep `@Dynamic`/selector
  `app-workspace-sidebar` and `WorkspacePageModel` slot wiring), maybe `WorkspacePageModel.ts`
  if direct mount; any frontend i18n keys already added; tests `workspace-sidebar` spec? Add
  `src/frontend/src/app/components/workspace-sidebar/workspace-sidebar.component.spec.ts`
  (Angular spec beside source per repo convention) mocking `HarnessUiApi` and `WorkspacePageService`,
  or integration/e2e update; extend `tests/e2e/workspace-sidebar-journey.e2e.ts` or add a
  workspace-page sessions-list journey using mock server (do not start/stop owner ports; use
  test server on assigned port only).
- Remove obsolete sidebar-only markup/theme code now covered by component; keep provider
  interactions (`openSession/newSession/selectWorkspace`).
- Gate: frontend unit specs (`npm run test:unit` pattern / `npm run test:frontend`),
  `npm run lint`, `npx tsc -p src/frontend/tsconfig.app.json --noEmit`, e2e journey per
  existing Playwright config (verify command).

**Optional later slices (out of scope unless owner asks):** backend `PATCH /sessions/:id` +
rename dialog (if capabilities not enabled), server session search endpoint + remote state
wiring, `/workspaces/stream` live subscriptions, hover card + custom tooltip, fork/read-state
actions, archived filter, Documents/Specs/Artifacts sections.

### 6.4 Acceptance checklist for implementer

- [ ] Scoped mode matches print: header row (34 px, folder+title), hidden-by-default
      Orchestration pill, four icon buttons (search 20 px, new 16 px, view options 28 px circle,
      switch 28 px circle), Fixadas/Sessões section headers, pinned empty text, rows 32 px with
      title ellipsis + compact relative time, selected/hover states.
- [ ] All-workspaces mode groups by workspace, foldable group rows, 5-row collapse per group,
      ungrouped bucket, flat list option, search results with workspace meta/snippet states.
- [ ] Pin/unpin/archive/unarchive work through new `HarnessUiApi` methods; baseline arrays
      refresh; archive 409 flow opens confirmation and retries with `stopActivity`.
- [ ] Theme map has every visual rule as Tailwind utility with `dark:` pairs, `dcfh-` hooks,
      no inline styles; component `@Dynamic`/`IDecafComponent`; exported from `@harness/ui`.
- [ ] Spec beside source covers model + component + a11y axe + theme slots + dark palette;
      gates pass (state exact commands discovered in slice 1).
- [ ] Thin wrapper keeps Workspace page route/selection/new-session/workspace-switch behavior;
      no regression to topbar/composer/inspector/chat.
