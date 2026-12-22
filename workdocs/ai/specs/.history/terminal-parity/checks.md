# Terminal parity checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p plugins/terminal/tsconfig.json --noEmit; npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .; npx eslint plugins/terminal/src src/ui/harness/right-panel src/ui/harness/theme src/shared/settings src/frontend/src/app/plugins src/frontend/src/app/models
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/terminal tests/unit/structure/terminal-plugin-structure.test.ts tests/unit/shared/settings/workspace-preferences.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/terminal/terminal-live.test.ts tests/integration/terminal/terminal-pty-contract.test.ts --runInBand --verbose
Run fe: NO_COLOR=1 npm run test:frontend -- '../../../plugins/terminal/src/ui/**/*.spec.ts' '../ui/harness/right-panel/**/*.spec.ts' '../ui/harness/theme/**/*.spec.ts' 'src/app/plugins/terminal-panel*.spec.ts'
Plan: workdocs/ai/specs/features/terminal-parity/plan.md

Before `Run integration`: `npm --prefix plugins/terminal run build`. Test titles start with the check id. The live tests start real shells in temporary folders.

17 checks in 5 slices · 6 one-way doors · 1 open, of which 1 blocks (the install of `node-pty`)

## Checks

### S1 - A real terminal, live

**C1** - Through the routes: attach starts a program that sees a terminal (`test -t 0`), `TERM=xterm-256color`, `COLORTERM=truecolor`, the folder of the workspace and the size sent; `stty size` follows a resize and 5000 becomes 1024; a variable `HARNESS__X__Y` and `ENCRYPTION_KEY` of the server are absent; a `cwd` in the body changes nothing; an unknown workspace gets `404`, a missing terminal id `400`, no `workspaceId` uses the configured root, a shell that does not exist `422` with its name (AC 1, AC 2, AC 3, AC 6)
Proof: run integration | ✓ C1 a program sees a real terminal of the workspace

**C2** - Shell choice and arguments, table-driven: settings, `$SHELL`, login shell, `/bin/bash`, PowerShell 7 and 5.1, quoted path, missing name, quoted arguments, login flag replaced (AC 2)
Proof: run unit | ✓ C2 the shell and its arguments are resolved
Proof: run unit | ✓ C2 the user's shell keeps the user's tokens; the agent's does not

**C3** - A program that writes 20 MB to a reader that stops reading and goes on: every byte arrives, in order, the memory waiting for the reader stays bounded, and the program goes on when that reader parks or goes away. A stalled page does not stop the program while another reads, is dropped past the bound and gets the replay back (AC 4, AC 5)
Proof: run integration | ✓ C3 a slow page loses no output
Proof: run unit | ✓ C3 one stalled page does not stop the program or the others, and is dropped

**C4** - Keys typed while a command is in flight leave as one command, in order, and a failed one is reported (AC 4)
Proof: run fe | ✓ C4 input keeps its order

**C5** - With `node-pty` failing to load, the plugin registers, `status` gives cause and the command that fits it, attach gets `503`, and the old routes still answer as today; the present contract test of those routes stays green (AC 7)
Proof: run unit | ✓ C5 a missing native module degrades the terminal only
Proof: run unit | ✓ C5 the repair command installs a missing package and rebuilds a broken one

### S2 - Life of a terminal

**C6** - With short times: parked outlives the grace; a lost stream closes after it and not before; attach within it finds the same process; close kills at once; archive and stop close; attach after exit gives a new process; attach with a session id gives it to a terminal that had none and never changes another; a draft's parked terminal ends after its page is gone; the late end of an old page's stream neither closes nor detaches what a new page holds, and a park from one page leaves the other attached (AC 8, AC 9, AC 11, AC 12, AC 13)
Proof: run integration | ✓ C6 a terminal lives and dies by its rules

**C7** - The replay comes before live output with no gap or repeat while the program is writing, and holds at most 1 MiB (AC 10)
Proof: run integration | ✓ C7 a replay joins the live output

**C8** - The component: hidden session and destroy send park, a closed tab sends close, a return attaches and clears the screen first; a tab not in front attaches without a size and sends it when shown; answers of the emulator during a replay are not sent (AC 8, AC 10, AC 11)
Proof: run fe | ✓ C8 the tab decides attach park and close

### S3 - Tabs, keys and links

**C9** - The panel: the card opens one tab per press; at the limit it is off and says why; `closed` runs when a tab is closed and not when the workspace is left; guest tabs come and go with the list, are not saved, and never call `closed` when the list drops them; the present panel specs stay green (AC 11, AC 14, AC 24)
Proof: run fe | ✓ C9 the panel opens several terminals

**C10** - The fourth terminal of a session gets `409`; an ended one and one of the agent do not count (AC 14)
Proof: run integration | ✓ C10 three terminals per session

