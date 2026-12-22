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
