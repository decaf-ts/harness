# Per-tab options menu of the Workspace session tabs: plan

Date: 2026-12-21. Planning only; no source was changed. Read against the working tree, including the
uncommitted topbar, shell and open-with work.

Upstream paths are relative to `/home/demerson/development/saaskit/harness/upstream/packages/client/`
unless they start with `packages/`. Short names used below:

- `topbar` = `src/ui/harness/workspaces/harness-workspace-topbar/harness-workspace-topbar.component.{ts,html}`
- `WorkspaceService` = `src/ui/harness/workspaces/workspace.service.ts`
- `host` = `src/frontend/src/app/components/workspace-topbar-host/workspace-topbar-host.component.ts`

## Summary

- Ship seven of the eight items in v1. Leave out "Switch to terminal UI": there is nothing to switch to.
- Pin, archive and branch already have server routes. Rename has a server service but no route. Fork has a
  route, but it needs a message id and does not place the child in the workspace.
- The library tab component cannot hold a button per tab, so the topbar needs its own tab strip, copied from
  the right-panel strip.
- "Open in" and the topbar "Open" button will share one catalog service and one row component, both under
  `src/ui/harness/open-with/`.
- The upstream snapshot does not contain the exact menu of the screenshot. "Switch to terminal UI", "Copy branch
  name" and an F2 binding were not found in it. For those, the screenshot is the only reference.

## Menu items

| # | Item | Harness today | Work needed | v1 |
|:--|:--|:--|:--|:--|
| 1 | Switch to terminal UI | Missing. The terminal plugin offers a shell (PTY) panel, not a second UI; the upstream Ink UI was dropped (`PARITY.md`, terminal section) | A terminal client for a session, plus a way to launch it | No |
| 2 | Open in | Exists for the active workspace: `plugins/open-with/src/ui/open-with-button.component.ts:203` (catalog), `:252` (launch) | Frontend only: share the catalog, add a menu contribution, pass the tab's workspace | Yes |
| 3 | Copy path | Exists for the active workspace: `open-with-button.component.ts:165` | Frontend only: copy the path of the tab's workspace. It must work with the plugin disabled | Yes |
| 4 | Rename (F2) | Service only: `src/core/session/titles.ts:495`, with no HTTP caller | New route, API client method, dialog | Yes |
| 5 | Pin / Unpin | Routes: `src/server/controllers/workspace.controller.ts:183` and `:191`. No client method; the sidebar never fills its pinned list (see Finding 3) | Client methods, pin state, sidebar input | Yes |
| 6 | Fork session | Route: `src/server/controllers/sessions.controller.ts:115`. Client: `WorkspaceService:779` (`forkFromMessage`) | Optional `messageId` on the server; child workspace scope | Yes, after TICKET-21-12-2026-13 |
| 7 | Copy branch name | Route: `workspace.controller.ts:282`. `WorkspaceService:279` holds the active workspace's branch only | Read the branch of the tab's workspace when the menu opens | Yes |
| 8 | Archive session | Route: `workspace.controller.ts:162`. The workspaces page already uses it (`src/ui/harness/api/harness-api.service.ts:476`) | Close the tab, confirm when work is running | Yes |

### dsh behaviour

| # | Upstream behaviour | Source |
|:--|:--|:--|
| 1 | Not found | n/a |
| 2 | Submenu of installed apps; hidden when there is no directory or no app; disabled while a launch runs | `ui-open-in-app/src/client/session-open-with.ts:24-44` |
| 3 | Not in the session menu. "Copy folder path" exists for directories in the file tree | `ui-open-in-app/src/client/context-menus.tsx:103` |
| 4 | Modal with the title preselected. Empty is blocked, Enter confirms except during IME composition, errors show inline. Shortcut is Ctrl+Alt+G, not F2 | `ui-workspace/src/client/session-actions/RenameSession.tsx:33-93`, `shortcuts.ts:92` |
| 5 | Label follows the state; absent for an archived session | `session-actions/context-menus.tsx:44-51` |
| 6 | Forks at the latest completed turn, gives the child a numbered title, places it above the source | `context-menus.tsx:68`, `navigation.ts:340-371`, `packages/api/session-controller/src/commands.ts:74` and `:276` |
| 7 | Not found | n/a |
| 8 | When work is running, asks to "Stop and archive"; shows an undo notice. Ctrl+Shift+A on desktop, Ctrl+Alt+A on web. Not a danger colour | `context-menus.tsx:81-90`, `shortcuts.ts:113`, `ArchiveSession.tsx:148` |

