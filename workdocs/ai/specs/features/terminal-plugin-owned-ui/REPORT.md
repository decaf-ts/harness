# Report: terminal plugin owns its UI

**Base commit:** 97e8125

Branch `spec/terminal-plugin-owned-ui`, in the checkout. Other sessions write and commit in the same checkout and
branch (`browser-backend`: `c27607f` landed after the base; `harness-modal`: uncommitted spec files). They are not this
delivery's: its commits carry `Spec: terminal-plugin-owned-ui` in the body.

## Playbook: refactoring

Route: spec. The structure changes and the behaviour does not; slice 3 adds one small public API (the transport token).
More than 10 files outside tests and documentation, and two one-way doors.

- **Behaviour contract:** the Terminal card mounts `ngx-decaf-terminal`, opens one PTY session for the resolved owner,
  polls every 700 ms, forwards input and resize, offers Reconnect and New terminal, closes once on destroy.
- **Pin:** the 26 moved tests plus the 4 tests of `terminal-panel*.spec.ts`. Base command:
  `npm run test:frontend -- '../ui/terminal/**/*.spec.ts' 'src/app/plugins/terminal-panel*.spec.ts'`. From slice 2 on it is
  `Run fe` of `checks.md`, which finds the moved specs without a filter. Server side: `Run unit` and `Run server`.
- **Target shape:** `plan.md`, `## Target tree`.
- **Subtraction list:** the 13 root shims of `plugins/terminal/src`, the duplicated frame types, the `@harness/terminal` alias.

## Decision

One target shape, fixed by the analysis, so no fix proposals were written. Choices where the sources differ or are silent:

- DECISION FLAGGED FOR REVIEW: keep `@xterm/*` in the root `package.json` and also declare them as optional peers of the plugin vs removing them from the root (analysis section 3.5 item 7) — npm does not install optional peers, so a clean install would lose the terminal, and spec C18 asserts them in the root.
- DECISION FLAGGED FOR REVIEW: `TERMINAL_PTY_TRANSPORT` holds an instance (`useClass`) vs a class the component builds, as `DECAF_MODEL_TRANSACTION_HANDLER` does — a transport has no host directive and may need DI; it is also the provider the analysis shows.
- DECISION FLAGGED FOR REVIEW: the package subpath `./ui` serves the `shared` build until the ng-packagr follow-up vs removing it or compiling the component with `tsc` — it keeps every name exported today; `tsc` cannot build the Angular entry. Outside this repository the component is not importable until that follow-up.
- DECISION FLAGGED FOR REVIEW: `TerminalSettings` defaults come from `TERMINAL_DEFAULTS` vs mirroring `TERMINAL__*` overrides in Node — `shared/` cannot import the config once it is in `backend/`; the only reader is the browser, where no override exists.
- DECISION FLAGGED FOR REVIEW: map the app to the source with no `.d.ts` shim vs the shim the skill describes for `browser` — the registration spec needs the real class. The skill text is updated.
- DECISION FLAGGED FOR REVIEW: `./shared` stops exporting `TerminalEnvironment` and the PTY frame types move from `./backend` to `./shared` vs re-exporting them from the old layer — a re-export would keep the server config in `shared/` and two homes for the frames. The package root still exports all of them.
- `ui/public-api.ts` is the entry (analysis section 3.1), not `index.ts` (skill, handoff wiring): the skill accepts both.
- The `TerminalPtyTransport` interface lives in `shared/contracts.ts` (skill, handoff, orchestrator), not in `ui/transport/` (analysis tree comment); `ui/transport/terminal-pty.transport.ts` holds the token and the helper.

Fact corrected: the terminal specs are not discovered by an unfiltered `npm run test:frontend` today (`evidence/BASELINE.md`).

## Throughput

Sequential, one implementer, four slices. The slices share files, so no parallel batch.

## Baseline gates

`evidence/BASELINE.md`. Full suite: not run, by the owner's request for speed.

## Complexity

- Score: 7
- Justification: 23 checks and 2 one-way doors (transport API, package subpaths) across the plugin, the app build configs and the package manifest, but the move was already proven once (`evidence/SPIKE.md`) and fits one builder.

## Regression test

