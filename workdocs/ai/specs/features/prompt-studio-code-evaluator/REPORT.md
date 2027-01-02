# Prompt Studio code evaluator — build report

**Base commit:** 88c794e0eec2abee9a57ce7e62f066d6c5310c8b

## Playbook: feature (approved spec)

Spec folder: `workdocs/ai/specs/features/prompt-studio-code-evaluator/` (`plan.md`, `checks.md`, `spike.md`).

## Baseline

- `npx vitest run tests/unit/structure` before the change: existing structure suites green (47 files, 658 tests after).
- `validate_checks.py workdocs/ai/specs/features/prompt-studio-code-evaluator --root . --execute`: `0 error(s), 9 warning(s)` (the warnings are lone proof commands with no test selector: shell/grep checks and the two frontend spec globs).
- `npm --prefix plugins/prompt-studio run build`, `npm run build:plugins`, `npm run build:client`: exit 0.
- `npx vitest run tests/integration/server/evals-http.test.ts tests/integration/server/evals-judge.test.ts tests/integration/server/evals-regex-redos.test.ts tests/integration/server/live-route-coverage.test.ts tests/integration/plugins/prompt-studio plugins/prompt-studio/tests/unit`: 34 files, 368 tests passed.
- `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/**/*.spec.ts'`: 33 files, 273 tests passed.
- Real-app walk recorded in `checks.md` (`## Handoff`, `**Walked:**`).

## Skills

- `harness-plugin` — plugin model/service/route conventions, one settings model, contracts in `shared`.
- `harness-ui-components` — component ownership, folder/name rules, theme class map, reuse of library components (`ngx-decaf-harness-text-editor`, `ngx-decaf-harness-chat-code-block`).
- `decaf-angular-testing` — Angular spec shape, theme/DOM assertions, scoped then whole runs.
- `security-check` — sandbox trust boundary, prompt-defense reading of the spec and source, no secrets in logs/docs/commits.
- `typescript` — typed fixtures and shared contract types.
- `spec-lean` — checks first, proofs, handoff lines, report shape.

## Code index

`codegraph_explore` query `prompt-studio evaluator types evaluator form evaluator list PromptRunService run evaluators evaluations` returned prompt-studio symbols from the index; the index predates the worktree changes, so the changed files were read directly with `Read`/`Grep` before editing.

## Reference Map

- **Target:** `plugins/prompt-studio/src/ui/components/evaluator-form/` (kind picker, code field, discard guard), `plugins/prompt-studio/src/ui/components/evaluator-list/` (row kind icon, toggle confirmation), `plugins/prompt-studio/src/ui/components/project-settings/` (import result line).
- **Validated analogs:** existing evaluator-form/list components (spec 5): `theme.ts` slot class maps, `ngx-decaf-modal` confirmations (`external` toggle confirmation in `evaluator-list`), `ngx-decaf-button` actions, rendered `@switch (draft().kind)` fields.
- **Kit primitives used:** `ngx-decaf-harness-text-editor` (`DcfHarnessTextEditorComponent` from `@decaf-ts/harness-core/ui`) for the code field, `ngx-decaf-harness-chat-code-block` (`DcfHarnessChatCodeBlockComponent` from `@decaf-ts/harness-core/ui/common`) for the read-only code in the confirmation, `ngx-decaf-modal`, `ngx-decaf-button`, `ngx-decaf-select`/inputs from the form contract.
- **Inherited tokens/styles:** existing `plugins/core/src/ui/styles/tokens.css` variables via `plugins/prompt-studio/src/ui/components/evaluator-form/theme.ts` and `evaluator-list/theme.ts` (`resolvedTheme().field`, `modalCode`); no new colours or hex values; dark tokens from `dcf-palette-dark`.
- **Repo skills/decisions:** `plugins/prompt-studio/AGENTS.md`, `PARITY.md`, `workdocs/ai/project/instructions.md` (Prompt Studio evaluators decision 2026-12-31), `harness-ui-components` skill list update.

