# Terminal parity

**Approved**: 2026-12-22 - user: "aqui tem que funcionar" (this is the request; the choices under Assumptions and Open questions are shown to the owner before any code)

## Problem

The Terminal tab of the right panel does not hold a terminal. The shell behind it is connected through plain pipes: a program that asks gets `not a tty`, `TERM` is `dumb`, and the size of the window never reaches the process. So nothing has colours, `vim` and `htop` do not open, the Tab key completes nothing, and what is typed appears after a poll of 700 ms that redraws the whole screen. There is one terminal per session, it dies when the page is reloaded or the session is left, and it has no setting that can be saved. The user keeps another terminal program open beside the harness for everything.

When this ships, the user opens up to three real shells per session in the right panel, runs full-screen programs in them, finds them running after a reload or after visiting another session, chooses shell, font, size and theme, and can see and use the terminals the agent opens.

## Shape

This reuses the session registry of `@decaf-ts/integrations` through its replaceable backend, the library's terminal emulator, the instance tabs of the right panel, the palettes that already exist for the application theme, and the event-stream and command pattern of the browser plugin. The rules that change an outcome (who lives, who dies, limits, colours, fonts, links, order of input) run in the plugin's backend services and in pure helpers, both reached by the present test commands.

1. The Terminal card asks the panel for a new tab -> `HarnessRightPanelComponent` (exists) - mints one instance per terminal through door 5, refuses the fourth
2. `TerminalComponent` (exists) - decides attach, park or close from the life of its tab, and draws through the library emulator
3. `TerminalPtyClient` (exists) - holds one event stream for the whole page and sends commands in order, joining the keys typed while one is in flight
4. `TerminalController` (exists) - routes of the Surface table, behind the present host, origin and token guards
5. `TerminalLiveService` (new) - table of live terminals: limit, grace, parked, transcript, waits, pin; finds the folder through `WorkspaceRegistry` (exists)
6. `PtySessionService` (exists) - keeps identity and cleanup, over `NodePtyBackend` (door 1), which starts a real terminal and hands its output on
7. The eight agent tools (door 4) - enter at `TerminalLiveService`, only while their switch is on
8. `TerminalSettingsService` (new) - keeps `TerminalSettings` (door 3) and tells open pages of a change
9. out: output, exit, list and settings events on the stream; the colours come from `WorkspacePreferences` (door 6)

