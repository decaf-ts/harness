# Right panel terminal

**Approved**: 2026-12-21 - user: "the right panel \"Terminal\" entry is a placeholder. Make it a working interactive terminal using the terminal emulator component already delivered in for-angular (`terminal` entry, `terminal-emulator`; ticket archived at /home/demerson/development/pdm/decaf/decaf-ts/for-angular/workdocs/ai/artifacts/.history/TICKET-21-12-2026-04-terminal-emulator-component-based-on-dsh.md), wired to the harness terminal backend (plugins/terminal). dsh reference (read-only): /home/demerson/development/saaskit/harness/upstream/packages/client/ui-sidebar-terminal." (team mode: plan review waived; verification is the team reviewer's)

## Problem

The Workspace right panel lists a Terminal entry as a launcher card, but opening it
mounts `WorkspacePanelStubComponent` with the "Not available yet." empty state
(`src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stubs.registration.ts:11-29`).
The terminal emulator component (`TerminalEmulatorComponent`,
`ngx-decaf-terminal-emulator`, in `@decaf-ts/for-angular/terminal`) and the persistent PTY
backend (`plugins/terminal/src/backend/http/TerminalController.ts:241-439`,
`TerminalPtyService` at `plugins/terminal/src/backend/pty/TerminalPtyService.ts:118-372`)
already exist, but nothing in the frontend mounts the emulator or calls the PTY routes.

Who pays: every harness user who opens the Terminal card for a shell and gets a dead
placeholder. The archived ticket that delivered the emulator names this panel wiring as the
follow-up consumer task (`TICKET-21-12-2026-04-terminal-emulator-component-based-on-dsh.md`).
The owner request (2026-12-21) asks for a working interactive terminal in the right panel
using that component, wired to the harness terminal backend.

When this ships, opening Terminal in the Workspace right panel shows a live shell rendered
by the xterm emulator: typing goes to the PTY session, output refreshes from the session,
the grid resizes with the panel, and the status shows connecting, connected, disconnected,
exited or failed states.

## Shape

This reuses the delivered `TerminalEmulatorComponent` from
`@decaf-ts/for-angular/terminal`, the existing right-panel registry and host
(`WorkspaceRightPanelComponent`), and the existing `/terminal/pty/sessions` REST routes of
`plugins/terminal`; it duplicates none of them. The rules that change an outcome (owner
resolution, snapshot screen normalization, status derivation and transition guards) live in
a pure module beside the component that the frontend test runner reaches.

1. The user opens the Terminal card -> `WorkspaceRightPanelComponent` (exists) mounts the
   component registered as `terminal.panel` by `workspace-terminal.registration` (new) and
   forwards the `sessionId` and `apiBaseUrl` host inputs.
2. `WorkspaceTerminalComponent` (new) resolves the PTY owner (`sessionId`, falling back to
   `default`) through `terminal-session.ts` (new) and calls `TerminalPtyClient` (new) to
   `POST /terminal/pty/sessions?owner=<owner>`.
3. `TerminalController` (exists) -> `TerminalPtyService` (exists) -> the packaged PTY
   runtime opens one persistent shell and returns a `snapshot` frame (`type`, `sequence`,
   `screen`, `lines`, `totalLines`, `info`, `writable`).
4. The component applies the frame through `terminal-session.ts` (new), normalizes the
   snapshot lines to `\r\n`, and calls `TerminalEmulatorComponent.reset` (exists) with the
   screen; `writable` follows the frame and a serialized poll timer starts.
5. User input: `TerminalEmulatorComponent` emits `dataEvent` -> `TerminalPtyClient` (new)
   sends `POST /terminal/pty/sessions/:id/input` with `{ data, submit: false }` ->
   `TerminalController` (exists) -> `TerminalPtyService` (exists) forwards the raw bytes
   to the shell stdin.
6. Grid resize: `TerminalEmulatorComponent` (exists) emits `resizeEvent` -> `TerminalPtyClient`
   (new) sends `POST /terminal/pty/sessions/:id/resize` with `{ cols, rows }`.
7. Poll tick: `TerminalPtyClient` (new) calls
   `GET /terminal/pty/sessions/:id?owner=<owner>` (reconnect snapshot); when `sequence` or
   `info.status` changed, the component resets the emulator with the new screen and updates
   status, writable and exit code; a terminal state stops the timer.
8. Closing the panel tab destroys the component -> it clears the timer, ignores in-flight
   responses, and calls `POST /terminal/pty/sessions/:id/close?owner=<owner>` once.
9. out: the rendered terminal screen, toolbar status and error text; no stored data shape
   changes.

```mermaid
sequenceDiagram
    participant WRP as WorkspaceRightPanelComponent (exists)
    participant WT as WorkspaceTerminalComponent (new)
    participant TS as terminal-session.ts (new)
    participant PC as TerminalPtyClient (new)
    participant TC as TerminalController (exists)
    participant TP as TerminalPtyService (exists)
    participant EM as TerminalEmulatorComponent (exists)
    WRP->>WT: 1. mount with sessionId, apiBaseUrl
    WT->>TS: 2. resolve owner and state shape
    WT->>PC: 2. open(owner)
    PC->>TC: POST /terminal/pty/sessions?owner
    TC->>TP: open(owner, request)
    TP-->>PC: 3. snapshot frame
    PC-->>WT: snapshot
    WT->>TS: 4. apply snapshot
    WT->>EM: 4. reset({ screen })
    EM-->>WT: 5. dataEvent { data, typed }
    WT->>PC: 5. input(owner, id, data, false)
    PC->>TC: POST /terminal/pty/sessions/:id/input
    TC->>TP: write(owner, id, data)
    EM-->>WT: 6. resizeEvent { cols, rows }
    WT->>PC: 6. resize(owner, id, cols, rows)
    PC->>TC: POST /terminal/pty/sessions/:id/resize
    WT->>PC: 7. reconnect(owner, id) on poll
    PC->>TC: GET /terminal/pty/sessions/:id?owner
    TC->>TP: reconnect(owner, id)
    TP-->>PC: snapshot frame
    PC-->>WT: snapshot
    WT->>EM: 7. reset({ screen }) when sequence changed
    WT->>PC: 8. close(owner, id) on destroy
    PC->>TC: POST /terminal/pty/sessions/:id/close?owner
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | The Workspace right-panel Terminal entry meant a placeholder stub ("Not available yet."). It now means a live PTY shell panel. No other module branches on it; the registry entry id moves from `stub.terminal` to `terminal.panel`. |
| stored data | nothing to migrate - PTY sessions are ephemeral backend processes; the panel keeps no persisted state. |
| readers | The Workspace right panel launcher and tab host read the new `terminal.panel` entry (`WorkspaceRightPanelComponent`, `WorkspacePageModel`). |

Data: none - no stored data is read or written; the panel uses only the existing
ephemeral PTY session routes.

## Surface

None - nothing consumed outside; the panel consumes the existing `/terminal/pty/*` routes
without changing their request or response contract.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| Root xterm dependency declaration | Root `package.json` declares `"@xterm/xterm": "^6.0.0"` and `"@xterm/addon-fit": "^0.11.0"` (matching the installed packages already present in `node_modules`, no install run; the lockfile is not regenerated in this task) | Rely on `@decaf-ts/for-angular`'s optional peer declaration only - the harness manifest would not carry the runtime dependency, and an npm resolution that enforces optional peers would make the emulator unavailable |

- Nothing else in this change is hard to reverse.

## Criteria

### S1: Terminal card mounts a live emulator (P1)

**Acceptance Criteria**

1. WHEN the user opens the Terminal card in the Workspace right panel THEN the system SHALL mount `WorkspaceTerminalComponent` (`app-workspace-terminal`) in the tab panel instead of `WorkspacePanelStubComponent`, and SHALL show the `ngx-decaf-terminal-emulator` screen.
2. The right-panel registry SHALL register exactly one terminal entry with id `terminal.panel`, label key `harness.workspace.rightPanel.terminal.label`, description key `harness.workspace.rightPanel.terminal.description`, icon `terminal-2`, order `30`, component `WorkspaceTerminalComponent`, and `hostInputs: ["sessionId", "apiBaseUrl"]`; the stubs registration SHALL NOT register a `terminal` or `stub.terminal` entry.
3. WHEN the component loads THEN the system SHALL send `POST /terminal/pty/sessions?owner=<owner>` with the owner resolved from the `sessionId` input or `"default"` when it is empty, and SHALL attach the configured bearer token when present.
4. WHILE the open request is pending the system SHALL show a `role="status"` loading message (`harness.workspace.rightPanel.terminal.starting`) and disable the terminal input (`writable` false).
5. WHEN the open request returns a `snapshot` frame THEN the system SHALL call the emulator `reset` with the frame `lines` joined by `\r\n`, set `writable` from the frame, and show the connected status for a running session.
6. IF the open request fails or the endpoint answers `401`, `404`, `500` or a network error THEN the system SHALL show a `role="alert"` message naming the failure and a New terminal button, and SHALL keep the emulator read-only (`writable` false).

### S2: Input, resize, output refresh and lifecycle (P1)

**Acceptance Criteria**

7. WHEN the emulator emits `dataEvent` with data THEN the system SHALL send `POST /terminal/pty/sessions/:id/input?owner=<owner>` with `{ data, submit: false }`, preserving carriage returns and escape sequences, and SHALL trigger one immediate reconnect poll.
8. WHEN the emulator emits `resizeEvent` with `{ cols, rows }` THEN the system SHALL send `POST /terminal/pty/sessions/:id/resize?owner=<owner>` with `{ cols, rows }` while the session is running.
9. WHILE a session is running the system SHALL poll `GET /terminal/pty/sessions/:id?owner=<owner>` every 700 ms with at most one request in flight; WHEN the returned `sequence` or `info.status` differs from the last applied frame THEN the system SHALL reset the emulator with the new snapshot screen and update the status, writable and exit code.
10. IF a poll fails THEN the system SHALL mark the terminal disconnected, stop the poll timer, keep the last screen visible, show a `role="alert"` message and a Reconnect button, and set `writable` false.
11. WHEN the user activates Reconnect on a disconnected terminal THEN the system SHALL call `GET /terminal/pty/sessions/:id?owner=<owner>`; on success it SHALL apply the snapshot, set the status connected and restart polling; on failure it SHALL stay disconnected and show the error.
12. WHEN a snapshot reports an exited process THEN the system SHALL stop polling, set `writable` false, show the exited status with the exit code (or a dash when null), and keep New terminal available.
13. WHEN the user activates New terminal THEN the system SHALL close the current session when one is open (best effort), reset the emulator, show the starting state and open a fresh PTY session for the same owner.
14. WHEN the component is destroyed (panel tab closed) THEN the system SHALL clear the poll timer, ignore any in-flight poll or open response, and send at most one close request for the session that was open.
15. IF the emulator reports xterm unavailable THEN the system SHALL keep the panel shell and status chrome rendered and rely on the emulator's own `role="status"` unavailable message without sending input.
16. The emulator SHALL keep its accessible name from the translated `agent.terminal.emulator.label` fallback or the host `ariaLabel`, SHALL release focus on `Tab` and `Shift+Tab`, and the toolbar buttons SHALL have translated accessible names.

### S3: Localization and dependency contract (P1)

**Acceptance Criteria**

17. The system SHALL keep every new string under `harness.workspace.rightPanel.terminal.*` present with a non-empty value in both `src/frontend/src/assets/i18n/en.json` and `src/frontend/src/assets/i18n/pt.json`.
18. The system SHALL declare `@xterm/xterm` as `^6.0.0` and `@xterm/addon-fit` as `^0.11.0` in the root `package.json` without running an install, and `@decaf-ts/for-angular/terminal` SHALL resolve `TerminalEmulatorComponent` from the linked `angular-lib` build.

## Out of scope

| Excluded | Why |
| --- | --- |
| Multiple terminal sessions or tabs inside one panel tab | The right panel already owns the tab strip; one session per panel tab is the minimal working terminal and matches the owner's placeholder replacement. |
| New backend SSE PTY stream or changes to `plugins/terminal` | The packaged PTY runtime has no subscription seam; the owner asks for wiring to the existing PTY routes and the archived ticket names `/terminal/pty/sessions` and `TerminalPtyService`. |
| Raw byte/ANSI streaming and scrollback preservation across polls | The existing reconnect snapshot is the canonical rendered screen; snapshot polling keeps the wiring small and deterministic. |
| Shell chooser, terminal rename, agent-controlled terminal hand-back, retention policies | These belong to the broader dsh terminal surface and have no harness backend contract here. |
| Session list restore/reattach on panel remount | A panel tab owns one newly opened session and closes it on destroy; orphan recovery is deferred. |
| Plugin-package UI ownership under `plugins/terminal` or `src/ui/harness` | The panel is app shell contribution code under `src/frontend/src/app`, matching the right-panel registration pattern; moving it to the plugin package touches the plugin loader and requires a plugin rebuild. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Session count per panel tab | One PTY session opened automatically on mount and closed on destroy | The panel card is the terminal surface; the right panel already provides tabs. | n |
| PTY owner scope | `sessionId` host input passed as the `owner` query parameter, falling back to `default` | `TerminalController.ownerOf` accepts the query fallback; the frontend does not send identity headers today. | n |
| Output transport | Reconnect snapshot polling at 700 ms with `reset` on change | Existing `/terminal/pty/sessions/:id` route; the packaged runtime exposes snapshots and raw scrollback only. | n |
| Snapshot line endings | Normalize `lines` with `\r\n` before `reset` | `TerminalEmulatorComponent.reset` writes the screen into xterm without CR insertion. | n |
| Component location | `src/frontend/src/app/components/workspace-terminal/` (app component) | Angular spec discovery covers `src/frontend/src/app/**`; the right-panel host and registrations live in the app. | n |
| Test runner | `npm run test:frontend` with app specs under `src/frontend/src/app/components/workspace-terminal/` | `src/ui/**/*.spec.ts` is outside the current test discovery (TICKET-20-12-2026-04). | n |
| Dependency declaration | Root `package.json` gets the two xterm entries; `package-lock.json` is not regenerated because installs are forbidden | Packages are already copied into `node_modules` by the owner; declaring them records the runtime dependency. | n |
| Backend change | None; existing `TerminalController` and `TerminalPtyService` stay as they are | The routes already cover open, reconnect, input, resize and close. | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - no capture binds; the dsh reference is read-only code and the product matches the
described terminal functionality with the existing harness REST surface.

## Sources

- Owner request 2026-12-21 - binding - the right panel Terminal placeholder becomes a working interactive terminal using `@decaf-ts/for-angular/terminal`'s emulator wired to `plugins/terminal`.
- Archived source ticket `TICKET-21-12-2026-04-terminal-emulator-component-based-on-dsh.md` in the for-angular repository (reference only) - names the delivered component and this harness wiring as the follow-up consumer task.
- `angular-lib/terminal/components/terminal-emulator/README.md` and `angular-lib/types/decaf-ts-for-angular-terminal.d.ts:768-903` - emulator inputs, outputs, `write`/`reset` contract and DOM hooks.
- `plugins/terminal/src/backend/http/TerminalController.ts:241-439` and `plugins/terminal/src/backend/pty/TerminalPtyService.ts:135-336` - existing PTY REST routes and frame vocabulary.
- `src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stubs.registration.ts:11-29` and `src/frontend/src/app/components/workspace-right-panel/workspace-right-panel.component.ts:111-132` - placeholder registration and host input forwarding.
- `upstream/packages/client/ui-sidebar-terminal/src/client/` (read-only reference snapshot) - terminal session status, snapshot/output and input/resize behavior.
- `workdocs/ai/specs/features/right-panel-terminal/evidence/SURVEY.md`, `evidence/PROPOSALS.md`, `evidence/BASELINE.md` - planner survey, fix proposals and baseline gates.

## Skills

| Skill | Why it applies |
| --- | --- |
| `decaf-angular-consumer` (repo `workdocs/ai/skills`) | The panel is an Angular consumer component using the library terminal emulator and right-panel host. |
| `decaf-angular-component` (repo `workdocs/ai/skills`) | New component in `src/frontend/src/app` follows `@Dynamic`, `theme.ts` class map, selector naming and theme slot rules. |
| `decaf-angular-styling` (repo `workdocs/ai/skills`) | Tailwind utilities and harness tokens, dark variants, no raw colours. |
| `decaf-angular-testing` (repo `workdocs/ai/skills`) | Angular specs beside the component and the end-of-task validation chain. |
| `harness-plugin` (repo `workdocs/ai/skills`) | The panel wires an existing plugin-capability backend (`plugins/terminal`) and its contribution boundary. |
| `angular` (global) | Standalone component, signals, OnPush, input/output event handling and destroy cleanup. |
| `frontend-design` (global) | Mandatory UI quality floor, held to the existing kit and analog. |
| `accessibility-audit` (global) | Accessible name, keyboard exit, status/alert roles and WCAG 2.2 AA. |
| `typescript` (global) | Pure state/transport helpers and typed frame contracts. |
| `security-check` (global) | Bearer token handling, owner scoping and no secret persistence. |

Not applicable: `decaf-angular-pages` (no new route or page), `decaf-angular-renderer`
(not using dynamic model rendering), `decaf-angular-route-access` (no route guard),
`decaf-angular-storybook` (no story required for this app panel), `decaf-angular-consumer-migration`
(no legacy migration).
