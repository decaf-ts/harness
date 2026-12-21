# right-panel-terminal — report

**Base commit:** 4424bf02612c84154fd022a22b5d0fcd1c76a708

## Playbook

`feature` (spec route, `spec-fast`). Route: new behaviour (the Workspace right-panel Terminal
entry becomes a live interactive terminal), no existing spec, no data migration or breaking
public contract; it touches 12 non-test, non-documentation files (new app component
ts/html/theme, `terminal-session.ts`, `terminal-pty.client.ts`, registration module; edits to
the stub registration and stub doc comment, `WorkspacePageModel.ts`, `en.json`, `pt.json`,
root `package.json`), so the mechanical rule sends it to spec. The archived source ticket
lives in the for-angular repository as reference only; there is no open harness artifact to
reuse or duplicate.

## Planner steps

### Trace

- Right-panel entry: `workspace-panel-stubs.registration.ts:11-29` registers
  `stub.terminal` -> `WorkspacePanelStubComponent` ("Not available yet.").
- Host: `workspace-right-panel.component.ts:111-132` forwards `entry.data` plus `hostInputs`
  (`sessionId`, `apiBaseUrl`); tabs stay mounted while hidden and destroy on close
  (`:175-217`).
- Backend: `plugins/terminal/src/backend/http/TerminalController.ts:241-439` exposes the
  owner-scoped PTY REST surface; `TerminalPtyService` (`plugins/terminal/src/backend/pty/TerminalPtyService.ts:135-336`)
  projects open/reconnect snapshots (`type`, `sequence`, `screen`, `lines`, `totalLines`,
  `info`, `writable`), raw `read`, `write` (`{ data, submit? }`), `resize` (`{ cols, rows }`),
  `signal`, `close`. `ownerOf` accepts `x-harness-owner`, `x-harness-session-id` or the
  `owner` query fallback (default `default`).
- Emulator: `angular-lib/types/decaf-ts-for-angular-terminal.d.ts:768-903` /
  `angular-lib/terminal/components/terminal-emulator/README.md` define
  `TerminalEmulatorComponent` (`ngx-decaf-terminal-emulator`): inputs `writable`, `scrollback`,
  `maxCols`, `maxRows`, `ariaLabel`, `fontFamily`, `fontSize`; outputs `dataEvent`
  (`{ data, typed }`) and `resizeEvent` (`{ cols, rows }`); methods `write(data)` and
  `reset(snapshot?)`; lazy dynamic import of `@xterm/xterm` and `@xterm/addon-fit`; Tab /
  Shift+Tab exit; translated accessible name fallback.
- Blocker check: the `node_modules/@decaf-ts/for-angular` symlink points to `../../angular-lib`,
  which now carries the emulator build; `@xterm/xterm` 6.0.0 and `@xterm/addon-fit` 0.11.0 are
  present in `node_modules` and undeclared in root `package.json`. No other repository needs
  changing and no install is needed (`evidence/BASELINE.md`).
- Reference: `upstream/packages/client/ui-sidebar-terminal/src/client/terminal.tsx` and
  `model.ts` show snapshot + output, input/resize commands and status phases.

### Data shape

The panel state is `TerminalSessionState` in `terminal-session.ts`:
`{ status: "loading" | "connected" | "disconnected" | "exited" | "failed"; sessionId: string | null;
sequence: number; writable: boolean; exitCode: number | null; error: string | null }`.
The transport seam `TerminalPtyTransport` has
`open(owner, request?)`, `reconnect(owner, id)`, `input(owner, id, data, submit?)`,
`resize(owner, id, cols, rows)`, `close(owner, id)`; `TerminalPtyClient` is the fetch
implementation and the component accepts an optional `transport` input for specs (mirrors
the browser panel `feed` seam). Pure reducers (`resolveOwner`, `snapshotScreen`,
`applySnapshot`, `applyState`, `markDisconnected`, `shouldResetEmulator`) live in
`terminal-session.ts` and are covered by `terminal-session.spec.ts`.

