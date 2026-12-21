# REPORT: TICKET-21-12-2026-01 gen-ui plugin must be enabled by default

**Base commit:** dcfa109ab7d41a4acef46ecdee16a2b263bd00c8

## Playbook
feature (ticket route; source workdocs/ai/artifacts/TICKET-21-12-2026-01-gen-ui-plugin-must-be-enabled-by-default.md). 5 source files plus tests and docs, no migration, no breaking contract.

## Trace and data shape
- plugins.enabled: string[] (boot allowlist), plugins.disabled: string[] (kill switch, wins).
- Three readers call envStringArray(env.plugins.enabled): src/server/bootstrap.ts:1146 via mergePluginNames (:1010; an explicit list replaces all, otherwise env + CLI); src/cli/runtime.ts:56-57; src/cli/commands/config.ts:70.
- PluginLoaderService.activateAll (:522-575) iterates discovered plugins only, so an unbuilt allowlisted plugin never fails boot.
- Probe: a default seeded into plugins.enabled is replaced from index 0 (PLUGINS__ENABLED__0= gives [""], =foo gives ["foo"], comma form too).
- resolved = unique(defaults, env, cli) minus "", and disabled wins in the loader. Evidence: evidence/TRACE.md.

## Throughput
One implementer, sequential: regression test commit first (boot-config.test.ts cases + new genui-plugin-default.test.ts), then resolver + 3 readers + template, then docs (PARITY.md, AGENTS.md).

## Decision
P2 (evidence/PROPOSALS.md): core-owned default list ["@decaf-ts/harness-genui"] and one resolver next to envStringArray in src/core/config.ts; all three readers use it; plugins.enabled default stays []; an explicit enabledPlugins option still replaces everything; PLUGINS__DISABLED__N is the documented opt-out; .env.template keeps the empty slot and documents the rule; bin/init-env.mjs unchanged.
Rejected: P1 (seeded default, silently lost on PLUGINS__ENABLED__0=x), P3 (loader layer, contract and DTO change for one plugin).
- DECISION FLAGGED FOR REVIEW: P2 vs P1/P3.
- DECISION FLAGGED FOR REVIEW: default lives in code plus .env.template documentation, not in onboarding output.

## Live scenario
API from the worktree (node bin/server.cjs after npm run build), free loopback port, ram persistence, isolated home, env = scratch copy of .env.template plus the real custom provider env loaded into the API process only. Pass when: default shows genui enabled: true; PLUGINS__ENABLED__0=@decaf-ts/harness-files gives genui and files enabled; PLUGINS__DISABLED__0=@decaf-ts/harness-genui gives genui disabled; empty plugin root gives genui absent and boot OK. Prompt sections and tools are proven by genui-plugin-default.test.ts. The planner's own boot attempt was denied by the permission system and was not worked around; if it is denied to you, do not work around it, record it.

## Baseline gates (base dcfa109)
- genui-plugin-boot, genui-plugin-inactive, env-indexed-plugin-boot, env-string-array-indexed: 6/6 pass.
- boot-config, cli commands-behavior, config-redaction, plugin-toggle, plugin-loading-modes: 28/28 pass.
- npx tsc -p tsconfig.json --noEmit: exit 0.
- npx eslint on the 4 source files: clean.
- Full npm run test:integration: not measured; runs once, detached, at the final head.

## Complexity
5: 5 source files plus a new integration test; gen-ui then on in every boot without an explicit list (shared boot code). Reversible with PLUGINS__DISABLED__N.

## Regression test
required: tests/unit/server/boot-config.test.ts (env/CLI path includes gen-ui; PLUGINS__ENABLED__0=other keeps gen-ui; empty template slot yields exactly the defaults; explicit [] gives []) and new tests/integration/server/genui-plugin-default.test.ts (boot with no explicit list activates genui: prompt sections genui:fence and genui:reference, tools render_ui and validate_dsh_ui, GET /plugins enabled; disabled turns it off).

## Files to change
- src/core/config.ts
- src/server/bootstrap.ts
- src/cli/runtime.ts
- src/cli/commands/config.ts
- .env.template
- tests/unit/server/boot-config.test.ts
- tests/integration/server/genui-plugin-default.test.ts
- PARITY.md
- AGENTS.md