## Result

All 30 checks are green through `validate_checks.py --execute` and the suites above. Added:

- Shared: `"code"` thirteenth evaluator kind, `PromptStudioCodeConfig` (`code` string, max 20000 chars), example, rule label, config validation; sandbox program/at-once config (`PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` / `PROMPT_STUDIO__CODE_SANDBOX_AT_ONCE`, fallback `SANDBOX_BWRAP__PROGRAM`, default `bwrap`), runner service constant, `PromptStudioImportResult.codeEvaluatorsOff`.
- Backend: `CodeEvaluatorRunner` (`@service("harness-code-evaluator-runner")`) running Bubblewrap + fresh `node:vm` context child: `--unshare-all`, `--die-with-parent`, `--new-session`, `--clearenv`, read-only Node/libs, no network/file/env/module access, 2 s wall, 64 MB heap, 1 MB input JSON, 4096-byte reason, bounded concurrency, kills children on `stop()`, start failure answers `error` and never runs in process; syntax check before save (`evaluator-types`, `evaluators`, `projectFile`); bundle activation and effect cleanup; project import stores code evaluators `enabled: false` and lists them in `codeEvaluatorsOff`.
- UI: Code kind in evaluator form with `ngx-decaf-harness-text-editor` (documentId per evaluator/field cycle), example prefill when switching to Code with empty code, discard guard covering unsaved code; evaluator list kind icon/label and `Turn on code evaluator` confirmation showing the code (Cancel leaves off, Turn On sends `enabled: true`); project settings import result line naming code evaluators turned off; i18n en/pt; component READMEs and specs.
- Tests: `plugins/prompt-studio/tests/unit/code-evaluator.test.ts` (12 tests, C14–C18, C23, hostile cases), `tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts` (14 tests, C6–C13, C19–C22, C25, C27), `tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts` (5 tests, C4, C24), evaluator-form `[C5]` + discard code test, evaluator-list `[C26]`, project-settings import line.
- Docs: `spike.md` (sandbox candidate record, dev and pinned-runtime probes, pack outcome, what is unproven), `workdocs/ai/specs/STATE.md` AD-212, `plugins/prompt-studio/AGENTS.md`, `plugins/prompt-studio/README.md`, `PARITY.md`, `workdocs/ai/skills/harness-ui-components/SKILL.md`.

Complexity: medium; touches one plugin's shared contracts, backend runner/service/import, three UI components and docs; no new root dependency (Bubblewrap already the desktop runtime dependency; `bwrap` system binary used in development).

## DECISION FLAGGED FOR REVIEW

- **DECISION FLAGGED FOR REVIEW: sandbox carrier is Bubblewrap + fresh `node:vm` context (`bwrap` default), not `isolated-vm 6.2.0`** (spec S1 candidate 1). Installing `isolated-vm 6.2.0`, `acorn`, `acorn-walk`, `typescript` (authorized in the task) was denied twice by the auto-mode permission classifier (`npm install` denied in the scratch folder and in the worktree workspace), and the denial was not reshaped or worked around. `@decaf-ts/as-graph`'s root still fails to load with "Cannot find module 'isolated-vm'". Criteria 1–4 were proven for the authorized fallback candidate (`bwrap`, already installed) by command and output in `spike.md` and recorded as AD-212 in `workdocs/ai/specs/STATE.md`; the isolated-vm entry of C2/C3 remains unproven for that reason. The owner must decide whether the Bubblewrap carrier is accepted or isolated-vm must be installed later.
- **DECISION FLAGGED FOR REVIEW: `desktop/server/package-lock.json` regenerated with `node desktop/scripts/pack.mjs --write-lock`** (generated manifests now include `plugins/prompt-studio`; 1535 insertions, 4027 deletions, carried entries already empty in `desktop/runtime.json`). The full pack still fails at its registry check: worktree `node_modules` has `@decaf-ts/for-os` 1.2.1-0 (lock 1.2.0), `@decaf-ts/injectable-decorators` 1.23.1-0 (lock 1.23.0) and `@decaf-ts/logging` 1.0.1-3 (lock 1.0.0); resyncing with `npm install` was denied by the classifier. The lock change is kept because pack asks for it, but is not proven by a full pack run.
- **DECISION FLAGGED FOR REVIEW: desktop AppArmor risk not tested**: `desktop/isolation/decaf-harness-bwrap` has no `capability net_admin`, which `bwrap --unshare-all` needs for the network namespace on an enforcing profile; dev probes ran unconfined. Not changed here; deb/Tauri build and packed server `npm ci` were not run.

