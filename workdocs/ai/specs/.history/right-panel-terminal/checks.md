# Right panel terminal checks

Build: npx tsc -p tsconfig.json --noEmit; cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0; npx eslint src/frontend/src/app/components/workspace-terminal/workspace-terminal.component.ts src/frontend/src/app/components/workspace-terminal/terminal-session.ts src/frontend/src/app/components/workspace-terminal/terminal-pty.client.ts src/frontend/src/app/components/workspace-terminal/workspace-terminal.registration.ts src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stubs.registration.ts src/frontend/src/app/pages/workspace/WorkspacePageModel.ts
Run fe: npm run test:frontend -- 'src/app/components/workspace-terminal/terminal-session.spec.ts' 'src/app/components/workspace-terminal/terminal-pty.client.spec.ts' 'src/app/components/workspace-terminal/workspace-terminal.component.spec.ts' 'src/app/components/workspace-terminal/workspace-terminal.registration.spec.ts' 'src/app/components/workspace-terminal/workspace-terminal.catalogs.spec.ts'
Plan: workdocs/ai/specs/features/right-panel-terminal/plan.md

18 checks in 3 slices · 1 one-way door · 0 open, of which 0 block

## Checks

### S1 - Terminal card mounts a live emulator

**C1** - Opening the Terminal card in the Workspace right panel mounts `app-workspace-terminal` with `ngx-decaf-terminal-emulator` and does not render `workspace-panel-stub` (AC 1)
Proof: run fe | ✓ C1 the terminal card mounts the terminal panel with the emulator

**C2** - The registry has exactly one terminal entry: id `terminal.panel`, label key `harness.workspace.rightPanel.terminal.label`, description key `harness.workspace.rightPanel.terminal.description`, icon `terminal-2`, order `30`, component `WorkspaceTerminalComponent`, `hostInputs` `["sessionId", "apiBaseUrl"]`; no `stub.terminal` or `terminal` stub entry remains (AC 2)
Proof: run fe | ✓ C2 registers terminal.panel and drops the stub.terminal placeholder

**C3** - The open request targets `POST {apiBaseUrl}/terminal/pty/sessions?owner=<owner>`, where owner is the trimmed `sessionId` or `default` when empty, sends `Authorization: Bearer <token>` when `HARNESS_API_TOKEN` is configured, and omits the header when absent; the body is `{}` (AC 3)
Proof: run fe | ✓ C3 opens the PTY session for the resolved owner with the bearer token

**C4** - While open is pending the panel shows `role="status"` with key `harness.workspace.rightPanel.terminal.starting`, the emulator receives `writable=false`, and the New terminal button is disabled (AC 4)
Proof: run fe | ✓ C4 shows the starting status and keeps the input read-only while opening

**C5** - A snapshot frame with lines `["prompt$", "out"]` and `writable: true` calls emulator `reset` with `{ screen: "prompt$\r\nout" }`, sets `writable` true and shows the connected status; an exited snapshot sets `writable` false (AC 5)
Proof: run fe | ✓ C5 applies the snapshot screen with CRLF lines and enables input

**C6** - Open failures answer `401`, `404`, `500` or a rejected fetch: the panel shows a `role="alert"` message naming the failure and a New terminal button, and keeps `writable` false (AC 6)
Proof: run fe | ✓ C6 open failures show an alert and a read-only terminal

### S2 - Input, resize, output refresh and lifecycle

**C7** - A `dataEvent` with `{ data: "ls\r", typed: true }` sends `POST /terminal/pty/sessions/:id/input?owner=<owner>` with `{ data: "ls\r", submit: false }` and starts one reconnect request immediately; `typed: false` sends the same data (AC 7)
Proof: run fe | ✓ C7 data events send raw input without submit and poll immediately

**C8** - A `resizeEvent` with `{ cols: 120, rows: 40 }` sends `POST /terminal/pty/sessions/:id/resize?owner=<owner>` with `{ cols: 120, rows: 40 }` while running and sends nothing when the session is exited or missing (AC 8)
Proof: run fe | ✓ C8 resize events send cols and rows while running

**C9** - The poll calls `GET /terminal/pty/sessions/:id?owner=<owner>` every 700 ms, never overlapping (a second tick during an in-flight request sends nothing), and resets the emulator and updates status/writable/exit code only when `sequence` or `info.status` changes (AC 9)
Proof: run fe | ✓ C9 polls sequentially and resets on a changed sequence or status

**C10** - A failed poll marks the terminal disconnected, stops the timer, keeps the last screen text, shows a `role="alert"` message and a Reconnect button, and sets `writable` false (AC 10)
Proof: run fe | ✓ C10 poll failures mark disconnected and stop polling