The visual order and the danger colour come from the owner's screenshot, not from this snapshot. Upstream also
offers "Copy Session ID" and "Mark as unread"; neither was requested.

## Findings that shape the design

1. **The library tab has no per-tab slot.** `ngx-decaf-tab` renders only an icon and a title inside each
   `role="tab"` button, and a button cannot contain another button. Its tab list also clips overflow, so a menu
   placed inside it would be cut off.
2. **The library dropdown has no submenu.** Any click on a `menuitem` closes the whole menu, Escape is handled on
   the document, and arrow keys walk every nested item as one flat list.
3. **Pinning has no visible effect today.** `pinnedSessionIds` in
   `harness-workspace-sessions-list.component.ts:162` is read at `:198` but never written, so the Pinned section
   is always empty. `GET /workspaces/baseline` already returns the ids.
4. **A rename event alone would not show.** `SessionTitleService.rename` appends a `session/title` event, while
   `GET /sessions` returns the title stored on the session row. The route has to update both.
5. **A tab can belong to a workspace that is not active.** `openTabs` survives a workspace switch. Every action
   must use the tab's own session, never `activeSessionId` or `activeWorkspaceId`.
6. **A new tab may not exist on the server yet.** `newSession()` only creates a client id, so rename, pin, fork
   and archive would fail until the first message is sent.
7. **The ported shortcut registry is not installed.** `HarnessClientCoreService.installShortcuts` has no caller.
   v1 does not need it.

## Component design

```
app-workspace-topbar-host (src/frontend)
  reads the session-menu registry, passes contributions down
  ngx-decaf-harness-workspace-topbar (src/ui)
    tab strip: [tab button + kebab] per session, then "+", then plugin actions
    ngx-decaf-harness-session-menu     one instance, for the tab whose menu is open
      contributed submenu -> OpenWithAppRowsComponent (src/ui/harness/open-with)
    ngx-decaf-harness-session-rename   dialog
    archive confirmation               shown only when work is running
```

**Tab strip.** Replace `ngx-decaf-tab` in the topbar with the pattern of
`workspace-right-panel.component.html:9-37`: a `role="presentation"` wrapper holding the tab button and a sibling
kebab button. Keep the current look, truncation, title tooltips and scroll-into-view. Keep the current keyboard
model too: arrows move focus and Enter or Space opens the session. The right panel activates on arrow, which here
would load a transcript on every key press. File a ticket for a per-tab actions slot in the library.

**Menu.** One menu instance, rendered outside the scrolling strip and positioned from the kebab's rectangle, kept
inside the viewport. It uses `ngx-decaf-dropdown` and `ngx-decaf-dropdown-item`, with
`src/frontend/src/app/components/shell/region-menu/` as the analog for separators and `<kbd>` hints. The target
session is captured when the menu opens and does not change if the selection changes.

**Submenu.** A small wrapper inside the menu component handles the "Open in" trigger and its panel. It stops
clicks and keys from reaching the parent dropdown, which works around Finding 2 without touching the library. The
submenu exists in the DOM only while it is open. On narrow screens it expands in place below the item.

**Session actions.** Put them in `WorkspaceService`, each taking a session id: `renameSession`,
`setSessionPinned`, `forkSession`, `archiveSession`, `closeTab`, plus a `pinnedSessionIds` signal and a
`workspaceOfSession(sessionId)` lookup. This service already owns the tabs and the session list.

**How the plugin contributes "Open in".** Add an app-level registry next to `workspace-topbar.registration.ts`:

