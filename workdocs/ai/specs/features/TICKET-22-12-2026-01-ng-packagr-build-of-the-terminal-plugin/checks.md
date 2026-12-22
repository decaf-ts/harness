# The terminal ui entry is an Angular package checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npx tsc -p plugins/terminal/tsconfig.json --noEmit`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit --rootDir ../..`; `cd src/frontend && npx tsc -p tsconfig.spec.json --noEmit --rootDir ../..`; `cd src/frontend && npx tsc -p src/app/plugins/tsconfig.browser-app.json --noEmit --rootDir ../..`; `npx eslint plugins/terminal tests/unit/structure tests/unit/plugins`
Run unit: `npm --prefix plugins/terminal run build && NODE_OPTIONS=--experimental-vm-modules npx jest --verbose tests/unit/structure tests/unit/plugins/plugin-ui-exports.test.ts`
Run fe: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/terminal/src/ui/**/*.spec.ts' 'src/app/plugins/terminal-panel*.spec.ts'`
Run server: `npm --prefix plugins/terminal run build && NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks" npx jest tests/integration/terminal/terminal-pty-contract.test.ts tests/integration/server/terminal-plugin-v2.test.ts tests/integration/server/terminal-plugin-boot.test.ts tests/integration/server/plugin-ui-module.test.ts`
Plan: `workdocs/ai/specs/features/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin/plan.md`

14 checks in 4 slices · 4 one-way doors · 2 open, of which 0 block

## Checks

### S1 - The plugin build makes the entry

**C1** - `dist/ui` holds exactly the four files of the entry (AC 1)
Proof: run unit | ✓ the built ui entry holds exactly the module, its map, its types and the README

**C2** - The entry imports only declared packages and its own `./shared` (AC 2)
Proof: run unit | ✓ the built ui entry imports only packages the manifest declares

**C3** - A second build leaves `package.json` as it was (AC 3)
Proof: `npm --prefix plugins/terminal run build && cp plugins/terminal/package.json /tmp/terminal-manifest.json && npm --prefix plugins/terminal run build && cmp /tmp/terminal-manifest.json plugins/terminal/package.json`

**C4** - The built entry exports the 13 value names of `public-api.ts` (AC 4)
Proof: run unit | ✓ the built ui entry exports the names of public-api.ts

**C5** - The lock file only gains packages, and the plugin entry matches its manifest (AC 5)
Proof: `git show "$(sed -n 's/^\*\*Base commit:\*\* //p' workdocs/ai/specs/features/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin/REPORT.md):package-lock.json" > /tmp/base-lock.json && node workdocs/ai/specs/features/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin/evidence/recipe/compare-lock.cjs /tmp/base-lock.json package-lock.json`
Proof: run unit | ✓ dependencies hold only what shared imports and the rest are optional peers

### S2 - An outside app uses it

**C6** - The consumer fixture builds through the package manifest (AC 6)
Proof: `npm --prefix plugins/terminal run build && cd tests/fixtures/plugin-ui-consumer && npx ng build --output-path "$(mktemp -d)"`

**C7** - The consumer terminal echoes `outside-ok` through its own transport, with no `/terminal/pty` request (AC 7)
Proof: `node tests/fixtures/plugin-ui-consumer/drive.mjs`

**C8** - `./ui` and `./shared` give the same `TerminalSettings` class (AC 8)
Proof: `node tests/fixtures/plugin-ui-consumer/drive.mjs`

### S3 - This repository does not notice

**C9** - The application build exits 0 (AC 9)
Proof: `cd src/frontend && npx ng build harness-client --output-path "$(mktemp -d)"`

**C10** - The client errors keep their code and extend `TerminalError`; the panel still mounts (AC 10)
Proof: run fe | ✓ plugins/terminal/src/ui/transport/terminal-pty.client.spec.ts maps HTTP failures to HarnessTerminalHttpError with the status code
Proof: run fe | ✓ terminal-panel.registration.spec.ts C1 the terminal card mounts the terminal panel with the emulator

**C11** - The built plugin boots and the plugin ui route answers as before (AC 11, regression)
Proof: run server | PASS tests/integration/server/terminal-plugin-v2.test.ts
Proof: run server | PASS tests/integration/server/terminal-plugin-boot.test.ts
Proof: run server | PASS tests/integration/server/plugin-ui-module.test.ts

**C12** - Every plugin still builds (AC 12)
Proof: `npm run build:plugins`

**C13** - The six settings classes carry their panel id, the terminal one from `./shared` (AC 13)
Proof: run unit | ✓ @decaf-ts/harness-terminal ./ui exports TerminalSettings carrying @panel terminal.settings

### S4 - The recipe is written down

**C14** - The skill gives the recipe and the plugin README lists what an outside app needs (AC 14)
Proof: run unit | ✓ the documents describe the published terminal ui entry

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| one-way doors (4) | `./ui` subpath C1 C3 C6 · `ng-packagr` C5 C12 · shared stays outside C2 C8 · error base class C10 | - |
| assemblies that compile the ui (3) | plugin build C1 · consumer C6 · app C9 | - |
| readers of `./ui` (4) | consumer C6 · app C9 · settings check C13 · server route C11 | - |
| documents (3) | `harness-plugin` C14 · plugin `README.md` C14 · plugin `AGENTS.md` C14 | - |

## Swept

- validation: n/a - no user input
- failure modes: C6 - a build that fails exits non-zero, seen in the spike
- idempotency: C3
- authorization: n/a - no route changes
- concurrency: n/a - one build at a time per plugin
- data lifecycle: n/a - nothing stored
- dependency failure: C2 - an undeclared package fails the test
- state transitions: existing - the terminal session spec
- observability: n/a - no logging changes

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** pending