### Throughput

- Blocking first steps: `terminal-session.ts` and `terminal-pty.client.ts` define the state and
  transport contracts the component consumes; `workspace-terminal.registration.ts` must land
  with the removal of `stub.terminal` before the right-panel card test can pass.
- Independent workstreams: pure helpers/client specs are disjoint from the component/template
  and registration, but all live under `src/frontend/src/app/components/workspace-terminal/`
  and share the same component contract; run them in sequence on one implementer.
- Shared mutable state: `workspace-panel-stubs.registration.ts`, `WorkspacePageModel.ts`,
  `en.json`, `pt.json` and `package.json` are shared with other deliveries in flight; one
  implementer owns every edit and commits only this task's paths.
- Smallest safe decomposition: one implementer is enough; the change is an isolated frontend
  panel with one dependency declaration and no backend or plugin source edits.

### Live scenario

Pass predicate: on the running app, open the Workspace page and open the Terminal card in the
right panel. The tab shows `ngx-decaf-terminal-emulator` with a shell prompt (for example
`bash-5.2$`), not the "Not available yet." stub. Type `echo right-panel-ok` and press Enter:
the command is accepted by the PTY session and the screen shows `right-panel-ok` followed by
a new prompt. Resize the right panel and observe a `POST /terminal/pty/sessions/:id/resize`
request with the new integer `cols`/`rows` and a reflowed grid. Close the Terminal tab and
observe one `POST /terminal/pty/sessions/:id/close` and no further reconnect polls.

### Already there

The emulator component and the PTY backend exist, but the right-panel Terminal entry still
opens `stub.terminal` / `WorkspacePanelStubComponent`; no frontend code calls
`/terminal/pty/*`. This is a new consumer wiring, not a resolved feature.

### Decision

P1 minimal and local, judged against `evidence/PROPOSALS.md` (written by the planner's one
subagent and judged by the planner): add `WorkspaceTerminalComponent` as an app component
under `src/frontend/src/app/components/workspace-terminal/`, with pure
`terminal-session.ts` helpers and a fetch-based `TerminalPtyClient`; register it as
`terminal.panel` and remove the `terminal` stub; wire it to the existing `/terminal/pty/*`
REST routes with owner = `sessionId` or `default`, reconnect-snapshot polling every 700 ms,
`reset` with `\r\n`-normalized snapshot lines, raw input with `submit: false`, resize
forwarding and close on destroy. Declare `@xterm/xterm` and `@xterm/addon-fit` in root
`package.json` without running an install. No backend, plugin source, loader or right-panel
host change.

- Rejected P2 (new backend SSE stream + service state under `plugins/terminal`): adds a new
  plugin HTTP/SSE contract, requires plugin rebuild and loader tests, and contradicts the
  archived ticket and owner request to wire the existing PTY routes. The packaged runtime has
  no subscription seam, so an SSE endpoint would still poll underneath.
- Rejected P3 (plugin UI ownership and multi-session contribution plane): touches plugin
  manifests, `src/ui` ownership, the contribution catalog and discovery gap for a single panel
  need; high ripple risk and over-scoped.
- The pure helpers and optional `transport` seam keep the component testable without network
  or xterm rendering; `TerminalEmulatorComponent` is imported from the linked
  `@decaf-ts/for-angular/terminal` entry and its existing contract is reused.

DECISION FLAGGED FOR REVIEW: P1 app-local component under `src/frontend/src/app/components/workspace-terminal/` using existing PTY REST routes vs P2 backend SSE endpoint + plugin-owned service (or P3 plugin UI ownership) — P1 is the smallest diff, uses the existing routes the archived ticket names, keeps backend/plugin untouched, and places specs where the Angular runner discovers them; P2 adds a new SSE contract and plugin rebuild, P3 touches the contribution plane and loader.

