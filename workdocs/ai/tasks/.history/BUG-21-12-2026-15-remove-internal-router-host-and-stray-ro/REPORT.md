# REPORT — BUG-21-12-2026-15 remove internal router host and stray root screenshot

**Base commit:** 9b9020824e161469fdb0394b0bed188a0f2abe9a

**Artifact:** `workdocs/ai/artifacts/BUG-21-12-2026-15-remove-internal-router-host-and-stray-ro.md`

## Playbook: bug-fix

Classification: bug route (`BUG-*.md`, rule 3) — a tracked internal router hostname is
published in the public repository and a stray screenshot is tracked at the root; the cause
is evident from the tracked tree. `small-fix` does not apply because the change touches 8
files (limit 4), so the `bug-fix` playbook applies with an implementer and reviewer. Work
runs sequentially, one batch, in this worktree on branch `task/f49ca29c`. No UI task, so
`prompt-frontend.md` does not apply.

## Hypotheses

- **H1 — hard-coded literal in onboarding docs and tests (kept, confirmed).** `git blame`
  traces the occurrences to first-open/provider-onboarding commits (`b901f831`,
  `58db35df`) where a concrete internal router base URL was written into README, how-to and
  user-guide docs, plugin/unit/integration/e2e fixtures instead of a neutral placeholder.
  The surviving mechanism is authored static text; no runtime code generates it.
- **H2 — generated or derived copies outside the tracked text files (dropped).** There is
  no `graphify-out/` or `.codegraph/` directory in the worktree; binary-inclusive search
  (`git grep -a`) matches only the same 7 tracked text files and no i18n/generated file.
- **H3 — stray screenshot is a referenced build/test asset (dropped) for keeping; root
  insertion confirmed.** `settings-imenu-1440.png` is tracked at the repository root from
  `46d50b7b update`; no source, test or build path references it. Only a historical scan
  note in `workdocs/ai/project/.codebase-scan.txt:107` mentions an old worktree path for the
  filename. It is stray and should be deleted.

## Decision

Named layer: the static literals in the 7 documentation/test files and the tracked root
asset itself. Replace the internal host with the neutral placeholder `router.example.com`
at all 13 occurrences, preserving the `/v1` path, and delete `settings-imenu-1440.png`. No
runtime code, configuration default, provider id (`pdm.ai`) or generated file is changed;
history rewrite is out of scope. One obvious shape (the owner request names the neutral
placeholder); no proposals subagent used. No one-way door.

Do not write the old hostname into new commits, reports, evidence or prompts (the repository
is public). Derive it at runtime from base `README.md:644` for the proof commands in
`evidence/REPRO.md`.

## Files to change

- README.md
- workdocs/5-HowToUse.md
- workdocs/user-guide/user-guide.md
- plugins/providers/tests/unit/providers-service.test.ts
- src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.spec.ts
- tests/e2e/saa-4622-first-open-flow.e2e.ts
- tests/integration/core/providers/provider-credential-onboarding.test.ts
- settings-imenu-1440.png

## Baseline gates (recorded at base 9b90208, before edits)

| Gate | Command | Base result |
| --- | --- | --- |
| Reproduction (tracked tree) | `INTERNAL_HOST=$(git show "$BASE:README.md" \| sed -n '644p' \| sed -E 's#.*https://([^/`"]+).*#\1#'); git grep --untracked -n -I -F -e "$INTERNAL_HOST" -- ':!upstream' \| wc -l` | 13 matches across 7 files; screenshot tracked at root (`before-host-grep.log`, `before-host-files.log`, `before-stray-file.log`) |
| Unit test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest plugins/providers/tests/unit/providers-service.test.ts --runInBand` | 41 passed, 1 suite (4.1 s) |
| Integration test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/core/providers/provider-credential-onboarding.test.ts --runInBand` | 4 passed, 1 suite (3.9 s) |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0, no errors |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 2, pre-existing: `tsconfig.app.json(4,3): error TS5103: Invalid value for '--ignoreDeprecations'.` |
| Root lint | `npm run lint` | exit 0, 0 errors, 1 pre-existing warning (`src/ui/gen-ui/schedule-data.ts:1:1` unused eslint-disable directive) |
| UI component spec | `npx vitest run --config src/frontend/src/vitest.config.ts src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.spec.ts` | pre-existing baseline failure: `Error: Missing "./standalone" specifier in "@ionic/angular" package`; `src/ui` specs are not run by the frontend runner (TICKET-20-12-2026-04) |
| E2E spec (touched file) | `tests/e2e/playwright.saa-4622-first-open.config.ts` | not run at baseline: requires a built client (`dist/client/browser` absent in this worktree) plus the Playwright webServer stack; the change only updates an expected literal |

Do not run the full suite; the gates above are the scoped baseline.

## Regression test

not needed: the change only replaces a literal hostname with a neutral placeholder in
documentation and test fixtures and deletes an unreferenced screenshot; no runtime source,
public contract or one-way door changes. The proof is the runtime-derived redacted grep
returning zero matches and the stray file absent (`evidence/REPRO.md`), which also avoids
persisting the old hostname in a new test.

## Complexity

3/10 — 8 files touched, but 7 are documentation/test literal replacements and 1 is deletion
of an unreferenced tracked screenshot; no runtime code, no one-way door, low regression
risk; the main risk is missing one occurrence or re-publishing the old hostname in new
commits or evidence.

