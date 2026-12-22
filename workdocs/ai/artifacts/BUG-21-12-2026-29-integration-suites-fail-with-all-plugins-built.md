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

Fixed in the tests; commits in `workdocs/ai/tasks/BUG-21-12-2026-29-integration-suites-fail-with-all-plugins-built/REPORT.md`:
both provider suites, `p9v-plugin-contributions-live`, `plugin-loader-d1-residual` and the inventory
step of `p9m-catalogue-live`.

Still open:

1. **API, `workflow-rest-journey`: no DeepSeek model has a price, so its cost is always 0.**
   `src/plugins/builtin/ai.bundle.ts:35` prices only the models the provider lists. Since `24a6db6b`
   that list (`src/shared/llm/models.ts:36`) is `deepseek-flash` and `deepseek-v4-pro`, but
   `src/core/ai/pricing.ts:107` only has prices for `deepseek-chat` and `deepseek-reasoner`.
   Proof on the built server: `priceFor("openai", "gpt-5")` returns a price; `priceFor("deepseek", m)`
   is `undefined` for `deepseek-chat`, `deepseek-flash` and `deepseek-v4-pro`. This also hits the
   default model of the product. Fix: add the prices of the two current models, and register the
   built-in prices even for models the provider does not list.
2. **Browser plugin, `p9m-catalogue-live`: event handlers have no description.**
   `plugins/browser/src/backend/tools/register.ts:68` (`agent/pre-step`) and the
   `workspace/session-archived` handler. Pass `{ description: "..." }` after the context, as
   `plugins/audit/src/services/AuditProjectionService.ts` does. A trial with the first one described
   moved the failure to the second; there may be more. Not fixed: another task holds `plugins/browser/**`.
3. **`plugin-add-remove-symmetry` STEP 2: settings entries stay in the catalogue after a disable.**
   `BrowserSettings`, `FilesSettings`, `FilesSettingsController`, `WorkflowPreferences` and
   `WorkflowSettingsController` use `registerAlways`. `src/plugins/AGENTS.md` and `PARITY.md` say these
   routes stay reachable while disabled; they do not say whether the catalogue must still list them.
   Needs a decision: accept exactly these five in the test, or drop them from the catalogue on disable.
4. **Local environment, `evals-regex-redos`:** `node_modules/node_modules` is a link to `node_modules`
   itself (created 2026-12-21 22:37, by an unknown command). With `--preserve-symlinks` the
   server loads the decaf packages several times and finds no transformer for `ram`. Without the link
   the suite passes 5/5. Fix: delete that one link; no code change.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