DECISION FLAGGED FOR REVIEW: one auto-opened PTY session per panel tab, closed on component destroy vs listing/reattaching existing owner sessions or multiple terminal tabs — the panel tab already is the terminal tab in the right panel; opening on mount and closing on tab close avoids orphaned PTY processes and cross-session attach ambiguity; session-list restore is listed out of scope.

DECISION FLAGGED FOR REVIEW: reconnect-snapshot polling at 700 ms with `reset` on sequence/status change vs raw scrollback `read` append or a new SSE output stream — the existing `/terminal/pty/sessions/:id` snapshot is the canonical rendered screen and avoids ANSI cursor drift and partial-line bookkeeping; the trade-off is plain rendered screen text (no raw ANSI color/scrollback fidelity) and per-tab polling while hidden.

DECISION FLAGGED FOR REVIEW: declare `@xterm/xterm` `^6.0.0` and `@xterm/addon-fit` `^0.11.0` in root `package.json` without regenerating `package-lock.json` vs leaving them undeclared or editing the lockfile by hand — the owner authorized declaring the dependencies without running `npm install`; the lockfile does not list xterm and must be regenerated when an install is later allowed (flagged in the implementer report).

### Complexity

- Score: 5
- Justification: 12 non-test/non-doc files (new component ts/html/theme, state helpers,
  fetch client, registration, stub-registration/stub-doc edits, page-model import, two i18n
  catalogues, root package.json), 18 checks in 3 slices, 1 one-way door (xterm dependency
  declaration), no backend contract change and an isolated frontend surface; one builder fits
  comfortably.

### Regression test

required: the Angular app specs beside the new component under
`src/frontend/src/app/components/workspace-terminal/` (`workspace-terminal.component.spec.ts`,
`terminal-session.spec.ts`, `terminal-pty.client.spec.ts`,
`workspace-terminal.registration.spec.ts`, `workspace-terminal.catalogs.spec.ts`) guard the
replaced placeholder and the terminal panel behaviour (registration entry replaces
`stub.terminal`, card mounts the emulator, open/reconnect/input/resize/close contracts, owner
and bearer handling, state transitions for loading/connected/disconnected/exited/failed,
destroy cleanup, i18n keys and xterm declaration). They fail before the implementation (the
component, registration and files do not exist) and pass at the head. Keep the existing
`tests/integration/terminal/terminal-pty-contract.test.ts` green as the backend route guard.

## Baseline gates at base `4424bf0`

Recorded by the planner in `evidence/BASELINE.md`:

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 (3.1 s) |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | raw exit 2, 348 `TS6059` only; non-`TS6059` count 0 (3.0 s) |
| `npx eslint` on the touched area files | exit 0, no issues (0.45 s) |
| `npx jest tests/integration/terminal/terminal-pty-contract.test.ts --runInBand --verbose` | 2 passed (1.5 s) |
| `npm run test:frontend -- 'src/app/plugins/open-with.registration.spec.ts'` | 1 file, 5 tests passed (13.9 s) |
| `npm run test:frontend -- 'src/ui/harness/workspaces/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts'` | exit 1, no tests found (`src/ui` specs outside Angular test discovery, TICKET-20-12-2026-04) |

## Tokens

- planner: not available
- planner (fix-proposals subagent): not available
- implementer: not available

## Implementation report

### What was built and why

