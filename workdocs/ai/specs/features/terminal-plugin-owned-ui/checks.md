# Terminal plugin owns its UI checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npx tsc -p plugins/terminal/tsconfig.json --noEmit`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit --rootDir ../..`; `cd src/frontend && npx tsc -p tsconfig.spec.json --noEmit --rootDir ../..`; `cd src/frontend && npx tsc -p src/app/plugins/tsconfig.browser-app.json --noEmit --rootDir ../..`; `npx eslint plugins/terminal tests/unit/structure tests/unit/plugins`
Run fe: `npm run test:frontend`
Run list: `cd src/frontend && npx ng test harness-client --watch=false --list-tests`
Run unit: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/structure tests/unit/plugins/terminal tests/unit/plugins/plugin-ui-exports.test.ts tests/unit/plugins/model-decoration-metadata.test.ts tests/unit/plugins/with-ai-dependency-edge.test.ts`
Run server: `npm --prefix plugins/terminal run build && NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks" npx jest tests/integration/terminal tests/integration/server/terminal-plugin-v2.test.ts tests/integration/server/terminal-plugin-boot.test.ts tests/integration/server/terminal-controller-validation.test.ts tests/integration/server/terminal-approval-timeout.test.ts tests/integration/server/plugin-ui-module.test.ts`
Plan: `workdocs/ai/specs/features/terminal-plugin-owned-ui/plan.md`

23 checks in 4 slices · 2 one-way doors · 0 open

## Checks

### S1 - The plugin has the agreed tree

**C1** - `plugins/terminal/src` holds exactly the 39 files of the plan's target tree (AC 1)
Proof: run unit | ✓ the plugin source tree is exactly the target tree

**C2** - `src/ui/terminal` does not exist and no live file names `@harness/terminal` or `ui/terminal` (AC 2)
Proof: run unit | ✓ nothing is left in src/ui/terminal and no live file references it

**C3** - No `ui/` file imports `backend/`, another plugin, `src/frontend` or a package outside the allowed list (AC 3)
Proof: run unit | ✓ ui imports only shared, core aliases, Angular and for-angular

**C4** - No `shared/` file imports `node:*`, `@nestjs/*`, `@angular/*`, `@decaf-ts/logging`, `ui/` or `backend/` (AC 4)
Proof: run unit | ✓ shared imports no Node, Nest, Angular, logging, ui or backend module

**C5** - `dependencies` equals the packages `shared/` imports; backend-only, ui-only and xterm packages are optional peers (AC 5)
Proof: run unit | ✓ dependencies hold only what shared imports and the rest are optional peers

**C6** - Every `lib` target of `exports` maps to a compiled source file, `./bundle` to `backend/bundle` and `./ui` to `shared/index` (AC 6)
Proof: run unit | ✓ every package export maps to a source file the plugin compiles

**C7** - `new TerminalSettings()` and `TerminalEnvironment.terminal` both hold `TERMINAL_DEFAULTS` (AC 7, 8)
Proof: run unit | ✓ the settings model and the environment share the same defaults

### S2 - The app consumes the plugin entry and behaves as before

**C8** - The three frontend TypeScript configs map `@decaf-ts/harness-terminal/ui` to the source entry and `tailwind.css` scans the plugin `ui` folder (AC 9)
Proof: run unit | ✓ the frontend configs and Tailwind point at the plugin ui entry

**C9** - The unfiltered test list names the component spec (AC 10)
Proof: run list | plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts

**C10** - The unfiltered test list names the client spec (AC 10)
Proof: run list | plugins/terminal/src/ui/transport/terminal-pty.client.spec.ts

**C11** - The unfiltered test list names the session spec (AC 10)
Proof: run list | plugins/terminal/src/ui/helpers/terminal-session.spec.ts

**C12** - The unfiltered test list names the entry spec (AC 10)
Proof: run list | plugins/terminal/src/ui/public-api.spec.ts

**C13** - The moved component tests C3 to C16 pass from the new path, first and last shown here (AC 11)
Proof: run fe | ✓ plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts C3 opens the PTY session for the resolved owner with the bearer token
Proof: run fe | ✓ plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts C16 the emulator and toolbar keep accessible names and keyboard exit

**C14** - The moved client and session tests pass from the new path (AC 11)
Proof: run fe | ✓ plugins/terminal/src/ui/transport/terminal-pty.client.spec.ts maps HTTP failures to HarnessTerminalHttpError with the status code
Proof: run fe | ✓ plugins/terminal/src/ui/helpers/terminal-session.spec.ts resets only when sequence, status or exit code changes

**C15** - The Terminal card mounts `ngx-decaf-terminal` and `terminal.panel` keeps its id, order and host inputs (AC 12)
Proof: run fe | ✓ terminal-panel.registration.spec.ts C1 the terminal card mounts the terminal panel with the emulator
Proof: run fe | ✓ terminal-panel.registration.spec.ts C2 registers terminal.panel and drops the stub.terminal placeholder

