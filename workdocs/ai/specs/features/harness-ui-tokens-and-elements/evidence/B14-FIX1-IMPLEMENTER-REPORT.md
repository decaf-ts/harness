# B14 fix round 1 — implementer report

Task: `working/harness-ui-b13-b14-fix1.md` (page id `01a28c83-85a0-7db1-8426-a656ef94df37`,
`truncated: false`, 1,932 chars), read with `memory_read_page`; followed
`working/harness-ui-b15-fix1.md` -> `working/harness-ui-b10-fix1.md` -> `working/harness-ui-b8-fix1.md`
-> `working/harness-ui-b7-fix1.md` -> `working/harness-ui-b3-fix1.md` and
`working/harness-ui-parallel-rules.md` with the B13/B14 substitutions.

Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`, head at start `b1cb971`
(`DECAF-895 refactor(ui-harness): batch B16 decaf standards`). Reviewer report:
`evidence/B14-REVIEWER-REPORT.md` (CHANGES REQUESTED, blocking F1-F3). All three fixed.
B13 blockers are in `evidence/B13-FIX1-IMPLEMENTER-REPORT.md` and the first commit.

## B14-F1 — AA contrast `dark:...primary-400` pairs

Replaced every `primary-400` occurrence in the B14 folders with the AA-safe `primary-300`
step (`#868686`):

- `chat-header/theme.ts:26` `dark:bg-primary-400 dark:text-gray-950` ->
  `dark:bg-primary-300 dark:text-gray-950` (**5.53** normal text on `#030712`, PASS;
  old `#5a5a5a` was 2.92 FAIL).
- `chat-history-item/theme.ts:33` `dark:border-primary-400` -> `dark:border-primary-300`
  (**4.87** UI on `#101828`, PASS; old 2.57 FAIL).
- `chat-greeting/theme.ts:44` `dark:border-primary-400 ... dark:text-primary-400` ->
  `dark:border-primary-300 ... dark:text-primary-300` (**4.87** UI on `#101828`;
  **4.83** icon text on `#121927`; old 2.57/2.55 FAIL).
- `chat-attachment-input/theme.ts:18` `dark:focus-visible:outline-primary-400` ->
  `dark:focus-visible:outline-primary-300` (**4.87** UI on `#101828`, PASS; old 2.57 FAIL).
  Also stepped the pre-existing low-alpha trigger ring `dark:focus-visible:ring-primary-400/30`
  -> `ring-primary-300/30` so the `primary-400` grep is clean; the low-alpha focus-ring pattern
  remains a reviewer-noted pre-existing visual item.
- `chat-code-block/theme.ts:55,56` `focus-visible:outline-primary-400` ->
  `focus-visible:outline-primary-300` for the copy button/pre on `neutral-900`/`neutral-950`
  (**4.92** UI on `#171717`, **5.44** UI on `#0a0a0a`, PASS; old 2.60/2.87 FAIL). This B14
  folder was named by the B13-F1 reviewer; fixed in this B14 commit.

`grep -rn 'primary-400'` over all 16 B13+B14 folders returns no matches. Corrected the
incorrect contrast claims in `evidence/B14-IMPLEMENTER-REPORT.md` (and
`evidence/B13-IMPLEMENTER-REPORT.md` in the B13 commit). `b14-standards.test.ts` now fails if
any B14 theme contains `primary-400` or if the replacements/root positioning regress.

## B14-F2 — `chat-history` spec queries non-existent `[data-active="true"]`

`src/ui/agent/components/chat-history/chat-history.component.spec.ts:244` now queries
`ngx-decaf-chat-history-item [data-state="active"]` and asserts exactly 1 match, the active row
has `[data-state="active"]`, and the inactive row does not. Also updated the stale
`chat-history-item.component.spec.ts:212` spec title to name the active state (non-blocking note).

## B14-F3 — dropped authored `relative` in `chat-attachment-input` root theme

Restored `root: 'dcf-chat-attachment-input relative inline-flex items-center gap-2'` in
`src/ui/agent/components/chat-attachment-input/theme.ts:15` so the `sr-only absolute` file input
keeps its positioned containing block; the legacy `chat-attachment-input` hook stays removed.

## Mutation proofs

Component specs under `src/ui` are not executable in this repo config (targeted
`ng test --include=...` reports `No tests found`; same accepted environment note as B15 round
2). Each rewritten assertion was proven by mutating the file in place, running the rewritten
assertion expressions in a throwaway node/jsdom harness, and restoring with SHA-256 verified:

| Mutation | Rewritten assertion result |
| --- | --- |
| chat-history `data-state="active"` -> `"default"` | FAIL `matches=0 (expected 1)` |
| chat-history baseline row active | PASS scoped `[data-state="active"]` matches exactly 1 |
| chat-attachment-input root drops `relative` | FAIL B14 standards spec (see below) |
| chat-header `dark:bg-primary-300` -> `primary-400` | FAIL B14 standards spec |
| chat-history-item `dark:border-primary-300` -> `primary-400` | FAIL B14 standards spec |
| chat-greeting `primary-300` -> `primary-400` | FAIL B14 standards spec |
| chat-attachment-input outline `primary-300` -> `primary-400` | FAIL B14 standards spec |
| chat-code-block outline `primary-300` -> `primary-400` | FAIL B14 standards spec |

Each standards mutation was run with `./node_modules/.bin/jest --testPathPatterns=tests/unit/frontend/harness-ui/b14-standards --runInBand`
and produced `1 failed, 7 passed, 8 total`; every file was restored and hash-checked.

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b13-standards|b14-standards)" --runInBand --verbose` -> `Test Suites: 2 passed, 2 total; Tests: 16 passed, 16 total`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 15 passed, 16 total; Tests: 2 failed, 154 passed, 156 total`; only accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD_EXIT=1`, 43 `ERROR` blocks outside B13/B14; grep for the 16 B13/B14 folder paths -> 0 matches.
- `./node_modules/.bin/eslint` on changed TS files -> only pre-existing findings (`EVENTS_URL`, `iconNames`).
- `git diff --check` -> `CHK:0`.
- Visual verification: `not visually verified` (shared build environment unchanged; dev server 4210 untouched).

## Files changed (B14)

- `src/ui/agent/components/chat-attachment-input/theme.ts`
- `src/ui/agent/components/chat-code-block/theme.ts`
- `src/ui/agent/components/chat-greeting/theme.ts`
- `src/ui/agent/components/chat-header/theme.ts`
- `src/ui/agent/components/chat-history-item/chat-history-item.component.spec.ts`
- `src/ui/agent/components/chat-history-item/theme.ts`
- `src/ui/agent/components/chat-history/chat-history.component.spec.ts`
- `tests/unit/frontend/harness-ui/b14-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B14-IMPLEMENTER-REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B14-FIX1-IMPLEMENTER-REPORT.md` (new)

Commit: exact-pathspec method (`git add --pathspec-from-file`, then
`git commit -m "DECAF-895 fix(ui-harness): batch B14 review round 1" --only --pathspec-from-file`),
only the paths above.

### Tokens

- implementer B14 fix round 1: input: not available, output: not available (harness exposes no
  token usage).

STATUS: DONE