- `src/frontend/src/app/components/workspace-terminal/terminal-session.ts`: pure PTY session helpers and frame/state/transport contracts (`resolveOwner`, `snapshotScreen`, `createTerminalSessionState`, `sessionStatusOf`, `exitCodeOf`, `applySnapshot`, `applyState`, `markDisconnected`, `shouldResetEmulator`, `DEFAULT_PTY_OWNER`, `TERMINAL_POLL_INTERVAL_MS`).
- `terminal-pty.client.ts`: `TerminalPtyClient` fetch implementation of the existing `/terminal/pty/*` routes with owner query, `Authorization: Bearer` when `resolveHarnessApiToken()` yields a token, `{ data, submit: false }` input, `{ cols, rows }` resize, close, and `HarnessTerminalHttpError` / `HarnessTerminalClientError` (`HarnessError` subclasses, HTTP status as code).
- `workspace-terminal.component.{ts,html}` + `theme.ts`: `WorkspaceTerminalComponent` (`app-workspace-terminal`, `@Dynamic`, OnPush, signals) mounting `TerminalEmulatorComponent`; auto-opens one PTY session for `resolveOwner(sessionId)`, shows starting/connected/disconnected/exited/failed status (`role="status"`), resets the emulator with `{ screen: lines.join("\r\n") }`, forwards raw input and resize, polls reconnect snapshots every 700 ms sequentially, resets only on sequence/status/exit-code change, offers Reconnect on disconnect, closes/opens on New terminal (best effort close), closes once on destroy and ignores late responses, surfaces failures in `role="alert"`, keeps chrome and read-only input when xterm is unavailable.
- `workspace-terminal.registration.ts`: registers `terminal.panel` (`harness.workspace.rightPanel.terminal.label` / `.description`, icon `terminal-2`, order `30`, `hostInputs: ["sessionId", "apiBaseUrl"]`).
- Wiring/docs: removed the `terminal` row from `workspace-panel-stubs.registration.ts`, updated the stub JSDoc, imported the registration from `WorkspacePageModel.ts`, added 8 new `harness.workspace.rightPanel.terminal.*` keys in both `en.json` and `pt.json` (10 keys total with the existing `label`/`description`), added `@xterm/xterm: ^6.0.0` and `@xterm/addon-fit: ^0.11.0` to root `package.json` without running an install, and updated `PARITY.md` §4.1 terminal section and §4.3.1 Panels row.
- Tests: `terminal-session.spec.ts`, `terminal-pty.client.spec.ts`, `workspace-terminal.registration.spec.ts`, `workspace-terminal.catalogs.spec.ts`, `workspace-terminal.component.spec.ts` (C1-C18 with exact prefixes).

### Data shape

- Panel state `TerminalSessionState` = `{ status: "loading" | "connected" | "disconnected" | "exited" | "failed"; sessionId: string | null; sequence: number; writable: boolean; exitCode: number | null; error: string | null }` (initial sequence `-1`).
- Transport seam `TerminalPtyTransport`: `open(owner, request?)`, `reconnect(owner, id)`, `input(owner, id, data, submit?)`, `resize(owner, id, cols, rows)`, `close(owner, id)`. Component accepts optional `transport` input for specs; production creates `TerminalPtyClient` from `apiBaseUrl()` or `resolveHarnessApiBase()`.
- Backend frames consumed unchanged: `snapshot { type, sequence, screen, lines, totalLines, info, writable, motd? }`, `state { type, info, writable }`, `ack { type, sessionId, accepted, ... }`; `info.status` running -> connected, exited state `exited` -> exited, exited state `failed` -> failed; exited always read-only and exit code shown as `0` or `-`.

### Reference Map (frontend)