**C11** - Activating Reconnect calls `GET /terminal/pty/sessions/:id?owner=<owner>`: success applies the snapshot, shows connected and restarts polling; a rejection stays disconnected with an alert (AC 11)
Proof: run fe | ✓ C11 reconnect restores the snapshot or stays disconnected

**C12** - An exited snapshot stops polling, sets `writable` false, shows the exited status with the exit code (`0`) or a dash when null, and keeps New terminal enabled (AC 12)
Proof: run fe | ✓ C12 exited snapshots stop polling and show the exit code

**C13** - Activating New terminal closes the open session when present, resets the emulator, shows the starting status and opens a fresh session for the same owner; a close failure still opens the fresh session (AC 13)
Proof: run fe | ✓ C13 new terminal closes the current session and opens a fresh one

**C14** - Destroying the component clears the timer, ignores a late in-flight poll or open response, and sends one `POST /terminal/pty/sessions/:id/close?owner=<owner>` for the open session; a destroyed component sends no further requests (AC 14)
Proof: run fe | ✓ C14 destroy clears the timer ignores late responses and closes once

**C15** - When the emulator reports xterm unavailable, the panel shell and status chrome stay rendered, the emulator shows its `[data-terminal-emulator-unavailable][role="status"]` message, and input is not sent (AC 15)
Proof: run fe | ✓ C15 unavailable xterm keeps the shell chrome and shows the emulator status

**C16** - The emulator textarea keeps the accessible name `Terminal` (or the host `ariaLabel`), `Tab` and `Shift+Tab` leave the terminal, and the New terminal and Reconnect controls expose translated accessible names while the status uses `role="status"` (AC 16)
Proof: run fe | ✓ C16 the emulator and toolbar keep accessible names and keyboard exit

### S3 - Localization and dependency contract

**C17** - Every `harness.workspace.rightPanel.terminal.*` key used by the panel has a non-empty string value in both `src/frontend/src/assets/i18n/en.json` and `src/frontend/src/assets/i18n/pt.json` (AC 17)
Proof: run fe | ✓ C17 every terminal panel string is translated in en and pt

**C18** - Root `package.json` declares `@xterm/xterm` `^6.0.0` and `@xterm/addon-fit` `^0.11.0`; `@decaf-ts/for-angular/terminal` resolves through `node_modules/@decaf-ts/for-angular` to the linked build whose declarations export `TerminalEmulatorComponent` (AC 18)
Proof: run fe | ✓ C18 declares xterm dependencies and resolves the terminal emulator

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| right-panel entry fields (6) | id C2 · labelKey C2 · descriptionKey C2 · icon C2 · order C2 · hostInputs C2 | - |
| terminal panel statuses (5) | starting C4 · connected C5 C11 · disconnected C10 C11 · exited C12 · failed C6 | - |
| PTY operations used (5) | open C3 C13 · reconnect C9 C11 · input C7 · resize C8 · close C13 C14 | - |
| panel controls (2) | New terminal C6 C12 C13 · Reconnect C10 C11 | - |
| open failure responses (4) | 401 C6 · 404 C6 · 500 C6 · network rejection C6 | - |
| emulator events (2) | dataEvent C7 · resizeEvent C8 | - |
| catalogue keys (10) | table-driven in C17 over all 10 keys in en and pt | - |
| Landing doors (1) | door 1 C18 | - |

## Swept

- validation: C6, C7, C8, C9, C14
- failure modes: C6, C10, C11, C14, C15
- idempotency: C11 (reconnect can repeat), C14 (close sent at most once)
- authorization: C3 (owner scoping and bearer token); C6 (401 surfaces as an error)
- concurrency: C9 (single in-flight poll), C14 (late responses ignored after destroy)
- data lifecycle: C13, C14 (one PTY session opened and closed by the panel tab; no stored data)
- dependency failure: C6, C10, C11, C15 (backend failure, network failure, unavailable xterm)
- state transitions: C4, C5, C10, C11, C12, C13
- observability: C4, C10, C12 (role="status" states and role="alert" errors)

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none - implementer run; reviewer not dispatched in this run
- **Boundary:** none - app-local frontend wiring only; no backend, plugin source, right-panel host or registration change
- **Abandoned:** none
- **Walked:** Workspace page -> right panel launcher -> Terminal card -> live emulator (prompt, echo, panel resize, New terminal, close tab); keyboard walk and live scenario evidence in `evidence/after-keyboard-walk.txt` and `evidence/after-live-scenario.txt`; checks C1-C18 closed with proofs green at `8e995e3`