```mermaid
sequenceDiagram
    participant P as HarnessRightPanelComponent
    participant T as TerminalComponent
    participant K as TerminalPtyClient
    participant C as TerminalController
    participant L as TerminalLiveService
    participant W as WorkspaceRegistry
    participant R as PtySessionService
    participant B as NodePtyBackend
    participant A as Agent tools
    participant S as TerminalSettingsService
    P->>T: 1. new tab with its own key
    T->>K: 2. attach, park, close
    K->>C: 3. one stream, ordered commands
    C->>L: 4. guarded command
    L->>W: 5. folder of the workspace
    L->>R: 5. start or reuse the shell
    R->>B: 6. real terminal
    B-->>L: 6. output, exit
    A->>L: 7. create, send, read, wait
    S-->>K: 8. settings changed
    L-->>K: 9. replay, then live output
    K-->>T: 9. write to the emulator
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | A terminal was owned by the session name sent by the client. It now has its own id, minted once per tab, so a conversation that gets its id after the first message keeps its shell. |
| stored data | `TerminalSettings` is stored for the first time; its five present fields begin with the environment values. `WorkspacePreferences` gains `terminalTheme`, read as "follow the application" when absent. Nothing to migrate. |
| palettes | `src/ui/harness/theme/theme-palettes.ts` moves to `src/shared/settings/`, so that the server checks the name against the same list. Values do not change. |
| readers | `ThemePaletteService`, the Appearance section and the Workspace settings form read the moved list. `HarnessPreferencesService.saveWorkspace` names each field and must carry the new one. |
| client transport | `TerminalPtyTransport` keeps its name, token and provider; its methods become those of the live routes. The polling, `helpers/terminal-session.ts` and the page-leave close go away. |
| present routes | `/terminal/pty/sessions*` stay as they are, over the pipes; the page no longer uses them. |

```mermaid
erDiagram
    TerminalSettings ||--o{ LiveTerminal : "shell of the next ones"
    WorkspacePreferences ||--o{ LiveTerminal : "theme"
    Session ||--o{ LiveTerminal : "up to three of the user"
```

New: `TerminalSettings` becomes a stored row (door 3). `LiveTerminal` is a process in memory, never stored. One-way constraints: `TerminalSettings.id` is always `terminal`.

```mermaid
stateDiagram-v2
    [*] --> Attached : attach starts or finds the shell
    Attached --> Parked : its session leaves the screen, or the view is unmounted
    Parked --> Attached : the user comes back
    Attached --> Grace : the page is gone without a word
    Grace --> Attached : back within 30 s
    Grace --> Closed : 30 s passed
    Attached --> Closed : tab closed
    Parked --> Closed : session archived
    Attached --> Exited : the shell ends
    Exited --> Attached : attach starts a fresh shell
    Closed --> [*]
```

## What is reused

| Piece of the screen | What is used |
| --- | --- |
| Terminal surface, fitting, IME, cursor | `ngx-decaf-terminal-emulator` of the library, as it is today |
| Colours, links, Tab key, copy keys, end of a replay | one helper of the plugin over the emulator instance the library already holds; the gaps are listed for the library in `TICKET-21-12-2026-20` |
| Tab, several tabs, title, drag, split, hourglass | right panel instances and `badge(key)`; three small additions to the panel (door 5) |
| Tab menu | `ngx-decaf-dropdown` with the panel and item classes of Open with |
| Notices: connecting, failed, shell not found, terminal support missing with the repair command, the agent is waiting | the present notice block of `TerminalComponent` with `ngx-decaf-button` and `ngx-decaf-icon` |
| Terminal settings | `TerminalSettings`, drawn by the renderer |
| Terminal theme | one select field in `WorkspacePreferencesSettings`, as Default editor |
| Theme list | the 20 palettes of the Appearance section |
| Active session | `WorkspaceService.activeSessionId` |

New components: none.

## Surface

Prefix `/terminal/live`. `:client` is an id the page makes for itself. Every route also answers `401` without a required token, `403` for a foreign origin, and `404` while the plugin is off.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /terminal/live/:client` | - | event stream: `ready`, `replay`, `data`, `exit`, `list`, `settings` | `200`, `401`, `404` | whoever passes the REST guard |
| `POST /terminal/live/:client/attach` | `{ id, workspaceId?, sessionId?, cols?, rows? }` | `TerminalInfo` | `200`, `400`, `401`, `404`, `409`, `422`, `503` | same |
| `POST /terminal/live/:client/input` | `{ id, data }` | `{ ok: true }` | `200`, `400`, `401`, `404`, `409` | same |
| `POST /terminal/live/:client/resize` | `{ id, cols, rows }` | `{ cols, rows }` | `200`, `400`, `401`, `404` | same |
| `POST /terminal/live/:client/park` | `{ id }` | `{ ok: true }` | `200`, `401`, `404` | same |
| `POST /terminal/live/:client/close` | `{ id }` | `{ ok: true }`, also when it is gone | `200`, `401` | same |
| `POST /terminal/live/:client/watch` | `{ workspaceId?, sessionId? }` | `{ ok: true }`, then a `list` event | `200`, `400`, `401` | same |
| `POST /terminal/live/:client/skip-wait` | `{ id }` | `{ skipped }` | `200`, `401`, `404` | same |
| `POST /terminal/live/:client/pin` | `{ id, scope }`, `workspace`, `global` or `null` | `TerminalInfo` | `200`, `400`, `401`, `404` | same |
| `GET /terminal/status` | - | `{ available, shell, shellName, cause?, command? }` | `200`, `401` | same |
| `GET /terminal/settings` | - | `TerminalSettings` | `200`, `401` | same |
| `PUT /terminal/settings` | the fields to change | `TerminalSettings` | `200`, `400`, `401` | same |

`409` on attach is `terminal-limit`, on input `terminal-exited`; `422` is `shell-not-found` with the name; `503` is `terminal-unavailable`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Native dependency | `node-pty` `^1.1.0` in the root `package.json`, an optional peer of the plugin, loaded only by `import("node-pty")` inside `NodePtyBackend implements PtyBackend`. On Linux it is compiled at install. When it cannot load, the server starts and the tab shows the cause and the repair command. | `script` of util-linux: no reliable resize and no Windows. Waiting for a release of `@decaf-ts/integrations`: the terminal would stay broken until then. |
| 2. Transport | One event stream per page for all its terminals, and one POST per command, as the browser plugin. A `replay` event carries what was kept, in the same step that starts the live output. | A WebSocket: the server has no upgrade path for plugins, the guards do not run on an upgrade, and a browser cannot send the token header there. One stream per terminal: a browser opens about six connections per server, and the panel keeps every session's tabs mounted. |
| 3. Settings row | `@table("harness_terminal_settings")` `TerminalSettings`, id `terminal`, with new `agentTools` `false`, `shell` `""`, `shellArgs` `""`, `fontFamily` `""`, `fontSize` `12` | The settings document of the application: the plugin owns these. |
| 4. Agent tools | `terminal_create`, `terminal_list`, `terminal_send`, `terminal_read`, `terminal_wait_for`, `terminal_resize`, `terminal_signal`, `terminal_close`; off until `agentTools` is on | Showing the sessions of the present `pty` tool: they run over pipes, have no title and cannot be waited for. |
| 5. Right panel | `RightPanelEntry` gains `newInstance?(): RightPanelInstance`, `unavailable?(open: readonly string[])` with the text key of the reason, `closed?(key): void` and `tabActions?(key)`; `setRightPanelGuests(entryId, instances)` keeps tabs that the server decides: they are not saved with the panel, and leaving the list never calls `closed` | `canClose()`: the panel also calls it on every tab when the user leaves the workspace, so it would kill what must live. |
| 6. Theme field | `WorkspacePreferences.terminalTheme`: `"app"` or the id of one of the palettes | A second list of terminal themes. |

- Nothing else in this change is hard to reverse

### What `@decaf-ts/integrations` lacks

Installed version 1.8.1, `pty`: a backend that opens a real terminal; a way to receive output and exit as they happen; the raw output kept for a replay; a resize that reaches the process; `TERM`, a login shell and shell arguments. Until it is published, `NodePtyBackend` in the plugin gives all five through the `PtyBackend` seam that exists, with no change to the package. When it is published, that one file goes away and the core `pty` tool gains the same.

## Criteria

### S1: A real terminal, live (P1)

The user types and sees, as in any terminal program.

**Acceptance Criteria**

1. WHEN a terminal starts THEN its program SHALL run on a real terminal with `TERM=xterm-256color`, `COLORTERM=truecolor` and the size of the tab, in the folder of the workspace the server registered under `workspaceId`; an unknown workspace SHALL answer `404`, a session without a workspace SHALL use the workspace root configured in the server, and a path in the request SHALL be ignored.
2. The shell SHALL be the one of the settings, else `$SHELL`, else the login shell of the account, else `/bin/bash`; on Windows the first PowerShell 7 found, else `powershell.exe`. It SHALL start as a login shell unless arguments are set, which replace the default ones.
   - `shell` with quotes around a path with spaces -> the path; a name not on the `PATH` -> `422 shell-not-found` and nothing starts; `-c "a b"` -> two arguments
3. The environment of a terminal of the user SHALL be that of the server without the harness's own variables (names with a double underscore after the first word, names starting `HARNESS_`, `ENCRYPTION_KEY`) and without the keys of the model providers, by name and by value, so that the user's own tokens work. A terminal of the agent SHALL receive no key, token, secret, password or connection string at all.
4. WHEN the program writes THEN the page SHALL receive it on the stream without a poll, and WHEN keys are typed THEN they SHALL reach the program in the order typed, keys typed during a request joined into the next one.
5. IF every page that shows a terminal reads slower than the program writes THEN the server SHALL pause the program for that burst, and one slow page SHALL NOT pause it while another reads. A page whose stream moves nothing for 10 s, or with more than 4 MB of output waiting, SHALL be dropped and SHALL get the replay when it comes back. A second stream with the same page id SHALL replace the first.
6. WHEN the tab changes size THEN the program SHALL get the new size, kept between 2 and 1024; a tab that has no size yet SHALL attach without one, at 80 by 24, and send it when it is first shown.
7. IF terminal support cannot be loaded THEN the server SHALL start as always, attach SHALL answer `503`, and the tab SHALL show the cause, the repair command with a copy button, and Retry. The command SHALL be `npm install node-pty@^1.1.0` for a missing package and `npm rebuild node-pty` for one that does not load.

### S2: Life of a terminal (P1)

It is there when the user comes back, and gone when the user closes it.

**Acceptance Criteria**

8. WHEN the session of a terminal leaves the screen, the workspace is left or the view is unmounted THEN the terminal SHALL be parked and keep running with no time limit. WHEN the user comes back THEN the same shell SHALL show what was written meanwhile.
9. WHEN the page is reloaded or lost THEN the terminals it showed SHALL live for 30 s (`TERMINAL__LIVE__GRACE_MS`) and be found again by the reloaded page; after that they SHALL be closed. Parked ones SHALL NOT be closed by a reload. A tab that is open but not in front SHALL attach too, so a reload does not end it.
10. The server SHALL keep the last 1 MiB of output of each terminal, also after its program ended, and send it on attach before any live output. WHILE a replay is being drawn the page SHALL NOT send the answers the emulator gives to old questions in it.
11. WHEN the user closes the tab THEN the process SHALL be killed at once; WHEN a session is archived or the plugin stops THEN its terminals SHALL be closed.
12. WHEN the program ends THEN the tab SHALL say so with the exit code and stay readable; a new attach SHALL start a fresh shell.
13. WHEN a new conversation gets its id with its first message THEN its terminals SHALL go on, now of that session; a terminal that has a session never changes it. IF the page is gone before that THEN a terminal with no session SHALL be closed after the 30 s even when parked, because its panel is not saved.

### S3: Tabs, keys and links (P1)

Several terminals, usable by hand.

**Acceptance Criteria**

14. WHEN the user presses the Terminal card THEN a new terminal SHALL open in its own tab, named after the shell, with a number from the second on. At three in the session (`TERMINAL__LIVE__MAX_PER_SESSION`) the card SHALL be off and say why, and the server SHALL answer `409`. A new conversation without an id counts as one session per workspace. Terminals of the agent and terminals whose program ended SHALL NOT count.
15. The Tab key SHALL reach the program. Copy SHALL work with Ctrl+Shift+C, Ctrl+Insert and Cmd+C, paste with Ctrl+Shift+V, Shift+Insert and Cmd+V, and with the menu of the browser; Ctrl+C without a copy SHALL interrupt.
16. WHEN the user presses Ctrl or Cmd and clicks an `http` or `https` address THEN it SHALL open in a new browser tab without access to this page; a plain click SHALL select text and no other scheme SHALL open.
   - an address inside parentheses -> without the last one; an address with its own pair of them -> whole
17. IF the stream is lost THEN the page SHALL connect again each 2 s, show that it is reconnecting, and after three failures in a row show the reason and Retry.

### S4: Theme and settings (P1)

The look and the shell are the user's choice.

**Acceptance Criteria**

18. The Workspace settings SHALL have a select "Terminal theme" with "Follow the application" first and the 20 palettes after it. WHEN it is saved THEN open terminals SHALL change without a new shell; each palette SHALL follow the light or dark mode of the application.
19. The 16 colours, text, background, cursor and selection SHALL come from the palette: black is the background, white the muted text, each bright colour is mixed 22% with white in dark mode and with the text in light mode, the selection is the accent at 30% dark and 25% light. "Follow the application" with the default palette SHALL use the terminal tokens that exist in `tokens.css`. A colour a program asks for SHALL NOT be changed for contrast.
20. The Terminal settings SHALL save shell, shell arguments, font family, font size and the switch of the agent's tools; font SHALL apply at once to open terminals and shell to the next ones. The question and approval fields that show today SHALL save and take effect too, and the surface switch SHALL leave the form, because turning it off would remove the form's own route.
21. The size SHALL be 12 by default and stay between 10 and 20, and SHALL also change with Ctrl or Cmd and `+`, `-` or the wheel while a terminal has the focus. The font SHALL be the one of the settings, else the code font of the application, always ending in a monospaced one, with the installed icon fonts after it.

### S5: Terminals of the agent, and pinned ones (P2)

The user sees and shares what the agent runs.

**Acceptance Criteria**

22. WHILE `agentTools` is on the agent SHALL have the eight tools of door 4; WHILE it is off they SHALL NOT exist. WHEN it is turned off THEN the terminals the agent opened SHALL be closed.
23. The tools SHALL reach only terminals of their own session; any other id SHALL answer as unknown. `terminal_create` and `terminal_send` SHALL need approval, and `terminal_create` SHALL be confined by the sandbox policy as the `pty` tool, or refuse with `SANDBOX_UNAVAILABLE`.
24. WHEN the agent opens a terminal THEN a tab with its title SHALL appear in the panel of that session, where the user can type; WHEN the agent closes it THEN the tab SHALL go. Closing the tab SHALL kill it. Attaching SHALL NOT start or restart its program, one that ended SHALL show what it wrote, and the agent's next call on one the user closed SHALL say so.
25. `terminal_wait_for` SHALL look for a pattern in everything kept, 10 s by default, and answer `found` with place and text, `timeout`, `exited` or `skipped`. WHILE it waits THEN the tab SHALL show an hourglass and a line with the pattern and "Skip wait", which ends the wait.
26. The menu of a tab SHALL have Close, Close others, Close to the left and Close to the right, and for a terminal Pin to workspace, Pin everywhere or Unpin. A pinned terminal SHALL show in the panels of the other sessions of that workspace, or of all, on the same shell. Unpin SHALL only take it from those panels; closing any of its tabs SHALL kill it. In the other panels its tab SHALL carry a pin mark and name the conversation it comes from.

## Out of scope

| Excluded | Why |
| --- | --- |
| Search inside the terminal | The reference for the behaviour has none; see Assumptions. |
| Opening a terminal by itself when a lower panel first opens | The harness has one right panel and no lower panel. |
| Terminals that survive a restart of the server | A process ends with its server; the tab then starts a fresh shell. |
| The core `pty` and `bash_persistent` tools of the agent | They keep their pipes until `@decaf-ts/integrations` has a real terminal. |
| Changes in `@decaf-ts/for-angular` | One agent at a time changes it; the four gaps go to `TICKET-21-12-2026-20`. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Leaving the workspace | The terminals keep running, parked | The owner's rule to kill names the browsers; a terminal may be running a build or a server. After the browser is closed they live until the session is archived or the server stops. Alternatives: kill them on leaving, or after some hours parked. | n |
| Transport | Event stream and commands | Door 2. Alternative: WebSocket, with a new upgrade path, its guards and the `ws` dependency in the core. | n |
| Real terminal | `node-pty`, installed before the server lane starts | Door 1. Alternative: first a release of `@decaf-ts/integrations` with it inside. | n |
| Environment of the shell | Without the harness configuration | Keys of the model providers would be readable by every program. Alternative: the whole environment. | n |
| Font size | 12, from 10 to 20 | The owner took sizes from the theme reference. Alternative: 13, from 9 to 32. | n |
| Search in the terminal | Not built | It costs one more package and about 150 lines. Alternative: add it as a slice of its own. | n |
| The agent's terminals beside the `pty` tool | Both exist while the switch is on | Removing a core tool is another decision. Alternative: hide `pty` while the switch is on. | n |
| Pinned terminals | Built, last slice | The owner asked for everything that works there. Alternative: leave it out, together with the tab menu. | n |

**Open questions:**

1. `blocks` - May `node-pty` be installed in this repository (`npm install node-pty@^1.1.0`)? It is compiled on this machine and no implementer may install packages.

## Differences from the source

None - no picture binds this feature

## Sources

- The owner's words of 2026-12-22 - binding - what works in the reference must work here; themes, font sizes and terminal tokens; the entry "Terminal theme" in the workspace settings; leave to change `@decaf-ts/integrations`.
- `TICKET-21-12-2026-20` - binding - gaps of the emulator.
- `TICKET-22-12-2026-03` - binding - sessions nobody uses must end; AC 9 and AC 13 settle the lost pages, the parked ones are the first row of Assumptions.

## Skills

| Skill | Why it applies |
| --- | --- |
| `harness-plugin` (repo) | Bundle, controller, service, settings model, tools. |
| `harness-ui-components` (repo) | Place, reuse, transport, tab menu. |
| `decaf-angular` (repo) | Library first, workaround plus ticket. |
| `decaf-angular-styling` (repo) | Tokens and `theme.ts`. |
| `decaf-angular-testing` (repo) | Component specs. |
| `security-check` (global) | A shell behind HTTP: origin, folder, environment, sandbox. |
| `angular`, `typescript`, `frontend-design`, `accessibility-audit` (global) | Signals, pure helpers, frontend gate, WCAG 2.2 AA. |
| `playwright-cli` (global) | The one walk of the screen lane. |