- Target: `src/frontend/src/app/components/workspace-terminal/workspace-terminal.component.ts:70-343`, `workspace-terminal.component.html:1-54`, `theme.ts:21-35`, `terminal-session.ts:1-320`, `terminal-pty.client.ts:1-261`, `workspace-terminal.registration.ts:1-32`.
- Analog: `src/frontend/src/app/components/workspace-right-panel/workspace-right-panel.component.ts:111-132,175-217` (host inputs/tab destroy), `workspace-right-panel.component.html:95-110` (`ngComponentOutlet`), `workspace-right-panel/theme.ts:21-70` (utility class map + harness tokens), `src/frontend/src/app/components/workspace-inspector/workspace-inspector.registration.ts:1-25` (registration shape), `src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stubs.registration.ts:11-29` (stub list), `src/frontend/src/app/plugins/right-panel.registration.ts:12-60` (entry fields/registry), `src/ui/harness/workspaces/harness-workspace-inspector/harness-workspace-inspector.component.ts:41-58` and `theme.ts:20-33` (panel content/classes), `plugins/open-with/src/ui/theme.ts:1-40` and `open-with-button.component.html:1-90` (`ngx-decaf-button` unstyled + `ariaLabel` pattern), `src/frontend/src/app/components/workspace-topbar-host/workspace-topbar-host.component.spec.ts:1-120` and `src/frontend/src/app/plugins/open-with.registration.spec.ts:1-120` (TestBed/translate/fetch-mock setup), `angular-lib/types/decaf-ts-for-angular-terminal.d.ts:792-903` and `angular-lib/terminal/components/terminal-emulator/README.md:28-113` (emulator contract).
- Kit primitives used: `ngx-decaf-terminal-emulator`, `ngx-decaf-button` (`unstyled`, `ariaLabel`, `disabled`, `clickEvent`), `ngx-decaf-icon` (`plus`, `refresh`, `aria-hidden`); `@Dynamic()`; `TranslatePipe`.
- Styles/tokens inherited: `--dcf-harness-bg`, `--dcf-harness-fg`, `--dcf-harness-fg-muted`, `--dcf-harness-color-border`, `--dcf-harness-interactive-hover`, `--dcf-harness-alias-border-focus`, `--dcf-harness-color-text-danger`; emulator's own `TerminalEmulatorComponent` surface/palette; utility classes in `theme.ts`; no raw hex/rgb and no BEM hooks.
- Repository rules applied: `decaf-angular-consumer`, `decaf-angular-component` (`theme.ts`, `@Dynamic`, external template), `decaf-angular-styling` (utility-first tokens + dark pairs via emulator/palette), `decaf-angular-testing` (render for real via TestBed, `vi.waitFor`, no framework mocks), `harness-plugin` (contribution boundary), `angular`, `typescript`, `frontend-design`, `accessibility-audit`, `security-check`.
- Gaps: `TerminalEmulatorSnapshot` in the linked `angular-lib` d.ts requires `cols`/`rows` while the implementation and README treat them as optional; the planner-selected `reset({ screen })` path uses a documented type cast (flagged below). The 390 px shell collapses the right panel by default, so narrow AFTER shots open it with the header `Inspector` toggle.

### Deviations from the analog and flagged decisions

- DECISION FLAGGED FOR REVIEW: cast `{ screen }` to `TerminalEmulatorSnapshot` on `reset` vs passing `cols: 0, rows: 0` or the live frame dimensions — the plan requires `reset` with `{ screen: lines.join("\r\n") }`; the linked d.ts declares `cols`/`rows` required but `applyReset` checks `cols > 0 && rows > 0`, so the cast keeps the runtime payload exact and avoids resizing the fitted grid on every poll.
- DECISION FLAGGED FOR REVIEW: exited process state `failed` maps to panel status `failed` (exit code kept; no alert unless the panel also has a transport error) vs collapsing every exited process into `exited` — the plan lists both exited and failed statuses and this keeps process failure distinct from normal exit while sharing the `failed` status copy.
- DECISION FLAGGED FOR REVIEW: exit code rendered as `Exited (0)` / `Exited (-)` from the status key plus a template suffix vs interpolating `{code}` inside one catalogue string — keeps all 10 catalogue keys as plain strings (no custom parser needed in the Angular specs) while preserving the translated status and dash fallback.
- DECISION FLAGGED FOR REVIEW: live scenario ran against an isolated API on `127.0.0.1:3599` (temp `HARNESS__HOME`/`PERSISTENCE__ROOT` under the ignored `.playwright-cli` folder so plugin snapshot ESM resolution reaches the repo `node_modules`) while reusing the existing Angular dev server `127.0.0.1:4211` with `HARNESS_API_BASE_URL` injected; the pre-existing checkout API on `3480` answered `POST /terminal/pty/sessions` with `500 [TerminalPtyUnavailableError] failed to load the packaged PTY registry from @decaf-ts/integrations: Cannot find package '@decaf-ts/integrations' imported from ~/.decaf-harness/plugins/module-cache/...` (pre-existing plugin loader snapshot path; no backend/source edit per scope). Pre-existing dev server and its data were left untouched; the isolated API PID was stopped after capture.
- DECISION FLAGGED FOR REVIEW: BEFORE narrow 390 px screenshots show the default collapsed right panel (same as base) vs AFTER narrow screenshots opened via the header `Inspector` toggle so the live terminal is visible — the 390 px shell hides the right panel by default, a pre-existing layout behavior outside this task.
- No files outside `## Files to change` were changed.

