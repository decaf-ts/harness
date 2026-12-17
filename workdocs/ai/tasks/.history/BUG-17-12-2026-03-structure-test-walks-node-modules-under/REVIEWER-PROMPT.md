# REVIEWER-PROMPT — BUG-17-12-2026-03 structure test walks `node_modules` under `src/frontend2`

Role: reviewer of an orchestrated delivery (bug/ticket route, `small-fix` playbook).

- Repository: `/home/demerson/development/pdm/decaf/harness`, branch `refactoring`, work in place.
- Base commit: `73fe02dd475b349c3b3abe7dfec5265184c0956f`.
- Source artifact: `workdocs/ai/artifacts/BUG-17-12-2026-03-structure-test-walks-node-modules-under.md`.
- Flow folder: `workdocs/ai/tasks/BUG-17-12-2026-03-structure-test-walks-node-modules-under/`.

## What to read first

1. `workdocs/ai/tasks/BUG-17-12-2026-03-structure-test-walks-node-modules-under/REPORT.md` — the planner's sections (`## Playbook: small-fix`, `## Decision`, baseline gates, `## Resolution`) and its `## Tokens`.
2. The whole task diff: `git diff 73fe02dd475b349c3b3abe7dfec5265184c0956f..HEAD` plus anything uncommitted (`git status --porcelain`, `git diff`). Never the report alone and never `git diff` alone.
3. The source artifact above.
4. Evidence in `evidence/`: `REPRO.md`, `before-jest.log`, `after-jest.log`, `lint.log`.

## Task summary

`walk()` in `tests/unit/structure/src-boundaries.structure.test.ts` recursed into every
directory under the given root, including ignored dependency and build/output trees. With
dependencies installed under `src/frontend2/node_modules`, C25 ("src contains no test or
spec files outside the Angular app") failed with 523 files from `node_modules`. The chosen
fix adds `SKIPPED_DIRS` (`node_modules`, `.angular`, `.git`, `build`, `coverage`, `dist`,
`lib`, `out`) and skips matching directories at any depth inside `walk()`. C25 is unchanged
(no `src/frontend2/` exclusion); the fix holds whether or not `src/frontend2/` exists.

## Reviewer steps (playbook `small-fix`, copied as written)

1. Run the named proof (test, command or `REPRO.md`) at the head yourself, once; a broken state still present is a blocking finding with that output.
2. Count the changed files against the base: more than 4, or a one-way door present → blocking finding "not a small-fix", back to the planner.
3. The diff touches only the named layer and nothing unrelated. A new test whose expected value is recomputed the way the code computes it (it can never disagree with the code) is a blocking finding.
4. Then the flow's review: `code-reviewer`, the gates of the flow's "Gates" section, the blocking rule of the session contract.

## Named proof and evidence paths

- Proof command (run once at the head):

  ```
  NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/structure/src-boundaries.structure.test.ts"
  ```

  Expected: 16 passed, 0 failed (including C25). Save any run output you produce under
  `evidence/` (for example `review-head-jest.log`).
- Reproduction record: `evidence/REPRO.md` (`## Steps`, `## Broken state`, `## Correct state`), with `evidence/before-jest.log` and `evidence/after-jest.log`.
- Scoped lint: `npx eslint tests/unit/structure/src-boundaries.structure.test.ts` (expected exit 0). Log: `evidence/lint.log`.

## Baseline gates (recorded by the planner at base `73fe02d`)

| Gate | Command | Base result | Time |
| --- | --- | --- | --- |
| Structure test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/structure/src-boundaries.structure.test.ts"` | 15 passed, 1 failed: C25 walked `src/frontend2/node_modules` (523 files) | 2.5 s |
| Lint (scoped) | `npx eslint tests/unit/structure/src-boundaries.structure.test.ts` | exit 0 at head | <1 s |
| Typecheck | `npx tsc -p tsconfig.json --noEmit` | not applicable: `tsconfig.json` includes `src` only; the test TS is compiled by ts-jest in the jest run | — |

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
client and `harness-plugin` skills only; none applies to this Node Jest structure test. No
UI task, so `prompt-frontend.md` does not apply.

Global skills, in reading order:

1. `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` — apply its review process to the task diff. When the `Skill` tool cannot load it by name, read the file and follow it. Loading order: that `SKILL.md`, then `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/rules/universal.md`, then `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/languages/typescript.md`.

Reviewer focus: a changed helper whose doc comment still describes the old behaviour is a
finding. A missing or estimated token report is a finding too.

## Rules and verdict

- Read-only on code: change no code; write only the review evidence under the flow folder's `evidence/`.
- End your verdict message with `APPROVED` or `CHANGES REQUESTED`, blocking findings (each with its proof) apart from notes, and include your own token counts (or `not available`) in that verdict message.