## Tokens

- planner: input=756955 output=48270 cache_read=5072366 cache_write=0 cost_usd=~10.51 (session-usage.py)
- implementer: input=558556 output=8551 cache_read=1374081 cache_write=0 cost_usd=~4.79 (session-usage.py)

## Implementation

Replaced the 13 occurrences of the internal router host with the neutral
placeholder `router.example.com` (preserving `/v1`) across the 7 tracked text files
listed under `## Files to change`, using a runtime-derived literal substitution so
the old hostname is not written into any new file. Removed the stray tracked
screenshot `settings-imenu-1440.png` with `git rm`. No runtime code, configuration
default, provider id (`pdm.ai`) or history was touched. No documentation comments
needed updating (only URL literals inside prose, code snippets and test fixtures
changed; no public symbol's doc comment changed).

### Deviations and flagged decisions

- None from the planner's decision. No files outside `## Files to change` were
  changed. No decision flagged for review.

### Proof (REPRO.md, before and after)

Before (`evidence/before-host-grep.log`, redacted):

```text
README.md:644:`https://<redacted: internal host>/v1`). The form accepts a raw `apiKey` once; the
README.md:1749:`https://<redacted: internal host>/v1`. Use a model id exposed by that router for
README.md:1764:    "baseUrl": "https://<redacted: internal host>/v1",
plugins/providers/tests/unit/providers-service.test.ts:162:        baseUrl: "https://<redacted: internal host>/v1",
plugins/providers/tests/unit/providers-service.test.ts:168:    expect(created.baseUrl).toBe("https://<redacted: internal host>/v1");
src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.spec.ts:419:      component.formBaseUrl.set('https://<redacted: internal host>/v1');
src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.spec.ts:475:        baseUrl: 'https://<redacted: internal host>/v1',
tests/e2e/saa-4622-first-open-flow.e2e.ts:599:    await expect(baseUrlInput).toHaveValue("https://<redacted: internal host>/v1");
tests/integration/core/providers/provider-credential-onboarding.test.ts:21:const BASE_URL = "https://<redacted: internal host>/v1";
workdocs/5-HowToUse.md:538:`https://<redacted: internal host>/v1`). The form accepts a raw `apiKey` once; the
workdocs/5-HowToUse.md:1642:`https://<redacted: internal host>/v1`. Use a model id exposed by that router for
workdocs/5-HowToUse.md:1657:    "baseUrl": "https://<redacted: internal host>/v1",
workdocs/user-guide/user-guide.md:133:   base URL `https://<redacted: internal host>/v1`; paste the provider's API key
```

Before stray check (`evidence/before-stray-file.log`):

```text
-rw-rw-r-- 1 demerson demerson 94800 dez 21 10:02 settings-imenu-1440.png
settings-imenu-1440.png
```

After (`evidence/after-host-grep.log`, redacted):

```text
matches=0
binary-inclusive files:
```

After (`evidence/after-stray-file.log`):

```text
stray screenshot:absent
graphify-out:absent
.codegraph:absent
```

### Gates (after fix)

| Gate | Command | Result |
| --- | --- | --- |
| Unit test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest plugins/providers/tests/unit/providers-service.test.ts --runInBand` | pass: 1 suite, 41 passed (EXIT 0) |
| Integration test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/core/providers/provider-credential-onboarding.test.ts --runInBand` | pass: 1 suite, 4 passed (EXIT 0) |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0, no errors |
| Root lint | `npm run lint` | exit 0, 0 errors, same pre-existing warning `src/ui/gen-ui/schedule-data.ts:1:1` |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | not run: pre-existing baseline failure recorded above |
| UI component spec | `npx vitest --config src/frontend/src/vitest.config.ts ...component.spec.ts` | not run: pre-existing baseline failure recorded above |
| E2E spec | `tests/e2e/playwright.saa-4622-first-open.config.ts` | not run: requires built client and webServer stack (baseline limitation); only an expected literal changed |

Full suite not run (not required for this scoped literal/deletion change).

### Changed files

- `README.md` — 3 host literals replaced with `router.example.com`
- `workdocs/5-HowToUse.md` — 3 host literals replaced
- `workdocs/user-guide/user-guide.md` — 1 host literal replaced
- `plugins/providers/tests/unit/providers-service.test.ts` — 2 host literals replaced
- `src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.spec.ts` — 2 host literals replaced
- `tests/e2e/saa-4622-first-open-flow.e2e.ts` — 1 host literal replaced
- `tests/integration/core/providers/provider-credential-onboarding.test.ts` — 1 host literal replaced
- `settings-imenu-1440.png` — deleted from working tree and git index
- `workdocs/ai/tasks/BUG-21-12-2026-15-remove-internal-router-host-and-stray-ro/REPORT.md` — implementation report
- `workdocs/ai/tasks/BUG-21-12-2026-15-remove-internal-router-host-and-stray-ro/evidence/after-host-grep.log` — new post-fix proof
- `workdocs/ai/tasks/BUG-21-12-2026-15-remove-internal-router-host-and-stray-ro/evidence/after-stray-file.log` — new post-fix proof

### Commits

- `b54fec2e1221b0c637a768558282d50ddc97d942` — DECAF-895 fix(docs): replace internal router host and remove stray screenshot

STATUS: DONE
COMMITTED: b54fec2e1221b0c637a768558282d50ddc97d942