**C16** - The Angular application build exits 0 (AC 13)
Proof: `cd src/frontend && npx ng build harness-client --output-path "$(mktemp -d)"`

**C17** - The question, approval, interaction and tool services behave as before (AC 14, regression)
Proof: run unit | PASS tests/unit/plugins/terminal/terminal-approval-service.test.ts
Proof: run unit | PASS tests/unit/plugins/terminal/terminal-questions-service.test.ts
Proof: run unit | PASS tests/unit/plugins/terminal/terminal-interaction-service.test.ts
Proof: run unit | PASS tests/unit/plugins/terminal/ask-user-question-tool.test.ts

**C18** - The built plugin boots, validates its routes and drives the PTY contract as before, and `TERMINAL__APPROVAL__TIMEOUT_MS=80` still overrides the default (AC 8, 14, regression)
Proof: run server | PASS tests/integration/terminal/terminal-pty-contract.test.ts
Proof: run server | PASS tests/integration/server/terminal-plugin-v2.test.ts
Proof: run server | PASS tests/integration/server/terminal-plugin-boot.test.ts
Proof: run server | PASS tests/integration/server/terminal-controller-validation.test.ts
Proof: run server | PASS tests/integration/server/terminal-approval-timeout.test.ts

**C19** - The running app terminal echoes `plugin-ui-ok` and looks as it did before the move; Settings > Terminal shows the same fields and values (AC 15)
Proof: walk - open a workspace, open the Terminal card, type `echo plugin-ui-ok`, open Settings > Terminal, compare both with the BEFORE screenshots

### S3 - The transport can be replaced

**C20** - The app-wide class from `provideTerminalPtyTransport` opens the session and no HTTP request leaves (AC 16)
Proof: run fe | ✓ terminal.component.spec.ts uses the app-wide transport when no input is given

**C21** - The `transport` input wins and the app-wide transport is never called; with neither, the default client runs, moved test C3 (AC 17, 18)
Proof: run fe | ✓ terminal.component.spec.ts prefers the transport input over the app-wide transport
Proof: run fe | ✓ terminal.component.spec.ts C3 opens the PTY session for the resolved owner with the bearer token

**C22** - A `transport` input set after open does not replace the resolved transport; the entry exports every public name (AC 19, 20)
Proof: run fe | ✓ terminal.component.spec.ts keeps the transport resolved at open when the input changes
Proof: run fe | ✓ public-api.spec.ts exports the component, the transport API, the client and the settings models

### S4 - The documents say where the terminal lives

**C23** - The six documents name the new folder and import, and the module map test passes without `terminal/` as a `src/ui` area (AC 21)
Proof: run unit | ✓ the documents describe the plugin-owned terminal ui
Proof: run unit | ✓ C7 AGENTS module map lists src/ui and every plugins directory

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| transport precedence, AC 16-18 (3) | input C21 · app-wide token C20 · default client C21 | - |
| one-way doors (2) | transport API C20 C21 C22 · package subpaths C6 | - |
| specs listed by the runner, AC 10 (4) | component C9 · client C10 · session C11 · entry C12 | - |
| layer import rules (3) | ui C3 · shared C4 · dependencies by layer C5 | - |
| frontend configs, AC 9 (4) | app C8 · spec C8 · build C8 · tailwind C8 | - |
| assemblies that compile the ui entry (3) | app build C16 · test runner C13 · typecheck C8 | - |
| documents, AC 21 (6) | `AGENTS.md` C23 · `PARITY.md` C23 · `harness-ui-components` C23 · `harness-plugin` C23 · plugin `AGENTS.md` C23 · plugin `README.md` C23 | - |

## Swept

- validation: existing - `terminal-controller-validation.test.ts` covers the PTY request bodies, rerun in C18
- failure modes: existing - moved component tests C6 and C10 cover open and poll failures, rerun in C13
- idempotency: existing - moved component test C14 covers the single close, rerun in C13
- authorization: existing - the bearer token test and the approval suites, rerun in C13 and C17
- concurrency: existing - moved component test C9 covers sequential polls, rerun in C13
- data lifecycle: n/a - no stored data changes
- dependency failure: existing - moved component test C15 covers missing xterm, rerun in C13
- state transitions: existing - the session spec, rerun in C14
- observability: n/a - no logging changes

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** C1, C3-C8 at `29504db` (C5-C7 behaviour from `fb57154`); C9-C16 at `29504db`; C17, C18 at `fb57154`; C20-C22 at `77c20d6`; C2, C19, C23 in the last commit
- **Abandoned:** none
- **Walked:** C19 - isolated API and client, workspace > right panel > Terminal card > `echo plugin-ui-ok`, then `/settings/terminal`; wide and 390 px, light and dark; the 8 AFTER screenshots are pixel-identical to the BEFORE ones (`evidence/after-live-scenario.txt`)
