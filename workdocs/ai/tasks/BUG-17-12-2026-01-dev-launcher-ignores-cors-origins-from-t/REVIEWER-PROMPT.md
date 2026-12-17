# REVIEWER-PROMPT — BUG-17-12-2026-01 dev launcher ignores CORS origins from the env file

Role: reviewer of an orchestrated delivery (bug/ticket route, `small-fix` playbook).

- Repository: `/home/demerson/development/pdm/decaf/harness`, branch `refactoring`, work in place.
- Base commit: `079985d2e90ba6a6603175379918ef97ede2c12d`.
- Source artifact: `workdocs/ai/artifacts/BUG-17-12-2026-01-dev-launcher-ignores-cors-origins-from-t.md`.
- Flow folder: `workdocs/ai/tasks/BUG-17-12-2026-01-dev-launcher-ignores-cors-origins-from-t/`.

## What to read first

1. `workdocs/ai/tasks/BUG-17-12-2026-01-dev-launcher-ignores-cors-origins-from-t/REPORT.md` — the planner's sections (`## Playbook: small-fix`, `## Decision`, baseline gates, `## Resolution`) and its `## Tokens`.
2. The whole task diff: `git diff 079985d2e90ba6a6603175379918ef97ede2c12d..HEAD` plus anything uncommitted (`git status --porcelain`, `git diff`). Never the report alone and never `git diff` alone.
3. The source artifact above.
4. Evidence in `evidence/`: `REPRO.md`, `before-jest.log`, `after-jest.log`, `lint.log`.

## Task summary

`bin/ng-serve.mjs` (the `npm start` dev launcher) embedded `HARNESS__CORS__ORIGINS`
in the double-quoted `concurrently` command string, with a shell default computed from the
resolved web port. The env file's `HARNESS__CORS__ORIGINS` was silently ignored (Node
`--env-file-if-exists` does not override a variable already set on the command line), and a
quote in an origin broke the two-level shell interpolation. The chosen fix computes the
allowlist in JavaScript (`process.env.HARNESS__CORS__ORIGINS` wins over the env file, plus
`http://127.0.0.1:${webPort}` and `http://localhost:${webPort}`, trimmed, non-empty,
deduplicated) and passes it through `spawn`'s `env`, removing the variable from the command
string. No change to `.env.template`, `.env.local`, `src/server/bootstrap.ts` or the CORS
guard.

## Reviewer steps (playbook `small-fix`, copied as written)

1. Run the named proof (test, command or `REPRO.md`) at the head yourself, once; a broken state still present is a blocking finding with that output.
2. Count the changed files against the base: more than 4, or a one-way door present → blocking finding "not a small-fix", back to the planner.
3. The diff touches only the named layer and nothing unrelated. A new test whose expected value is recomputed the way the code computes it (it can never disagree with the code) is a blocking finding.
4. Then the flow's review: `code-reviewer`, the gates of the flow's "Gates" section, the blocking rule of the session contract.

## Named proof and evidence paths

- Proof command (run once at the head):

  ```
  NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/ng-serve.test.ts"
  ```

  Expected: the five CORS-related tests pass (`uses .env.local by default and composes the
  concurrently command`, `merges CORS origins from the env file with the resolved web
  origins and drops duplicates`, `prefers HARNESS__CORS__ORIGINS from the process
  environment over the env file`, `passes a CORS origin with a single quote through the
  environment without breaking the command`, `passes --port to ng serve when the web port
  moves`). The single remaining failure, `feeds a moved API port to the frontend patch`, is
  pre-existing at the base commit (15 passed / 1 failed at base) and is filed as
  `workdocs/ai/artifacts/BUG-17-12-2026-02-ng-serve-test-fixture-misses-frontend2-e.md`; it
  is not the broken state of this task. Save any run output you produce under `evidence/`
  (for example `review-head-jest.log`).
- Reproduction record: `evidence/REPRO.md` (`## Steps`, `## Broken state`, `## Correct state`), with `evidence/before-jest.log` and `evidence/after-jest.log`.
- Syntax check: `node --check bin/ng-serve.mjs` (expected exit 0).
- Scoped lint: `npx eslint bin/ng-serve.mjs tests/unit/bin/ng-serve.test.ts --no-warn-ignored` (expected exit 0; `bin/ng-serve.mjs` is ignored by the repo eslint config). Log: `evidence/lint.log`.

## Baseline gates (recorded by the planner at base `079985d`)

| Gate | Command | Base result | Time |
| --- | --- | --- | --- |
| Unit test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/ng-serve.test.ts" --detectOpenHandles` | 15 passed, 1 failed: `feeds a moved API port to the frontend patch` (pre-existing) | 24.5 s |
| Consumer structure test | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/structure/src-boundaries.structure.test.ts"` | 15 passed, 1 failed: C25 walks `src/frontend2/node_modules` (pre-existing, `BUG-17-12-2026-03`); C17 (reads `bin/ng-serve.mjs`) passed | 7.1 s |
| Lint (scoped) | `npx eslint bin/ng-serve.mjs tests/unit/bin/ng-serve.test.ts` | exit 0 (`bin/ng-serve.mjs` ignored by eslint config, warning only) | 0.7 s |
| Typecheck | `npx tsc -p tsconfig.json --noEmit` | not applicable: `tsconfig.json` includes `src` only; `bin/ng-serve.mjs` is JS checked with `node --check`; the test TS is compiled by ts-jest in the jest run | — |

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
client and `harness-plugin` skills only; none applies to this Node launcher script and its
Jest test. No UI task, so `prompt-frontend.md` does not apply.

Global skills, in reading order:

1. `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` — apply its review process to the task diff. When the `Skill` tool cannot load it by name, read the file and follow it. Loading order: that `SKILL.md`, then `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/rules/universal.md`, then `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/languages/typescript.md`.

Reviewer focus: a changed signature or behaviour whose doc comment still describes the old one is a finding. A missing or estimated token report is a finding too.

## Rules and verdict

- Read-only on code: change no code; write only the review evidence under the flow folder's `evidence/`.
- End your verdict message with `APPROVED` or `CHANGES REQUESTED`, blocking findings (each with its proof) apart from notes, and include your own token counts (or `not available`) in that verdict message.