## Skills
- workdocs/ai/skills/harness-plugin/SKILL.md
- /home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md
- reviewer: /home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md

## Tokens
- planner: not available

## Completion report

### What was built and why
- `src/core/config.ts`: added `DEFAULT_ENABLED_PLUGINS = ["@decaf-ts/harness-genui"]` and `resolveEnabledPlugins(fromEnv, fromCli, defaults)` returning the de-duplicated, non-empty union `defaults + env + cli`. `plugins.enabled` keeps its `[]` default so env array overrides can never erase the default layer. Updated the `HarnessServerEnvironmentShape` JSDoc with the default/add/disable/explicit-replace rule.
- `src/server/bootstrap.ts`: `mergePluginNames` takes an optional `defaults` list passed to `resolveEnabledPlugins`; the enabled call passes `DEFAULT_ENABLED_PLUGINS`, the disabled call passes no defaults (empty) so disabled gains nothing; the explicit `enabledPlugins` branch is unchanged (`uniqueNames(explicit)`).
- `src/cli/runtime.ts`: `enabledPlugins: options.enabledPlugins ?? resolveEnabledPlugins(envStringArray(env.plugins.enabled))`.
- `src/cli/commands/config.ts`: snapshot `plugins.enabled` reports the resolved list.
- `.env.template`: kept the empty `PLUGINS__ENABLED__0=` slot and documented that defaults are always added and `PLUGINS__DISABLED__N=@decaf-ts/harness-genui` is the opt-out.
- `PARITY.md` gen-ui "Activation posture" and `AGENTS.md` `**Enable:**` document the default layer.
- Tests: regression tests first (`c91a5cb`), then implementation (`54ced56`), docs (`b492b7c`), and the fs-roundtrip fix (`8129157`).

### Data shape
- Resolved allowlist = unique, non-empty `[...DEFAULT_ENABLED_PLUGINS, ...env, ...cli]` on env/CLI paths; explicit `enabledPlugins` replaces everything.
- `plugins.disabled` is still merged without defaults and wins in `PluginLoaderService.activateAll`; undiscovered plugins are ignored, so an unbuilt gen-ui never fails boot.

### Deviations
- Live scenario case 4: `PLUGINS__ROOTS__0=<empty scratch dir>` did NOT hide gen-ui because `src/server/bootstrap.ts` always adds `process.cwd()/node_modules`, `harnessHomePath("plugins")` and the compiled `plugins/*` dirs (for `auto`/`source` mode). The predicate intent (gen-ui not discoverable → absent, boot OK) was proven with an isolated scratch cwd using the worktree `bin/server.cjs`: boot OK, 0 plugins, gen-ui absent. Recorded in `evidence/after-live-scenario.md`.
- The second integration case uses the explicit `disabledPlugins: [GENUI_PLUGIN]` boot option (allowed by the prompt) instead of mutating `PLUGINS__DISABLED__0` after the lib module is loaded.
- The full integration suite exceeded 15 minutes (1103.5 s); it was allowed to finish (198/228 suites already done at the 15-minute mark) to capture the required full-suite result.

### Flagged decisions
- `DECISION FLAGGED FOR REVIEW: tests/integration/server/fs-roundtrip.test.ts` - booted with `pluginRoots: []` and no explicit allowlist; with gen-ui now a default, the gen-ui skill provider emitted an extra `skills/catalog-update` event beyond the test's expected event type sequence. Added `enabledPlugins: []` (the test means "no plugins"). Re-run: 1/1 pass.
- `DECISION FLAGGED FOR REVIEW: tests/integration/server/genui-plugin-default.test.ts` - new test; second case uses `disabledPlugins` option per the prompt's alternative.
- P2 vs P1/P3 and default location remain as the planner flagged.

### Changed files (commits)
- `c91a5cb` DECAF-895 test(plugins): pin gen-ui enabled by default - `tests/unit/server/boot-config.test.ts`, `tests/integration/server/genui-plugin-default.test.ts`
- `54ced56` DECAF-895 feat(plugins): enable gen-ui by default - `src/core/config.ts`, `src/server/bootstrap.ts`, `src/cli/runtime.ts`, `src/cli/commands/config.ts`, `.env.template`
- `b492b7c` DECAF-895 docs(plugins): document gen-ui default activation - `PARITY.md`, `AGENTS.md`
- `8129157` DECAF-895 test(server): keep gen-ui out of the fs round-trip fixture - `tests/integration/server/fs-roundtrip.test.ts`
- Flow folder + `workdocs/ai/artifacts/BUG-21-12-2026-10-full-integration-suite-fails-without-all.md` in the last commit.