**C11** - Key and link rules, table-driven: Tab, copy, paste, interrupt, zoom; the address examples, a `file:` address and a click without Ctrl (AC 15, AC 16, AC 21)
Proof: run fe | ✓ C11 keys and links follow their rules

**C12** - A lost stream connects again each 2 s and stops after three failures with Retry (AC 17)
Proof: run fe | ✓ C12 the stream comes back

### S4 - Theme and settings

**C13** - `terminalTheme` accepts `app` and the 20 ids, reads as `app` when absent, refuses another with `400`, and `saveWorkspace` carries it; the 16 colours of one palette in both modes and those of the default tokens are concrete hex values, selection included (AC 18, AC 19)
Proof: run unit | ✓ C13 the terminal theme is one of the palettes
Proof: run fe | ✓ C13 a palette gives the terminal colours

**C14** - Settings: save and read back each field, refuse size 9 and 21 with `400`, tell the open pages, and apply the question and approval fields, with their present unit tests green; font list with icon fonts ends monospaced (AC 20, AC 21)
Proof: run unit | ✓ C14 terminal settings are kept and applied
Proof: run fe | ✓ C14 the font list always works

### S5 - Agent and pinned terminals

**C15** - The eight tools: absent while off and their terminals closed when turned off; create, send, read, list, resize, signal, close; the four answers of the wait, skip included; an id of another session is unknown; create and send need approval; a sandbox that cannot confine refuses (AC 22, AC 23, AC 25)
Proof: run unit | ✓ C15 the agent drives its own terminals
Proof: run unit | ✓ C15 a terminal the user closed says so to the agent

**C16** - A pinned terminal is listed for the other sessions of its scope and not for the rest, on the same process, and unpin takes it away (AC 26)
Proof: run integration | ✓ C16 a pinned terminal is shared

### Whole

**C17** - The one walk, by the screen implementer at the end, in the running application: a coloured `ls`, Tab completion, `vim` opened and left after a resize, a second tab, copy and paste, reload and session change with a command running, theme changed with the terminal open, an agent terminal with its wait line, light and dark at 320 px and 640 px of panel (AC 1, AC 6, AC 8, AC 9, AC 14, AC 15, AC 18, AC 24, AC 25)
Proof: walk - do the list above once in one sitting; nobody repeats it

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /terminal/live/:client` statuses (3) | 200 C1 · 401 C1 · 404 C5 | - |
| `POST /terminal/live/:client/attach` statuses (7) | 200 C1 · 400 C1 · 401 C1 · 404 C1 · 409 C10 · 422 C1 · 503 C5 | - |
| `POST /terminal/live/:client/input` statuses (5) | 200 C3 · 400 C1 · 401 C1 · 404 C6 · 409 C6 | - |
| `POST /terminal/live/:client/resize` statuses (4) | 200 C1 · 400 C1 · 401 C1 · 404 C6 | - |
| `POST /terminal/live/:client/park` statuses (3) | 200 C6 · 401 C1 · 404 C6 | - |
| `POST /terminal/live/:client/close` statuses (2) | 200 C6 · 401 C1 | - |
| `POST /terminal/live/:client/watch` statuses (3) | 200 C16 · 400 C16 · 401 C1 | - |
| `POST /terminal/live/:client/skip-wait` statuses (3) | 200 C15 · 401 C1 · 404 C15 | - |
| `POST /terminal/live/:client/pin` statuses (4) | 200 C16 · 400 C16 · 401 C1 · 404 C16 | - |
| `GET /terminal/status` statuses (2) | 200 C5 · 401 C1 | - |
| `GET /terminal/settings` statuses (2) | 200 C14 · 401 C1 | - |
| `PUT /terminal/settings` statuses (3) | 200 C14 · 400 C14 · 401 C1 | - |
| one-way doors (6) | native dependency C5 · transport C3 · settings row C14 · agent tools C15 · right panel C9 · theme field C13 | - |
| states of a terminal (5) | attached C6 · parked C6 · grace C6 · exited C6 · closed C6 | - |
| answers of the wait (4) | found C15 · timeout C15 · exited C15 · skipped C15 | - |
| agent tools (8) | create C15 · list C15 · send C15 · read C15 · wait_for C15 · resize C15 · signal C15 · close C15 | - |
| palettes (20) | C13, table-driven over all 20 ids | - |
| existing behaviour touched (3) | old routes C5 · panel tabs C9 · questions and approvals C14 | - |

`401` is one table-driven test over every route, inside C1, against a server with a token.

## Swept

- validation: C1, C2, C13, C14
- failure modes: C5, C12
- idempotency: C6
- authorization: C1, C15
- concurrency: C3, C4, C7
- data lifecycle: C6, C14
- dependency failure: C5
- state transitions: C6, C8
- observability: existing - each service method logs through `logCtx`; what the user types and what programs write is never logged

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none
