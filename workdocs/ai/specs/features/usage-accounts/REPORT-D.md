# Track D: balance and quota in the API

Closed: C21 to C25 and C27 to C32, and the `usageTotal` fix left by track B. Nothing is half done. Next step: review.

## Commits

| Commit | Subject |
| --- | --- |
| `ac190a1c` | `test(agentic)`: the failing test of `usageTotal` |
| `79d9a12a` | `fix(agentic)`: the fallback counts the cached tokens |
| `3c7aa1c3` | `feat(usage)`: the accounts in the API |

## What changed

| File | Change |
| --- | --- |
| `src/backend/core/agentic/AgenticRunService.ts` | `usageTotal` falls back to `usageTokens` |
| `tests/unit/core/agentic/usage-total.test.ts` (new) | its test |
| `plugins/usage/src/shared/accounts.ts` (new) | `UsageAccount`, `UsageBalance`, `UsageWindow`, `AccountStatus`, `AccountAlert` |
| `plugins/usage/src/shared/index.ts`, `contracts.ts` | export; `registerController` in the bundle context |
| `plugins/usage/src/backend/readers/` (new) | the eight readers, chosen by the whole host |
| `plugins/usage/src/backend/UsageAccountsService.ts`, `UsageAccountsController.ts` (new) | the list, one account, the alert, the two routes |
| `plugins/usage/src/backend/bundle.ts`, `index.ts`, `src/index.ts` | the bundle imports the controller only on a server; the entry no longer exports the whole backend |
| `plugins/usage/package.json` | capabilities `services` and `controllers`; optional peers of the server side |
| `plugins/usage/README.md`, `AGENTS.md` (new) | the routes and the rules |
| `plugins/usage/tests/unit/accounts.test.ts`, `tests/integration/server/usage-accounts.accounts.test.ts` (new) | the checks |

The place for `kind: "cli"` is the list built in `UsageAccountsService.accounts` (comment there). `account(id)` looks only
at the providers, so the CLI spec has to add its lookup there too.

## Baseline, before any change

- `tests/integration/core/agentic/per-request-credential-scope.test.ts`: 2 passed.
- `plugins/usage`: typecheck clean; `tests/unit` had no test.
- `tests/unit/structure/usage-plugin-structure.test.ts`: 5 passed.
- `npx tsc -p tsconfig.json --noEmit`: clean.
- There was no unit test of `AgenticRunService`. The server suites `usage-accounts.history` and `.plugin` were not run before the change.

## Proofs

`usageTotal`, before the fix (`npx jest tests/unit/core/agentic/usage-total.test.ts`):

```
✕ counts the cached tokens when the provider sends no total (20 ms)
    Expected: 135
    Received: 15
```

After, with `tests/integration/core/agentic`:

```
Test Suites: 2 passed, 2 total
Tests:       3 passed, 3 total
```

`cd plugins/usage && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit --verbose`:

```
✓ C22 reads the plan of Z.ai (3 ms)
✓ C23 reads the balance of DeepSeek (1 ms)
✓ C24 reads the credit of OpenRouter
✓ C25 a missing number is never zero (4 ms)
✓ C27 raises the alert at its limits (1 ms)
✓ C32 reads the five other providers (1 ms)
✓ keeps the last good numbers of a failure and asks nothing of an unknown host (1 ms)
Tests:       7 passed, 7 total
```

Run server (build of the root, providers and usage under the lock, then `tests/integration/server/usage-accounts`):