### Proofs
Regression tests at `c91a5cb` (failing before implementation), verbatim summary:
```
Expected "command-line plugin lists still apply..." ... ["cli-plugin"] vs ["@decaf-ts/harness-genui", "cli-plugin"]
Expected GET /plugins reports genui enabled by default to be true and received false
Expected fence section registered to be true and received false
Expected render_ui tool registered to be defined and received undefined
Test Suites: 2 failed, 2 total
Tests:       3 failed, 10 passed, 13 total
```

After implementation (`54ced56` + build), scoped gates, verbatim summary:
```
Test Suites: 10 passed, 10 total
Tests:       38 passed, 38 total
```
(scoped list: genui-plugin-boot, genui-plugin-inactive, genui-plugin-default, env-indexed-plugin-boot, env-string-array-indexed, boot-config, cli commands-behavior, config-redaction, plugin-toggle, plugin-loading-modes)
```
npx tsc -p tsconfig.json --noEmit -> TypeScript: No errors found
npx eslint src/core/config.ts src/server/bootstrap.ts src/cli/runtime.ts src/cli/commands/config.ts -> ESLint: No issues found
npx jest tests/integration/server/fs-roundtrip.test.ts -> PASS, Tests: 1 passed, 1 total (after 8129157)
```

Live scenario: see `evidence/after-live-scenario.md` (cases 1, 2, 3, 4b pass; case 4 deviation explained).

Full integration suite (`npm run test:integration`, detached, at head `b492b7c`, log scratch):
```
Test Suites: 28 failed, 10 skipped, 203 passed, 231 of 241 total
Tests:       57 failed, 15 skipped, 701 passed, 773 total
Time:        1103.548 s
```
1 failure caused by this change (`fs-roundtrip`) fixed in `8129157` and re-run passing; 27 failing suites are pre-existing/environmental (unbuilt plugin workspaces in this worktree, provider/frontend/workflow failures) and are filed in `BUG-21-12-2026-10-full-integration-suite-fails-without-all.md`.

### Documented symbols
- `HarnessServerEnvironmentShape` (updated JSDoc in `src/core/config.ts`)
- `DEFAULT_ENABLED_PLUGINS` (new JSDoc)
- `resolveEnabledPlugins` (new JSDoc)

## Tokens
- planner: not available
- implementer: input 297376, output 36749, cache read 10672593, cache write 0, cost_usd ~10.3896 (session-usage.py)
- reviewer: input 282841, output 42476, cache read 6494801, cache write 0, cost_usd ~6.5476 (session-usage.py)
- reviewer: not available

STATUS: DONE

## Review

Reviewer at head `5617341` (base `dcfa109ab7d41a4acef46ecdee16a2b263bd00c8`), worktree
`.claude/worktrees/genui`, read-only on code. Live scenario and gates rerun at the
head; evidence: `evidence/review-head-live-scenario.md`,
`evidence/review-head-gates.md`. Skills loaded: `harness-plugin`, `code-reviewer`,
`typescript` (none carries a "Reviewer focus" section in its file).

### Verdict

APPROVED

### Refusing findings

None. The live scenario passes (case 4 deviation documented below with its
replacement proof 4b), all head gates pass, the regression tests exist, precede the
code and pass at the head, and the code matches the named data shape and `## Decision`
(P2).

### What was verified at the head

- **Decision and data shape**: `DEFAULT_ENABLED_PLUGINS = ["@decaf-ts/harness-genui"]`
  and `resolveEnabledPlugins` live in `src/core/config.ts`; `plugins.enabled` default
  stays `[]`; `mergePluginNames` uses the resolver for the enabled branch with the
  defaults and without defaults for the disabled branch; the explicit `enabledPlugins`
  branch is unchanged. All three readers call the resolver (`src/server/bootstrap.ts`,
  `src/cli/runtime.ts`, `src/cli/commands/config.ts`); no other `env.plugins.enabled`
  reader exists under `src/`. Explicit `enabledPlugins: []` still yields no plugins
  (`genui-plugin-boot`/`genui-plugin-inactive` pass, unit STEP 11).
