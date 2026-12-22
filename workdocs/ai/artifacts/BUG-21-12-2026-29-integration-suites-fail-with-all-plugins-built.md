---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# Integration and unit suites still fail with every plugin built

## Context

Found on 2026-12-21 while reviewing BUG-21-12-2026-25 (sample of the unit and integration suites).
They fail the same way with the jest resolver from before that delivery, so it did not cause them.
`BUG-21-12-2026-10` (in `.history/`) listed most of them and asked for separate reports. Other
tasks were editing the checkout during the runs: reproduce on a clean checkout first. The causes
were not investigated.

## Symptoms

With and without `--preserve-symlinks`:

- `tests/integration/core/providers/provider-connection-test-success.test.ts:163`: the fetch mock is
  called 2 times, expected 1.
- `tests/integration/core/workflow/workflow-rest-journey.test.ts:167`: `costByBlock.llm.totalCost`
  is 0, expected greater than 0.
- `tests/integration/core/providers/provider-credential-regression.test.ts`: "applies a legitimate
  allowlisted env token-reference update" exceeds the 30000 ms timeout.
- `tests/integration/server/p9m-catalogue-live.test.ts`: the plugin inventory differs from the
  expected list, and a `@decaf-ts/harness-browser` event handler has the placeholder description.
- `tests/integration/server/p9v-plugin-contributions-live.test.ts` and
  `tests/integration/server/plugin-add-remove-symmetry.test.ts` (STEP 2).

Only with `--preserve-symlinks`:

- `tests/integration/server/evals-regex-redos.test.ts`: the eval server exits before listening with
  `No transformer found for flavour ram`.
- `tests/unit/plugins/plugin-loader-d1-residual.test.ts` (STEP 3): the snapshot digest is not the
  versioned one.

Reproduce one: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks" npx jest <file>`

## Where to start

Start with the two provider suites and the workflow journey: each fails on one plain assertion or
timeout. The two suites that need the flag point to a package loaded twice; see
`jest.decaf-resolver.cjs`.

## Causes (2026-12-21, reproduced on a clean clone)

Seven of the eight suites pass. Causes and commits:
`workdocs/ai/tasks/BUG-21-12-2026-29-integration-suites-fail-with-all-plugins-built/REPORT.md`.

`workflow-rest-journey` still fails because of the API: no DeepSeek model has a price. It is tracked in
`BUG-22-12-2026-20`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