### Live scenario (delegate verifies)

- Ran against isolated API `127.0.0.1:3599` (`PLUGINS__ENABLED__0=@decaf-ts/harness-terminal`, temp data/home) with the existing dev frontend `127.0.0.1:4211` and `HARNESS_API_BASE_URL` pointing at the isolated API; stopped only that API PID (`3796346`) and the two Playwright CLI sessions.
- Workspace page -> right panel -> Terminal card mounted `app-workspace-terminal` with `ngx-decaf-terminal-emulator`; status `role="status"` showed `Connected`; shell prompt `bash-5.2$` rendered instead of the stub.
- Typed `echo right-panel-ok` + Enter (90 ms/char); screen showed the command and `right-panel-ok` followed by a fresh `bash-5.2$` prompt.
- Dragged the right panel separator (x 1125 -> 1000); observed `POST /terminal/pty/sessions/:id/resize?owner=default` with integer bodies (`{"cols":36,"rows":47}` ... `{"cols":49,"rows":47}`) and a reflowed grid.
- New terminal reset the emulator, showed starting then Connected, and opened a fresh session.
- Closed the Terminal tab; observed exactly one `POST /terminal/pty/sessions/:id/close?owner=default` (`201 Created`) and no further reconnect polls over the next 2 s (request count stayed 442).
- Details saved in `evidence/after-live-scenario.txt` and `evidence/after-keyboard-walk.txt`.

### Before / after screenshots (`evidence/`)

- Pairs (wide 1440x900 and narrow 390x844, light and dark):
  - `before-wide-light-workspace-terminal.png` / `after-wide-light-workspace-terminal.png`
  - `before-wide-dark-workspace-terminal.png` / `after-wide-dark-workspace-terminal.png`
  - `before-narrow390-light-workspace-terminal.png` / `after-narrow390-light-workspace-terminal.png`
  - `before-narrow390-dark-workspace-terminal.png` / `after-narrow390-dark-workspace-terminal.png`
- BEFORE shots were captured from the live base UI ("Not available yet." placeholder) before the first edit; narrow BEFORE shows the collapsed 390 px shell. AFTER shots show the live terminal (wide light with the command output and resized panel; wide dark dark palette confirmed; narrow light/dark with the right panel opened through the header `Inspector` toggle).

### Quality checklist

- Decoration: `verified` — no new decorative cards, eyebrows, gradients or ornamental treatments; only the toolbar, status line and emulator surface using harness tokens.
- States and feedback: `verified` — starting (`role="status"` + read-only input + disabled New terminal), connected, disconnected (alert + Reconnect + read-only), exited (exit code or dash, polling stopped), failed (alert + New terminal); transport errors show `role="alert"` with failure detail; New terminal/Reconnect act without blocking on close failure.
- Accessibility: `verified` — emulator textarea accessible name `Terminal` (host `ariaLabel` translation), New terminal/Reconnect translated `ariaLabel`, status `role="status"`, alert `role="alert"`, Tab/Shift+Tab exit proven in specs and keyboard walk (`evidence/after-keyboard-walk.txt`), buttons use native `<button>` via `ngx-decaf-button`, focus-visible outline tokens, pointer/not-allowed cursor classes, labels `whitespace-nowrap`.
- Responsive / no wrap: `verified` — toolbar wraps by flex-wrap at narrow width; toolbar labels do not wrap; terminal fills available panel height; narrow 390 shots opened with Inspector toggle as noted.
- Dark mode: `verified` — all colours use harness tokens / emulator palette; dark screenshots confirm `.dcf-palette-dark` applied and dark rendering.
- Localization: `verified` — all 10 `harness.workspace.rightPanel.terminal.*` keys present and non-empty in `en.json` and `pt.json` (C17).
- Reduced motion: `not checked` — no new animations/transitions added; the emulator/global reduced-motion behavior is unchanged.
- Visual verification: `verified` with the screenshots and live scenario listed above; no `not visually verified` items remain.