## Deviations

- Existing spec 5 tests updated for the new thirteenth kind and the new import field: `evaluator-form.component.spec.ts` kind count 13 (C14 title) and Code field cases, `evaluator-list.component.spec.ts` row count 13 and `[C26]`, `tests/integration/plugins/prompt-studio/prompt-studio-project-file.test.ts` C49 expected import result gains `codeEvaluatorsOff: []`.
- `tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts` and `prompt-studio-code-sandbox.test.ts` are new integration suites under `tests/integration/plugins/prompt-studio/`.
- Pinned runtime proof: `node desktop/scripts/pack.mjs` could not finish (registry mismatch above), so the packed runtime was proven by downloading the `desktop/runtime.json` pins through the pack's own `fetchPinned` (SHA-256 checked: Node 24.24.0 tarball, Bubblewrap 0.9.0-1ubuntu0.3 deb) and running the probe with those binaries; full pack, packed server `npm ci`, deb build and AppArmor enforcement remain unproven (`spike.md`, "Packed desktop").

## Documented symbols

`CodeEvaluatorRunner` (`run`, `activate`, `stop`), `codeEvaluatorSyntaxError`, `PROMPT_STUDIO_CODE_WALL_MS`, `PROMPT_STUDIO_CODE_MEMORY_MB`, `PROMPT_STUDIO_CODE_INPUT_BYTES`, `PROMPT_STUDIO_CODE_REASON_BYTES`, `PROMPT_STUDIO_CODE_RUNNER_SERVICE`, `PROMPT_STUDIO_CODE_EVALUATOR_EXAMPLE`, `PROMPT_STUDIO_CODE_MAX_CHARS`, `PromptStudioCodeConfig`, `PromptStudioImportResult.codeEvaluatorsOff`, `promptStudioCodeSandboxProgram`, `promptStudioCodeSandboxAtOnce`, `PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_PROGRAM`, `PROMPT_STUDIO_DEFAULT_CODE_SANDBOX_AT_ONCE`, `runCode`, `assertConfigAllowed` ("code" case), `evaluateEvaluator` ("code" case), `DcfHarnessEvaluatorFormComponent` code branch, `DcfHarnessEvaluatorListComponent` `codeConfirm`/`confirmCode`/`cancelCode`, `codeOf`.

## Tokens

Not available (this harness exposes no token reporting command).

## Fix round after the Verifier (2027-01-02)

**Base commit:** c96f67a68 (verification.md recorded as given, Verdict FAIL).

### Findings closed

- HIGH memory of door 1: `CodeEvaluatorRunner` runs `prlimit --data=120 MB` inside Bubblewrap
  around a child with `--jitless --permission --max-old-space-size=32` (Node 24's default
  memory map is 575 MB; `--jitless` brings the baseline to ~50 MB, so 120 MB leaves the 64 MB a
  check may allocate; 32 MB old space makes a V8 fill abort in ~200 ms on both Node 24 and 22).
  Typed arrays of 64 MB and 80 MB fail with `Array buffer allocation failed`, 40 MB fits, the
  100 MB loop and four parallel fills answer `error`. C31.
- HIGH writable tmpfs / no pid limit: `--dev`, `--proc` and `/tmp` are no longer mounted,
  `--remount-ro /`, `--chdir /`, and the child runs with Node `--permission` (no fs read or
  write, no child process, no worker, no addon) and `--jitless`. C32 (no writable mount, cwd /,
  env `{"PWD":"/"}`, no /proc, homedir ENOENT, no host marker), C33 (spawn, worker and a
  50-iteration fork-bomb loop refused, runner healthy).