```ts
interface SessionMenuEntry {
  id: string;
  order: number;
  labelKey: string;
  icon: string;
  submenu: Type<unknown>;                              // renders role="menuitem" rows
  available: (injector: Injector) => Signal<boolean>;  // false hides the item
  hostInputs?: readonly string[];                      // workspaceId, apiBaseUrl, apiToken
}
```

`open-with.registration.ts` registers the entry, the host passes the entries to the topbar as an input, and the
menu mounts `submenu` with `ngComponentOutlet`. So `src/ui` knows only the generic shape, and the library knows
nothing about the plugin.

Owner decision needed: the split button still lives in `plugins/open-with/src/ui/`. To share the service and
rows it must either move to `src/ui/harness/open-with/` too (recommended; `open-with.registration.ts` then imports
it from `@harness/ui`) or stay and import `@harness/ui` from the plugin.

**One source of truth for the applications.** Move the catalog, icon loading
and launch code out of the button into `OpenWithCatalogService`, and the application rows into
`OpenWithAppRowsComponent`, both in `src/ui/harness/open-with/` (exported through `@harness/ui`, skill
`harness-ui-components`). The split button and the submenu both use them, so the list, order, icons and errors
are identical by construction. Do not use `src/server/host/open-in-app`: it is a separate, older launcher.

## Behaviour of each action

- **Open in:** launches with the tab's `workspaceId`. Hidden when the plugin is off or no application is found.
  A failure names the application and the reason, as the button does today.
- **Copy path / Copy branch name:** a toast confirms success or failure. Copy branch name is disabled when the
  folder is not a git repository. It copies the workspace's current branch; sessions do not store a branch.
- **Rename:** `PATCH /sessions/:id { title }` calls `SessionTitleService.rename`, then `updateSession` with the
  normalized title. The tab and the sidebar update from the response.
- **Pin:** the label follows the state. The sidebar receives `pinnedSessionIds` as an input.
- **Fork:** `messageId` becomes optional; without it the server forks at the latest completed turn and answers
  `409` when there is none. The view then switches to the child, as TICKET-21-12-2026-13 requires.
- **Archive:** try without stopping work. On `409`, ask "Stop and archive", then retry with `stopActivity: true`.
  On success, close the tab and open the neighbouring one, or the empty workspace state if none is left. Failures
  leave the tab in place.
- **Unsaved new session:** Rename, Pin, Fork and Archive are disabled until the first message.

## Keyboard and accessibility

- The kebab has `aria-haspopup="menu"`, `aria-expanded`, `aria-controls` while open, and a name that includes the
  session title ("Options for Fix login").
- Only the focused tab and its kebab are tab stops, so many tabs do not add many stops. The kebab is always
  visible on the selected tab, and on hover or focus for the others; on touch screens it is always visible.
- Shift+F10, the Menu key and right-click on a tab open the same menu.
- In the menu: arrows, Home and End move; ArrowRight, Enter or Space opens "Open in" and focuses its first
  application; ArrowLeft or Escape closes only the submenu; Escape at the root closes the menu and returns focus
  to the kebab.
- **F2** is handled in the tab button's own `keydown`, so it works only while that tab has focus. There is no
  document listener. It does nothing in the composer, on the kebab or on another control. The hint is exposed
  with `aria-keyshortcuts="F2"` on the tab.
- **Ctrl+Shift+A** follows the same scope in v1. Some browsers use this combination themselves, so slice 4 checks
  it in Chrome and Firefox before the hint is shown.
- The rename dialog traps focus, selects the text, ignores Enter during IME composition, and returns focus to the
  tab. Analog: `src/ui/harness/chat/harness-rewind-confirm/`.
- Archive uses a danger text colour with its `dark:` pair and keeps its text label. After it closes a tab, focus
  goes to the neighbouring tab.

## Files to change

