# VERDICT — BUG-21-12-2026-15 remove internal router host and stray root screenshot

**Verdict:** APPROVED

- Base commit: `9b9020824e161469fdb0394b0bed188a0f2abe9a`
- Head under review: `b54fec2e1221b0c637a768558282d50ddc97d942` (task commits `73675e1`, `b54fec2`; uncommitted `REPORT.md` metadata update noted below)
- Branch: `task/f49ca29c`

## Refusing findings

None.

## Reviewer steps

1. **Head reproduction rerun.** Derived the internal host at runtime from base `README.md:644`
   without printing it. Results saved under `evidence/review-head-*`:
   - `review-head-host-stray.log`: `matches=0` (tracked + untracked, excluding `upstream/`),
     binary-inclusive search empty, `stray screenshot:absent`, `graphify-out:absent`,
     `.codegraph:absent`.
   - `review-head-replacement.log` / `review-head-replacement-counts.log`: 13 occurrences of
     `router.example.com/v1` across the 7 files (`README.md` 3, `workdocs/5-HowToUse.md` 3,
     `workdocs/user-guide/user-guide.md` 1, `plugins/providers/tests/unit/providers-service.test.ts`
     2, `src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.spec.ts`
     2, `tests/e2e/saa-4622-first-open-flow.e2e.ts` 1,
     `tests/integration/core/providers/provider-credential-onboarding.test.ts` 1); no
     `router.example.com` occurrence lacks the `/v1` suffix; no other occurrence of the old
     hostname was found in the working tree outside `.git/`, `upstream/` and `node_modules/`.
2. **Regression test.** `## Regression test` says `not needed`. No run proves the reason false:
   the diff changes only doc/test URL literals and deletes an unreferenced binary; no runtime
   source, configuration default or public contract changed; affected unit and integration
   tests pass at the head.
3. **Fix matches `## Decision` and evidence.** All 13 old-host occurrences in the 7 files are
   replaced with `https://router.example.com/v1`; `settings-imenu-1440.png` is deleted
   (94800 -> 0 bytes in `b54fec2`); no new file adds the old hostname; history untouched.
4. **Sensitive-data scan of the diff.** Added lines contain 0 occurrences of the old hostname
   and no credential, token, key, password, connection string, IP or infrastructure detail.
   The old hostname appears only on removed (`-`) lines of `b54fec2` and in pre-existing
   history, which the owner acknowledged and excluded from this task (history rewrite out of
   scope). All evidence files (before, after and reviewer logs) contain 0 occurrences.

## Gates rerun at head (`evidence/review-head-gates.log`)

| Gate | Result |
| --- | --- |
| Unit test `plugins/providers/tests/unit/providers-service.test.ts` | 1 suite, 41 passed, exit 0 |
| Integration test `tests/integration/core/providers/provider-credential-onboarding.test.ts` | 1 suite, 4 passed, exit 0 |
| Root typecheck `npx tsc -p tsconfig.json --noEmit` | exit 0, no errors |
| Root lint `npm run lint` | exit 0, 0 errors, 1 pre-existing warning (`src/ui/gen-ui/schedule-data.ts:1:1`) |
| Frontend typecheck | not run: pre-existing baseline failure (`tsconfig.app.json(4,3): error TS5103`) |
| UI component spec | not run: pre-existing baseline failure (`Missing "./standalone" specifier in "@ionic/angular"`; TICKET-20-12-2026-04) |
| E2E spec | not run: requires built client and Playwright webServer stack (baseline limitation) |

## Quality gate scripts (`evidence/review-head-quality-report.md`, `review-head-pr-analysis.json`)

`pr_analyzer.py` + `code_quality_checker.py` + `review_report_generator.py` report score
0/100 / BLOCK driven entirely by structural heuristics (61 aggregate smells: long functions,
god class and import count in the pre-existing test/spec files, whose only changed lines are
string literals) plus one `analyzer_disable` medium hit that is a false match on `REPORT.md`
quoting the pre-existing lint warning. Per the reviewer rules this is supporting evidence and
a note, not a refusing finding; the manual sensitive-data scan and head proof found nothing.

## Notes

- The implementer left `REPORT.md` modified in the working tree (adds the committed SHA and
  `COMMITTED:` line replacing `PENDING_SHA`); metadata only, not part of the code change.
- `workdocs/ai/project/.codebase-scan.txt:107` still mentions the deleted screenshot path as
  a historical worktree entry; no live reference exists (`git grep settings-imenu` finds only
  task/evidence/artifact prose). Out of task scope.
- `.gitignore` ignores `**/*.log`, so the `review-head-*.log` evidence files exist on disk
  under `evidence/` but are untracked; `review-head-quality-report.md` and
  `review-head-pr-analysis.json` are untracked. `VERDICT.md` is untracked.
- The bug artifact remains in `workdocs/ai/artifacts/`; its note says the team-mode
  orchestrator moves it to `.history/` after reviewer approval.

## Documentation

- DOC FIXED: none (no doc comment, README or markdown line was made stale by the change; the
  changed URL literals are consistent with the surrounding prose).
- Documented symbols changed: none (the diff touches no public symbol or doc comment).

## Tokens

- reviewer: input=412175 output=23530 cache_read=3343243 cache_write=0 cost_usd=not available (session-usage.py)

STATUS: DONE
