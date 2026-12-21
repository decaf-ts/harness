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