```
✓ C37 starts with the old name in the configuration (121 ms)
✓ C38 keeps the ids of its contributions (4 ms)
✓ C29 the usage plugin is on by default (6 ms)
✓ C21 lists a provider without a reader (4 ms)
✓ C30 answers one account or 404 (9 ms)
✓ C31 refuses a caller without the token (24 ms)
✓ C28 answers no account without the providers plugin (8 ms)
✓ C3 the days are the same after a restart (16 ms)
✓ C43 answers the saved calls of a period (19 ms)
✓ C5 refuses a range that is not real (11 ms)
✓ C7 the cost rows have no generated route (14 ms)
✓ C8 the budget still counts only what is in memory (3 ms)
✓ C43 refuses a caller without the token (5 ms)
✓ C9 the days answer with the plugin off (104 ms)
Test Suites: 3 passed, 3 total
Tests:       14 passed, 14 total
```

Other gates: typecheck of the root, `plugins/providers`, `plugins/usage` and the application, no error; eslint of the
changed files and of `plugins/usage`, no error; `usage-plugin-structure` and `import-boundaries`, 14 passed (with
`--experimental-vm-modules`); `ai-bundles` and `usage-plugin-structure`, 11 passed.

## Security review (`security-check`, inline, this change only)

No finding. The key stays in the providers plugin, both routes are behind the REST guard (C31), and a host that only
resembles a known one gets no request. `plan` and the window `kind` are text written by the provider and reach the client
as they are: a screen that shows them must not treat them as markup.

## Deviations

- `graphify update` was not run before the commits: `graphify-out/` is not in the files of this track and other tracks
  commit in the same folder. Run it once when the tracks are together.
- No full suite and no browser validation, as the rules say. C46 is `not run: the owner walks it`; it is not of this track.
- The server build included the uncommitted work that other tracks had in the folder at that moment.

## Decisions

- DECISION FLAGGED FOR REVIEW: `reason` of `UsageAccount` is declared and never filled vs a text of ours for each status -
  the status already says it, and no message of a provider may pass.
- DECISION FLAGGED FOR REVIEW: the readers take a number written as text, and an empty text or `null` is missing, vs the
  `typeof number` of some DSH readers - one rule for all, and a missing number is never 0.
- DECISION FLAGGED FOR REVIEW: OrcaRouter without `paid_balance` is `unreadable` even with free credit vs adding only the
  credits (the DSH counts the missing one as 0) - criterion 24.
- DECISION FLAGGED FOR REVIEW: Kimi, OpenCode Go and Ollama keep the default plan names of the DSH when the body has none
  vs no `plan` - criterion 29 asks what the DSH reader gives.
- DECISION FLAGGED FOR REVIEW: an answer with no window or balance at all is `unreadable` vs `ok` and empty - same
  criterion 24; it covers the `success: false` of Z.ai.
- DECISION FLAGGED FOR REVIEW: `package.json` of the plugin got optional peers (`@decaf-ts/core`, `db-decorators`,
  `for-nest`, `@nestjs/common`) with no install; `package-lock.json` was not touched.

## For other tracks

**`AGENTS.md`** (root), under "Skills setup", the list of default plugins: add `@decaf-ts/harness-usage`. In the module
map, the line of the plugin still says `cost/`:

```
  usage/       what the AI calls cost and what is left at each provider: the two screens, their widgets, `/usage/accounts` with one reader by host, on by default
```

**`PARITY.md`**:

> The account readers of `tools/usage/host/accounts/adapters/` (Z.ai plan, DeepSeek, OpenRouter, Moonshot, Kimi coding,
> OpenCode Go, Ollama Cloud, OrcaRouter) and `computeAccountAlert` are `plugins/usage/src/backend/readers/` and
> `UsageAccountsService.ts`. A missing number is `unreadable` instead of 0. MiniMax, New API, Sub2API, the general reader
> and the subscription profiles were not ported.

## Documented symbols

`usageTotal`, `AccountStatus`, `AccountAlert`, `UsageBalance`, `UsageWindow`, `UsageAccount`, `HarnessBundleContext`,
`usageBundle`, `Reading`, `AccountReader`, `readerFor`, `accountAlert`, `UsageAccountsService` (`accounts`, `account`),
`UsageAccountsController` (`list`, `one`).

## Tokens

Implementer: not available.

STATUS: DONE