required: the 26 moved frontend tests and the 4 `terminal-panel*` tests (C13, C14, C15), the existing terminal unit and integration suites (C17, C18), and the new `tests/unit/structure/terminal-plugin-structure.test.ts` (C1 to C8, C23), which guards the agreed tree and import rules.

## Tokens

- planner: not available
- implementer: not available

## Implementation

Four slices, five commits and one follow-up (documents and `proofs.md`) on `spec/terminal-plugin-owned-ui`; nothing pushed.

| Commit | Slice | What changed |
| --- | --- | --- |
| `a2f5982` | 1, pin | five jest suites import `shared/` and `backend/` instead of the root shims; green with the shims still there |
| `fb57154` | 1 | root shims deleted; `TerminalEnvironment` in `backend/config.ts`; `TERMINAL_DEFAULTS` feeds the model and the environment; PTY frames and `TerminalPtyTransport` declared once in `shared/contracts.ts`; dependencies split by layer in the manifest and the lock file; `./bundle` maps to `backend/bundle` |
| `29504db` | 2 | `src/ui/terminal` moved to `plugins/terminal/src/ui`; client configs, Tailwind, runner and `peer-dedup` point at it; `@harness/terminal` alias deleted; structure test and entry spec |
| `77c20d6` | 3 | `TERMINAL_PTY_TRANSPORT`, `provideTerminalPtyTransport`, precedence in `requireTransport`, three precedence tests |
| `89d8f52` | 4 | `AGENTS.md`, `PARITY.md`, two skills, plugin documents, C2 and C23, AFTER evidence, this report |

What got simpler: 13 shim files gone, one home instead of two for the UI and for the PTY frames, one literal instead of
two for the defaults, one alias less in five configs. `TerminalPtyProcessStatus` is now `TerminalPtyStatus`.

### Reference Map

| Line | Source |
| --- | --- |
| Target | `plugins/terminal/src/ui/components/terminal/terminal.component.ts` |
| Analog | the same screen before the move: `src/ui/terminal/terminal.component.ts:57-83`, `terminal.component.html:1-55`, `theme.ts:27-39` at `97e8125`; template, theme and stylesheet moved with no change of content (only the `@module` tag of `theme.ts`) |
| Kit used | `DcfButtonComponent`, `DcfIconComponent`, `TerminalEmulatorComponent`, unchanged |
| Styles and tokens | `theme.ts` class map over `--dcf-harness-*`, unchanged |
| Rules | `AGENTS.md` "A plugin owns its UI"; skills `harness-plugin`, `harness-ui-components`, `decaf-angular-component`, `decaf-angular-testing`, `decaf-angular-styling`. ai-memory has no gotcha for this area |
| Gaps | none |

### Proofs

| Checks | Result |
| --- | --- |
| `Build:` (5 typechecks and eslint) | exit 0, all six |
| C1-C8, C17, C23 (`Run unit`) | 13 suites, 91 tests passed |
| C18 (`Run server`) | 10 suites, 22 tests passed |
| C9-C12 (`Run list`) | the four plugin specs are listed with no filter |
| C13-C15, C20-C22 (`Run fe`) | all 30 plugin tests and the 4 `terminal-panel*` tests pass. The command itself exits 1, see below |
| C16 (`ng build`) | exit 0, 13 s |
| C19 (walk) | passed; 8 BEFORE/AFTER pairs, 0 differing pixels |

`Run fe` exits 1 because of neighbours, not this task. Once the modal specs joined the run (`f580739`), 2 of 134 tests fail, both in the modal
task's specs. After `3dabb62` the same two still fail, plus some in `main.component.spec.ts`, an uncommitted file of another
session. At `29504db` the whole run passed (17 files, 78 tests).

For the modal task: its two "follows the dark palette" tests fail in the unfiltered run and with
`npm run test:frontend -- '../../ui/harness/modal/**/*.spec.ts'` (the form `angular.json` uses), and pass with
`'../ui/harness/modal/**/*.spec.ts'` (the form its `checks.md` uses) and when the section spec runs alone. The cause was
not investigated; a leak between spec files is only a guess.

