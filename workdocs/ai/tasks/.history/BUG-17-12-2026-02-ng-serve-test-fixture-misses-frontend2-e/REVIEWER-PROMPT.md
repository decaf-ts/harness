# REVIEWER-PROMPT — BUG-17-12-2026-02 ng-serve test fixture misses frontend2 environments directory

Role: reviewer of an orchestrated delivery (bug/ticket route, `small-fix` playbook).

- Repository: `/home/demerson/development/pdm/decaf/harness`, branch `refactoring`, work in place.
- Base commit: `73fe02d` (HEAD when the planner started; the parallel planner's unrelated commit `91335c8` for BUG-17-12-2026-03 landed afterward on the same branch).
- Source artifact: `workdocs/ai/artifacts/BUG-17-12-2026-02-ng-serve-test-fixture-misses-frontend2-e.md`.
- Flow folder: `workdocs/ai/tasks/BUG-17-12-2026-02-ng-serve-test-fixture-misses-frontend2-e/`.

## What to read first

1. `workdocs/ai/tasks/BUG-17-12-2026-02-ng-serve-test-fixture-misses-frontend2-e/REPORT.md` — the planner's sections (`## Playbook: small-fix`, `## Decision`, baseline gates, `## Resolution`, flagged decisions) and its `## Tokens`.
2. The whole task diff: `git diff 73fe02d..HEAD` plus anything uncommitted (`git status --porcelain`, `git diff`). The parallel BUG-17-12-2026-03 commit `91335c8` touches `tests/unit/structure/*` and its own task folder; it is not part of this task's diff. Never the report alone and never `git diff` alone.
3. The source artifact above.
4. Evidence in `evidence/`: `before-ng-serve.log`, `before-patch-env.log`, `after-ng-serve.log`, `after-patch-env.log`, `lint-before.log`, `lint.log`.

## Task summary

`bin/patch-env.mjs` writes `src/{frontend,frontend2}/src/environments/environment.ts`. The isolated temp-project fixtures in `tests/unit/bin/ng-serve.test.ts` (`prepareProject`) and `tests/unit/bin/patch-env.test.ts` (`prepareProject`) created only `src/frontend/src/environments`, so `writeFileSync` threw `ENOENT` for `frontend2` and both suites failed at the base. The fix creates both output directories in each fixture; production `bin/patch-env.mjs` and `bin/ng-serve.mjs` are unchanged.

## Reviewer steps (playbook `small-fix`, copied as written)

1. Run the named proof (test, command or `REPRO.md`) at the head yourself, once; a broken state still present is a blocking finding with that output.
2. Count the changed files against the base: more than 4, or a one-way door present → blocking finding "not a small-fix", back to the planner.
3. The diff touches only the named layer and nothing unrelated. A new test whose expected value is recomputed the way the code computes it (it can never disagree with the code) is a blocking finding.
4. Then the flow's review: `code-reviewer`, the gates of the flow's "Gates" section, the blocking rule of the session contract.

## Named proof and evidence paths

- Proof commands (run once at the head):

  ```
  NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/ng-serve.test.ts"
  NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/patch-env.test.ts"
  ```

  Expected: 19 passed / 19 total (ng-serve) and 6 passed / 6 total (patch-env). Save any run
  output you produce under `evidence/` (for example `review-head-ng-serve.log`,
  `review-head-patch-env.log`).
- Baseline logs: `evidence/before-ng-serve.log` (18 passed, 1 failed),
  `evidence/before-patch-env.log` (1 passed, 5 failed); after logs:
  `evidence/after-ng-serve.log`, `evidence/after-patch-env.log`.
- Scoped lint: `npx eslint tests/unit/bin/ng-serve.test.ts tests/unit/bin/patch-env.test.ts --no-warn-ignored` (expected exit 0; log at `evidence/lint.log`).

## Baseline gates (recorded by the planner at base `73fe02d`)

| Gate | Command | Base result | Time |
| --- | --- | --- | --- |
| Unit test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/ng-serve.test.ts"` | 18 passed, 1 failed (`feeds a moved API port to the frontend patch`, this bug) | 23.5 s |
| Unit test (sibling fixture, same cause) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/patch-env.test.ts"` | 1 passed, 5 failed (same `ENOENT` on `frontend2`) | 0.7 s |
| Lint (scoped) | `npx eslint tests/unit/bin/ng-serve.test.ts tests/unit/bin/patch-env.test.ts --no-warn-ignored` | exit 0 | <1 s |
| Typecheck | `npx tsc -p tsconfig.json --noEmit` | not applicable: `tsconfig.json` includes `src` only; the test TS is compiled by ts-jest in the jest runs | — |

Do not run the full suite; the gates above are the scoped baseline.

## Blocking rule (session contract, "Reviewer verdict rules", as written)

- **A finding blocks only with proof at the head.** `CHANGES REQUESTED` needs, for each blocking finding, the command the reviewer ran at the head under review, the output it printed and the output the task requires — a failing test, a repro step, a gate, a probe, or a doc line the change made wrong. Hold only for a failing run at this head or a bug a user would hit.
- A finding without a run proof is a **note**: reported, never blocking.
- A problem the base already has blocks only when the change copies it or newly reaches it; otherwise it becomes a `BUG-*.md`/`TICKET-*.md` out-of-scope finding (flow, "Findings outside the task's scope") and the review goes on.
- A proof that the planner's `## Decision` was wrong goes back to the planner for a new decision, not to the implementer.
- Blocking findings go back to the same implementer; the same reviewer then checks only the incremental diff. At most 3 fix-and-re-review rounds, then stop and ask the owner.
- Technical drift that is sound → record it in the reviewer's report, no fix.
- Product misalignment or major drift → stop and ask the owner.
- The review runs on each task's delivery, not once at the end. A delegate's "done" never counts as verification.

## Skills

Repository skill folders first: `workdocs/ai/skills/` was checked — it contains Angular
client and `harness-plugin` skills only; none applies to these Jest fixtures. No UI task,
so `prompt-frontend.md` does not apply.

Global skills, in reading order:

1. `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` — apply its review process to the task diff. When the `Skill` tool cannot load it by name, read the file and follow it. Loading order: that `SKILL.md`, then `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/rules/universal.md`, then `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/languages/typescript.md`.

Reviewer focus: a changed signature or behaviour whose doc comment still describes the old one is a finding. A missing or estimated token report is a finding too.

## Rules and verdict

- Read-only on code: change no code; write only the review evidence under the flow folder's `evidence/`.
- End your verdict message with `APPROVED` or `CHANGES REQUESTED`, blocking findings (each with its proof) apart from notes, and include your own token counts (or `not available`) in that verdict message.
