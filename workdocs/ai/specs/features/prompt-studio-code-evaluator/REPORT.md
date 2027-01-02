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