`check_proofs.py` (`proofs.md`): 42 pass, 1 fail. The fail is the exit code of `Run fe`, explained above; every check row
passes. In the run before it, `terminal-approval-timeout.test.ts` (C18) failed once: `Run server` took 49 s instead of 8 s
with other tasks working in the checkout. The error text was not kept, so load is only the likely cause. The suite passed
in every other run: after slices 1, 2 and 4, twice alone afterwards, and in the final proof run.

Pin before and after:

```
before (97e8125, planner):  5 files, 30 tests passed
after slice 1 (fb57154):    Test Files  5 passed (5)   Tests  30 passed (30)
after slice 2 (29504db):    Test Files  17 passed (17) Tests  78 passed (78)   (no filter)
```

Red to green of the transport tests, full output in `evidence/transport-red-green.txt`:

```
red, component without the token:         2 failed | 28 passed (30)   app-wide transport, resolved at open
mutation, token read before the input:    1 failed | 29 passed (30)   prefers the transport input
mutation, transport resolved every call:  1 failed | 29 passed (30)   resolved at open
green:                                    30 passed (30)
```

"prefers the transport input" cannot fail before the token exists in the component, so the first mutation is its red.

Each structure rule fails when broken, one temporary violation each, then restored
(`evidence/structure-violations.txt`): C1 extra file; C2 old alias in a live file, and the old folder back; C3 import of
`backend/`, of another plugin, of `src/frontend`; C4 import of `node:path`, of `backend/`; C5 peer not optional; C6 `./ui`
at `lib/*/ui`; C7 different default; C8 wrong path, missing `@source`; C23 `PARITY.md` without the import.

Equivalence of the compiled stylesheet: the hash is now `afb011b0...` and not the baseline `65dc15df...`. The base was
rebuilt from `git archive 97e8125` and gives exactly the baseline hash; the difference is added rules only (`max-w-4xl`,
`max-w-6xl`, `wrap-break-word`, `px-0!`, ...), nothing removed. Those checked by search are in the modal task's `theme.ts`.

### Screenshots

`evidence/before-*` and `evidence/after-*`, paired by name: `{wide,narrow390}-{light,dark}-{terminal,settings}.png`.
Keyboard walk, status, computed colours, box and the open request are in `evidence/before-live-scenario.txt` and
`evidence/after-live-scenario.txt`. They differ only in console errors, which the BEFORE script did not record: a 404 of
`GET /providers/default` in the isolated API with no provider configured. Both servers were stopped by PID.

| Quality item | Result |
| --- | --- |
| Decoration, tokens, labels | verified: identical pixels, no style changed |
| States (starting, connected, disconnected, exited, failed) | verified by the moved component tests; only connected was seen live |
| Accessibility | names, roles and keyboard exit verified by test C16 and the live walk; contrast and target size not checked, unchanged |

### Deviations and decisions

- DECISION FLAGGED FOR REVIEW: the `ui/` import rule (C3) also accepts `vitest`, in `*.spec.ts` files only vs the literal list of AC 3 — the moved specs import it and the list has no test runner; every other rule still applies to specs.
- DECISION FLAGGED FOR REVIEW: the `AGENTS.md` test-tree rule names `src/ui/` too vs only `plugins/*/src/ui` — the rule said specs live only under `src/frontend/src`, but `src/ui` already holds many.
- DECISION FLAGGED FOR REVIEW: `TERMINAL_DEFAULTS` is not exported from `./shared` or the package root vs exporting it — no consumer needs it, and the table constants beside it are not exported either.
- C5 also compares the lock file entry with the manifest, because it was edited by hand. No install was run.
- The advisor tool of the harness, a reviewer model, was consulted before slice 1 and after slice 4. It wrote nothing.
- Kit findings worth a ticket: none.

### Documented symbols

New: `TERMINAL_DEFAULTS`, `TERMINAL_PTY_TRANSPORT`, `provideTerminalPtyTransport`, module comment of `ui/public-api.ts`.
Updated: `TerminalComponent` (module comment, `transport` input), `TerminalEnvironment`, `TerminalPtyTransport`,
`TerminalPtyStatus`, `TerminalPtyOutputFrame`, module comments of `src/index.ts`, `backend/pty/types.ts`,
`terminal-session.ts`, `terminal-pty.client.ts`, `theme.ts`.