- HIGH tests did not hold the sandbox: C19-C22 (integration) and C31-C33 (unit) escape the
  `node:vm` context first through the dynamic `import()` rejection (`e.constructor.constructor`
  from the host realm error) and then attempt the action. Against a plain-node program script
  the integration run fails C19-C22 (11 passed of 15) and the unit run fails 7 tests (C15, the
  crash test, C31 x2, C32 x2, C33). `[C34]` permanently proves the attack writes a host marker
  under plain `node` and cannot in the sandbox.
- MEDIUM vm doc: module header says the `node:vm` context is NOT a security boundary and
  Bubblewrap, the read-only mounts and the Node permission model are. C38.
- LOW host path leak: `/proc` dropped (mountinfo gone), cwd `/`, node and prlimit bound at fixed
  paths; C32.
- LOW concurrency across `stop()`/`activate()`: the slot counter is not reset; each run releases
  its own slot. `[C35]` bursts 12 runs after stop and activate with at-most 2 configured and
  counts live `/node` sandbox processes owned by the test process: never above 2.
- LOW stale enable confirmation: `PATCH /prompt-studio/evaluators/:id` enabling a code
  evaluator requires `confirmCode: true` and `baseUpdatedAt` (`400` without either; stale
  `baseUpdatedAt` answers `409` and leaves it off); the list sends both and reloads the row on
  `409` so the next confirmation shows the other tab's code. C36 (backend + frontend spec).
- Checked as directed: fork bomb C33, four parallel memory fills C31, cancel during evaluation
  C37 (`POST /prompt-studio/completions/:id/cancel` on a `done` completion answers `409`, the
  evaluation finishes and stores its result, server healthy).

### DECISION FLAGGED FOR REVIEW

- **DECISION FLAGGED FOR REVIEW: `prlimit --data` inside bwrap, not cgroups** (finding fix column suggested `memory.max`). cgroup v2 was writable in this session's delegated scope but delegation is not guaranteed on a user desktop, and the direction allowed a bound that works without root and without new packages; `prlimit` from util-linux is mounted read-only at `/usr/bin/prlimit` and inherited by the child. A missing `prlimit` answers `error` (`sandbox could not start`), never runs unsandboxed.
- **DECISION FLAGGED FOR REVIEW: memory split `--max-old-space-size=32` with `RLIMIT_DATA` 120 MB** to keep the V8 fill aborting in well under the 2 s wall time on Node 22 (with a 64 MB heap at a tighter data limit the GC loop took 1.8-3.6 s on Node 22); the user-visible limit stays 64 MB of memory a check may allocate and the reason text still says `64 MB`.
- **DECISION FLAGGED FOR REVIEW: `confirmCode: true` is the confirmation field and a missing `confirmCode` or `baseUpdatedAt` answers `400`, while a stale `baseUpdatedAt` answers `409`**; disabling needs no confirmation. Cancelling a completion during evaluation keeps the existing `409` (`done`) and does not abort the evaluation.
- **DECISION FLAGGED FOR REVIEW: Node permission model `--permission` added on top of bwrap** (direction allowed "impossible or bounded" via the permission model); with it the unit plain-node proof strips all node flags to show the pre-hardening "no sandbox" case, while the integration isolation tests fail under that same script.

### Files changed (fix round)