| Area | Files |
|:--|:--|
| Server | `src/server/controllers/sessions.controller.ts`, `src/server/services/SessionsApiService.ts`; `src/core/session/SessionLogService.ts` for the fork scope (TICKET-21-12-2026-13) |
| API contract | `src/ui/harness/workspaces/workspace-api.ts`, `src/frontend/src/app/services/harness-api.client.ts` |
| Workspace state | `WorkspaceService`; `harness-workspace-sessions-list` and `harness-workspace-sidebar` (pinned input) |
| Topbar UI | `harness-workspace-topbar/*`; new `harness-session-menu/` and `harness-session-rename/` beside it; `src/ui/harness/public-api.ts` |
| Host and registry | `workspace-topbar-host/*`; new `src/frontend/src/app/plugins/session-menu.registration.ts`; `open-with.registration.ts`; `open-with-ui.d.ts` |
| Open-with UI | `src/ui/harness/open-with/`: new catalog service and rows component; `src/ui/harness/public-api.ts`; the button uses both (see the owner decision under "Component design") |
| Text and docs | `src/frontend/src/assets/i18n/{en,pt}.json`, `PARITY.md`, `plugins/open-with/{README,AGENTS}.md`, component READMEs, `DESIGN.md` if a token or menu rule changes |

## Implementation slices

Commit or settle the uncommitted topbar and open-with work first; slices 2 and 3 edit the same files.
Frontend specs run with `npm run test:frontend -- <spec globs>`, in one call per slice.

1. **Server: rename and fork.** Add the title route, make `messageId` optional, and resolve
   TICKET-21-12-2026-13 (child scope, nested sidebar row with icon).
   *Check:* integration tests show that a renamed title comes back from `GET /sessions` and survives a restart;
   that a fork without `messageId` uses the latest completed turn; that `409` is returned when there is none; and
   that the child is listed in its workspace.
2. **Shared open-with catalog.** Extract the service and the rows component; no visible change.
   *Check:* the existing open-with specs pass unchanged, and a new spec shows that the button and a standalone
   rows component list the same ids in the same order from one catalog request.
3. **Tab strip and menu shell.** New strip, kebab, menu, Copy path, Copy branch name.
   *Check:* specs cover tab keyboard behaviour, focus return, and copying the path of a tab from a non-active
   workspace. Screenshots at wide and 390 px, light and dark, show the menu is not clipped.
4. **Rename, Pin, Archive.** Service methods, dialogs, pinned input, F2 and Ctrl+Shift+A.
   *Check:* specs show F2 opens rename from a focused tab and does nothing from the composer; pinning moves the
   row to the Pinned section; a `409` archive asks first; and archiving the active tab opens its neighbour. Also
   check Ctrl+Shift+A by hand in Chrome and Firefox.
5. **"Open in" submenu.** Registry, registration, submenu wrapper.
   *Check:* specs show the submenu ids equal the split button ids, launching sends the tab's `workspaceId`, and
   the item is absent when the catalog returns `404`. Walk the submenu by keyboard in the browser.
6. **Fork item and close-out.** Wire Fork to slice 1; update docs, i18n and `PARITY.md`; file the library ticket.
   *Check:* a live fork opens the child, nested under its parent. Then run lint, both type checks, the full
   frontend suite and an accessibility pass.

## Open questions for the owner

1. **What should "Switch to terminal UI" do?** The harness has no terminal version of a session.
   *Recommendation:* leave it out of v1. Showing a disabled item would promise something that does not exist. If
   you meant opening the existing shell panel, that is a small change, but it needs a different label.
2. **Should Ctrl+Shift+A also work only on the focused tab?** Your rule covers F2 only.
   *Recommendation:* yes for v1. It avoids archiving by accident and clashing with browser shortcuts.
3. **Should archiving always ask for confirmation?**
   *Recommendation:* only when work is running, as upstream does, with an Undo action in the toast. The unarchive
   route already exists.
4. **Should a fork get a numbered title, such as "Fix login (2)"?** Upstream does this.
   *Recommendation:* keep the parent's title in v1. The nested row and the fork icon you asked for already tell
   them apart in the sidebar; add numbering if the tabs prove confusing.
5. **Should "Copy path" stay in the "Open" button's menu too?**
   *Recommendation:* yes. It is already there and costs nothing to keep.

STATUS: DONE
