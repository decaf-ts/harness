**Base commit:** 3bc3ed0547fd702b1c3372ca1af264c663e2f273

## Route
Ticket route, one file. Source: workdocs/ai/artifacts/TICKET-21-12-2026-10-global-input-size-override-in-the-harnes.md.

## Playbook: small-fix

## Decision
Owner's CSS appended to src/frontend/src/global.scss (consumer global sheet, no @layer), with a comment saying it overrides the global input size. Commits 595350f (style) and 6fcb3a7 (ticket, evidence).

## Files to change
- src/frontend/src/global.scss

## Proof
Computed styles in real Chromium on /settings (evidence/computed-before.json, computed-after.json, measure.mjs). Inputs: height 44px to 36px, font-size 14px both. ion-select.dcf-select (probe element appended to the page, no screen renders one): min-height 42px to 36px, padding 0.625rem to 0.375rem, box 44px to 38px.

## Gates
Dev build ok. No TypeScript changed. npm run lint crashes at base (BUG-20-12-2026-02).

## Complexity
1.

## Regression test
not needed: stylesheet only; the browser measurement is the check.

## Flagged
- DECISION FLAGGED FOR REVIEW: small-fix for a styling ticket instead of feature with an implementer.
- DECISION FLAGGED FOR REVIEW: hand-written selectors in global.scss against decaf-angular-styling rules; the owner's request wins.
- DECISION FLAGGED FOR REVIEW: select rule proven on a probe element, not a real screen.

## Tokens
- planner: not available

## Review

Reviewer at head `6fcb3a7` (base `3bc3ed0547fd702b1c3372ca1af264c663e2f273`), worktree
`.claude/worktrees/genui` (`task/genui-2f58d598`), branch read-only on code. Reviewed both planner
commits (`595350f` style, `6fcb3a7` ticket/evidence) and the uncommitted tree under the task paths.
`src/frontend/src/environments/environment.ts` is the pre-existing generated uncommitted change,
outside the task: untouched, and absent from both commits.

Skills loaded: `decaf-angular-consumer`, `decaf-angular-styling` (repo-local), `code-reviewer`
(global, with `rules/universal.md` and `languages/typescript.md`).

### Verdict

APPROVED

### Refusing findings

None.

### What was verified at the head

- **Named proof rerun** at head, real Chromium against the running app: `ng serve` on
  `127.0.0.1:4291` (dev build "Application bundle generation complete" [9.093 s], "Watch mode
  enabled") and an isolated backend on `127.0.0.1:3095`
  (`HARNESS__LLM__PROVIDER=custom`, fs adapter, scratch persistence root, CORS
  `http://127.0.0.1:4291`); both free before start and stopped by PID tree after the run
  (ports `4291`/`3095` free again). `evidence/measure.mjs` output
  (`evidence/reviewer-computed-head.json`) is byte-identical to `evidence/computed-after.json`:
  all three `ngx-decaf-input input` fields `height: 36px`, `font-size: 14px`, rect 36;
  `ion-select.dcf-select` probe `ionSelectDefined: true`, `min-height: 36px`,
  `--padding-top`/`--padding-bottom: 0.375rem`, rect 38px. Matches the expected head state.
  Gates log: `evidence/reviewer-gates.log`.
- **Diff scope** (`git diff --name-status 3bc3ed0 HEAD`): `595350f` changes only
  `src/frontend/src/global.scss` (appended block, outside any `@layer`, `global.scss` already
  registered in `src/frontend/angular.json` `styles`); `6fcb3a7` adds the ticket artifact and the
  three evidence files. Nothing unrelated; no library/`node_modules` file. Owner selectors and
  values are verbatim (`ngx-decaf-input input { height: 2.25rem; font-size: 0.875rem; }`,
  `ion-select.dcf-select { min-height: 2.25rem; --padding-top: 0.375rem; --padding-bottom:
  0.375rem; }`); comment states it overrides the global size of the inputs. No hex/rgb,
  `prefers-color-scheme`, secrets or screenshots in the diff. No TypeScript changed; `npm run
  lint` crash at base is the recorded `BUG-20-12-2026-02` (file present).
- **Small-fix count**: 1 source file (limit 4), no one-way door; the other 4 paths are workdocs
  flow artifacts. `## Regression test: not needed` reason holds per the flow (global stylesheet
  only; the browser measurement is the check).
- **Commits**: exactly two under `DECAF-895`, no AI attribution lines.

### Notes (non-refusing)

- The comment says the controls "render as 36px controls app-wide"; for the select trigger that is
  `min-height: 36px`, box measured 38px (already documented in `## Proof` and the dispatch notes).
- The ticket remains in `workdocs/ai/artifacts/`; per its own note the orchestrator moves it to
  `.history/` in the closing commit after this approval.
- The three flagged decisions are accepted as dispatched: small-fix route, owner CSS overrides
  the `decaf-angular-styling` placement rules, select rule proved by live probe.
- `evidence/measure.mjs` hardcodes the worktree playwright path and the ports; it is review
  evidence, not product code, and was run as committed.

VERDICT: APPROVED