- **Gates**: `npx tsc -p tsconfig.json --noEmit` exit 0; scoped eslint no issues; related
  unit 5 suites / 30 tests pass; scoped integration + unit 5 suites / 8 tests pass
  (including `genui-plugin-default`); `fs-roundtrip` 1/1 pass after `8129157`.
- **Regression test**: `c91a5cb` (parent = base) touches only the two test files; the
  resolver symbols are absent from `src/core/config.ts` at that commit, so the new
  expectations fail there (implementer's verbatim failure summary in this report) and
  pass at the head.
- **Live scenario**: cases 1 (default -> genui `enabled: true`), 2
  (`PLUGINS__ENABLED__0=@decaf-ts/harness-files` -> genui and files `enabled: true`),
  3 (`PLUGINS__DISABLED__0=@decaf-ts/harness-genui` -> genui `enabled: false`, boot OK)
  pass; case 4b (isolated cwd, genui not discoverable) boots OK with `plugins=[]`;
  optional case 5 real-model turn (`custom`/`pdm`) completed `turn/end` with a `dsh-ui`
  fenced block (254 chars). No secret value printed or written; all launched processes
  stopped by PID.
- **Docs and flags**: `.env.template` comments state the default/add/disable rule;
  `PARITY.md` gen-ui activation posture and `AGENTS.md` Enable bullet updated; touched
  symbol JSDoc (`HarnessServerEnvironmentShape`, `DEFAULT_ENABLED_PLUGINS`,
  `resolveEnabledPlugins`) matches the behavior. `fs-roundtrip.test.ts` opt-out
  (`enabledPlugins: []`) is flagged in the implementer report.
- **Delivery hygiene**: no sensitive data in the diff; no `upstream/deepseek` reference
  under `src/`; `git diff --check` clean; no screenshot committed. The working-tree
  modification `src/frontend/src/environments/environment.ts` is the generated
  `patch-env` output (pre-existing, not in any delivery commit).
- **Full integration**: implementer's detached run at `b492b7c` recorded 28
  failed / 203 passed suites; the one change-caused failure (`fs-roundtrip`) was fixed
  in `8129157` and passes at the head. Two sampled failing suites at the head fail for
  the unbuilt-plugin environment recorded in `BUG-21-12-2026-10`, not for the default
  layer (see `evidence/review-head-gates.md`).

### Notes (non-refusing)

- **Case 4 predicate**: `PLUGINS__ROOTS__0=<empty dir>` from the worktree cwd keeps
  genui enabled because bootstrap always adds `process.cwd()/node_modules`, the
  harness home plugins dir and compiled `plugins/*` dirs (pre-existing discovery
  behavior, not touched by this change). The predicate intent (not discoverable ->
  absent, boot OK) is proven by case 4b (`plugins=[]`, 200).
- **CLI `harness serve --enable-plugin`**: with `--enable-plugin
  @decaf-ts/harness-files` the boot yields files enabled and genui disabled, because
  the CLI maps that flag to the explicit `enabledPlugins` boot option, which `##
  Decision` defines as replacing the whole allowlist (unlike `PLUGINS__ENABLED__N`,
  which adds). Consistent with the Decision, but the flag help says "allowlist an
  installed plugin"; if additive semantics is wanted there, it needs a new decision
  or ticket.
- **`after-live-scenario.md` env note**: it records only `DECAF_FOR_ANGULAR_DIR` in the
  main `.env.local`; a key-name-only check (`cut -d= -f1`) shows the provider keys are
  present too (as `export ...` lines, which that grep pattern skips). No value was
  printed or written; cases 1-3 do not use the provider and the reviewer's case 5
  used the real provider successfully.
- **Test provider**: `genui-plugin-default.test.ts` sets `HARNESS__LLM__PROVIDER=mock`,
  following the existing automated-test pattern (the real-model rule applies to the
  live scenario, which passed in case 5).

Documentation fixes: none.

VERDICT: APPROVED

STATUS: DONE