### Validators / proofs

- Build line (root `npx tsc -p tsconfig.json --noEmit`: exit 0, 2.85 s; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`: exit 0, 3.03 s; `npx eslint ...`: exit 0, 0.48 s).
- Run fe (15.91 s): 5 files, 30 tests passed (verbatim output lines):
```
 ✓ harness-client  src/app/components/workspace-terminal/terminal-session.spec.ts > terminal-session helpers > resolves the trimmed session id or the default owner 8ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-session.spec.ts > terminal-session helpers > normalizes snapshot lines with CRLF 1ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-session.spec.ts > terminal-session helpers > starts in the loading state with no session and read-only input 1ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-session.spec.ts > terminal-session helpers > derives running, exited and failed statuses and exit codes 0ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-session.spec.ts > terminal-session helpers > applies running and exited snapshots 1ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-session.spec.ts > terminal-session helpers > applies state frames and keeps the last sequence 0ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-session.spec.ts > terminal-session helpers > marks disconnected while keeping the last sequence and session 0ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-session.spec.ts > terminal-session helpers > resets only when sequence, status or exit code changes 0ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-pty.client.spec.ts > TerminalPtyClient > targets the owner-scoped PTY routes and attaches the bearer token 9ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-pty.client.spec.ts > TerminalPtyClient > omits the Authorization header without a configured token and encodes the owner 1ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-pty.client.spec.ts > TerminalPtyClient > maps HTTP failures to HarnessTerminalHttpError with the status code 1ms
 ✓ harness-client  src/app/components/workspace-terminal/terminal-pty.client.spec.ts > TerminalPtyClient > maps network rejections and invalid responses to HarnessTerminalClientError 7ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.catalogs.spec.ts > workspace terminal catalogues and dependency contract > C17 every terminal panel string is translated in en and pt 9ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.catalogs.spec.ts > workspace terminal catalogues and dependency contract > C18 declares xterm dependencies and resolves the terminal emulator 1ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.registration.spec.ts > workspace terminal registration > C2 registers terminal.panel and drops the stub.terminal placeholder 7ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C1 the terminal card mounts the terminal panel with the emulator 110ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C3 opens the PTY session for the resolved owner with the bearer token 20ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C4 shows the starting status and keeps the input read-only while opening 11ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C5 applies the snapshot screen with CRLF lines and enables input 27ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C6 open failures show an alert and a read-only terminal 263ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C7 data events send raw input without submit and poll immediately 9ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C8 resize events send cols and rows while running 20ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C9 polls sequentially and resets on a changed sequence or status 19ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C10 poll failures mark disconnected and stop polling 28ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C11 reconnect restores the snapshot or stays disconnected 40ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C12 exited snapshots stop polling and show the exit code 35ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C13 new terminal closes the current session and opens a fresh one 17ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C14 destroy clears the timer ignores late responses and closes once 22ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C15 unavailable xterm keeps the shell chrome and shows the emulator status 7ms
 ✓ harness-client  src/app/components/workspace-terminal/workspace-terminal.component.spec.ts > WorkspaceTerminalComponent > C16 the emulator and toolbar keep accessible names and keyboard exit 710ms
 Test Files  5 passed (5)
      Tests  30 passed (30)
```
- Existing non-component specs: `terminal-session.spec.ts` (8 tests), `terminal-pty.client.spec.ts` (4 tests), `workspace-terminal.catalogs.spec.ts` (C17, C18), `workspace-terminal.registration.spec.ts` (C2) passed in the same run.
- Proof commands were run one at a time in the foreground; no `test:all`, `build:prod`, Storybook or library build was run; no `npm install`/`npm ci` was run.

### Changed files

- `package.json` (two xterm dependency declarations)
- `PARITY.md` (§4.1 terminal row and §4.3.1 Panels row)
- `src/frontend/src/app/components/workspace-terminal/terminal-session.ts`
- `src/frontend/src/app/components/workspace-terminal/terminal-pty.client.ts`
- `src/frontend/src/app/components/workspace-terminal/workspace-terminal.component.ts`
- `src/frontend/src/app/components/workspace-terminal/workspace-terminal.component.html`
- `src/frontend/src/app/components/workspace-terminal/theme.ts`
- `src/frontend/src/app/components/workspace-terminal/workspace-terminal.registration.ts`
- `src/frontend/src/app/components/workspace-terminal/terminal-session.spec.ts`
- `src/frontend/src/app/components/workspace-terminal/terminal-pty.client.spec.ts`
- `src/frontend/src/app/components/workspace-terminal/workspace-terminal.component.spec.ts`
- `src/frontend/src/app/components/workspace-terminal/workspace-terminal.registration.spec.ts`
- `src/frontend/src/app/components/workspace-terminal/workspace-terminal.catalogs.spec.ts`
- `src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stubs.registration.ts`
- `src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stub.component.ts`
- `src/frontend/src/app/pages/workspace/WorkspacePageModel.ts`
- `src/frontend/src/assets/i18n/en.json`
- `src/frontend/src/assets/i18n/pt.json`
- `workdocs/ai/specs/features/right-panel-terminal/REPORT.md`, `checks.md`, and untracked `evidence/after-*` captures (not committed per task rule on untracked screenshots/dumps)

### Documented symbols (common rule)

- New JSDoc on `terminal-session.ts`: module, `DEFAULT_PTY_OWNER`, `TERMINAL_POLL_INTERVAL_MS`, `TerminalPtyProcessStatus`, `TerminalPtyInfo`, `TerminalPtySnapshotFrame`, `TerminalPtyStateFrame`, `TerminalPtyAckFrame`, `TerminalSessionStatus`, `TerminalSessionState`, `TerminalPtyTransport`, `resolveOwner`, `snapshotScreen`, `createTerminalSessionState`, `sessionStatusOf`, `exitCodeOf`, `applySnapshot`, `applyState`, `markDisconnected`, `shouldResetEmulator`.
- New JSDoc on `terminal-pty.client.ts`: module, `TerminalPtyClientOptions`, `HarnessTerminalHttpError`, `HarnessTerminalClientError`, `TerminalPtyClient` and its methods.
- New JSDoc on `theme.ts`: `IWorkspaceTerminalTheme`, `workspaceTerminalTheme`; `workspace-terminal.component.ts`: module, `WorkspaceTerminalComponent` and handlers; `workspace-terminal.registration.ts`: module, `TERMINAL_PANEL_ID`, `TERMINAL_PANEL_ORDER`, `TERMINAL_PANEL_ENTRY`.
- Updated existing doc comments: `workspace-panel-stubs.registration.ts` summary, `workspace-panel-stub.component.ts` summary, `WorkspacePageModel.ts` summary.

### Difficulties / kit findings

- The pre-existing checkout dev API (`3480`) cannot open PTY sessions because its terminal plugin snapshot under `~/.decaf-harness/plugins/module-cache/...` fails to resolve `@decaf-ts/integrations` for a dynamic ESM import; worked around for the live scenario with an isolated API under a repo-local temp home (no source change per scope). Worth a separate ticket for the plugin-loader snapshot ESM resolution path.
- `TerminalEmulatorSnapshot` d.ts requires `cols`/`rows` although README/implementation treat them as optional; the `{ screen }` reset path needs the documented cast above. Worth a small for-angular typing ticket.
- Vitest warns that `vi.hoisted`/`vi.mock` in the component spec appear nested to the Angular test builder; tests pass today, but the warnings should be cleaned if the builder updates.