- `plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts` (header, limits, bwrap/prlimit/permission flags, start-failure mapping, slot accounting).
- `plugins/prompt-studio/src/backend/services/evaluators.ts` (`confirmCode` + `baseUpdatedAt` check for enabling code).
- `plugins/prompt-studio/src/ui/transport/client.ts`, `src/ui/testing/fake-transport.ts` (patch body `confirmCode`).
- `plugins/prompt-studio/src/ui/components/evaluator-list/evaluator-list.component.ts` (+ `README.md`, `evaluator-list.component.spec.ts`) (sends confirmation, reloads row on 409, error reverts switch).
- `plugins/prompt-studio/tests/unit/code-evaluator.test.ts` (C31-C35, escape helpers).
- `tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts` (C19-C22 escape first, C36).
- `tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts` (C37).
- Docs: `checks.md` (C31-C38, coverage, walk), `spike.md` (fix-round commands and outputs), `verification.md` (closed cells), `plugins/prompt-studio/AGENTS.md`, `plugins/prompt-studio/README.md`, `workdocs/ai/skills/harness-ui-components/SKILL.md`, `PARITY.md`, this report.

### Gates and proofs (fix round)

- `npm run build:plugins`: exit 0.
- `npx tsc -p tsconfig.json --noEmit`: exit 0; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`: exit 0.
- `npx vitest run plugins/prompt-studio/tests/unit/code-evaluator.test.ts --reporter=verbose`: Node 24 20 passed; Node 22 (`.../v22.23.2/bin/node node_modules/vitest/vitest.mjs run ...`) 20 passed.
- `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts --reporter=verbose`: 2 files, 21 passed.
- Negative proof (plain-node script as `PROMPT_STUDIO__CODE_SANDBOX_PROGRAM`): integration C19-C22 FAIL (4 failed, 11 passed of 15); unit 7 failed (13 passed of 20).
- `npx vitest run tests/unit/structure`: 47 files, 658 passed (includes `plugin-structure`, `settings-layouts`, `tags-held`, `own-texts`).
- `npx vitest run tests/integration/server/evals-http.test.ts tests/integration/server/evals-judge.test.ts tests/integration/server/evals-regex-redos.test.ts tests/integration/server/live-route-coverage.test.ts tests/unit/core/eval/eval-score-output.test.ts tests/unit/core/eval/eval-service-redaction.test.ts tests/unit/server/controllers/evals.controller.test.ts`: 7 files, 52 passed.
- `npx vitest run tests/integration/plugins/prompt-studio plugins/prompt-studio/tests/unit`: 30 files, 340 passed.
- `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/**/*.spec.ts'`: 33 files, 274 passed.
- `npx eslint src plugins harness-plugin-sdk desktop/server` and `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`: see the closing run below.
- Real-app walk (built server, mock provider, port 3098): recorded in `checks.md` `**Walked (fix round ...)`.
- `check_proofs.py workdocs/ai/specs/features/prompt-studio-code-evaluator --root .` rewrote `proofs.md` at the docs head; result recorded there.

### Documented symbols (fix round)

`CodeEvaluatorRunner` (module header: boundary contract; `run`, `stop`, `activate`; constants `PROMPT_STUDIO_CODE_MEMORY_MB`), `patchEvaluator` (JSDoc: `confirmCode` + `baseUpdatedAt` rules), `DcfHarnessEvaluatorListComponent` (module doc and `applyToggle` JSDoc), `PROMPT_STUDIO_TRANSPORT.patchEvaluator` body type `confirmCode`, `evaluator-list` README, `evaluator-form` README unchanged, `harness-ui-components` skill note.

### Tokens (fix round)

Not available (this harness exposes no token reporting command).

## Known limit after verification

The 64 MB bound is a ceiling: the usable JavaScript heap is about 30 MB (32 MB heap under 120 MB of `RLIMIT_DATA`). Realistic 1 MB inputs pass; a contrived input that expands into hundreds of thousands of objects answers `error`.

## Open: the evaluator does not run with the packaged Bubblewrap

Running the sandbox tests with `PROMPT_STUDIO__CODE_SANDBOX_PROGRAM=/usr/lib/decaf-harness/bwrap` (installed desktop package) fails 23 tests: every run answers `error` with `bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted`. The AppArmor profile lacks `capability net_admin`, which the network namespace needs. Criterion 4 is not met for the `deb`. It fails closed. Criteria 2 and 3 (`isolated-vm`) were not tried.
