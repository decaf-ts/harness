# usage-accounts proofs

**HEAD**: 56d3a6a3
**Tree**: dirty - src/frontend/src/environments/environment.ts, workdocs/ai/specs/features/claude-cli-provider/IMPLEMENTER-PROMPT-E.md, workdocs/ai/specs/features/claude-cli-provider/IMPLEMENTER-PROMPT-F.md, workdocs/ai/specs/features/claude-cli-provider/IMPLEMENTER-PROMPT-G.md, workdocs/ai/specs/features/claude-cli-provider/IMPLEMENTER-PROMPT-H.md
**Shell**: /bin/sh
**Result**: 54 pass, 0 fail, 1 open

| Check | Proof | Result |
| --- | --- | --- |
| C33 | `run structure / ✓ C33 names only the usage plugin` | pass |
| C34 | `run structure / ✓ C34 has the folders of a plugin` | pass |
| C35 | `run structure / ✓ C35 owns its two screens` | pass |
| C36 | `run ui / ✓ C36 the summary shows the same data` | pass |
| C39 | `run ui / ✓ C39 the attribution shows the same data` | pass |
| C47 | `run structure / ✓ C47 the components follow the names of the repository` | pass |
| C48 | `run structure / ✓ C48 uses the library and the tokens` | pass |
| C51 | `run ui / ✓ C51 draws the two charts with Apex` | pass |
| C49 | `run ui / ✓ C49 draws no part without data` | pass |
| C50 | `run ui / ✓ C50 has one title in each place` | pass |
| C37 | `run server / ✓ C37 starts with the old name in the configuration` | pass |
| C38 | `run server / ✓ C38 keeps the ids of its contributions` | pass |
| C40 | `run ui / ✓ C40 draws the two screens in the tab and in the page` | pass |
| C41 | `run ui / ✓ C41 says that it is reading and that it failed` | pass |
| C42 | `run ui / ✓ C42 off has no tab and no page` | pass |
| C44 | `run ui / ✓ C44 the providers stay as they are in the first tab` | pass |
| C45 | `run ui / ✓ C45 the tab comes from the slot` | pass |
| C46 | `walk - open Settings, Provedores, Uso; then type /usage in the address and reload` | open: the owner walks it |
| C43 | `run server / ✓ C43 answers the saved calls of a period` | pass |
| C1 | `run core / ✓ C1 separates the cached tokens from the prompt` | pass |
| C2 | `run core / ✓ C2 saves one row for each event` | pass |
| C3 | `run server / ✓ C3 the days are the same after a restart` | pass |
| C4 | `run core / ✓ C4 adds a day by currency and counts the calls without price` | pass |
| C5 | `run server / ✓ C5 refuses a range that is not real` | pass |
| C6 | `run core / ✓ C6 a failed save does not break the turn` | pass |
| C7 | `run server / ✓ C7 the cost rows have no generated route` | pass |
| C8 | `run server / ✓ C8 the budget still counts only what is in memory` | pass |
| C9 | `run server / ✓ C9 the days answer with the plugin off` | pass |
| C10 | `run core / ✓ C10 the day is the one of the server` | pass |
| C11 | `run providers / ✓ C11 sends the key in the asked form` | pass |
| C12 | `run providers / ✓ C12 refuses another origin before the key is read` | pass |
| C13 | `run providers / ✓ C13 does not follow a redirect` | pass |
| C14 | `run providers / ✓ C14 bounds the time and the size` | pass |
| C15 | `run providers / ✓ C15 never shows the key or the headers` | pass |
| C16 | `run providers / ✓ C16 refuses a provider that changed meanwhile` | pass |
| C17 | `run providers / ✓ C17 joins two calls for one account` | pass |
| C18 | `run providers / ✓ C18 reuses an answer for five minutes` | pass |
| C19 | `run providers / ✓ C19 keeps the last good answer` | pass |
| C20 | `run providers / ✓ C20 waits the time the provider asked` | pass |
| C21 | `run server / ✓ C21 lists a provider without a reader` | pass |
| C22 | `run usage / ✓ C22 reads the plan of Z.ai` | pass |
| C23 | `run usage / ✓ C23 reads the balance of DeepSeek` | pass |
| C24 | `run usage / ✓ C24 reads the credit of OpenRouter` | pass |
| C25 | `run usage / ✓ C25 a missing number is never zero` | pass |
| C26 | `run providers / ✓ C26 maps every answer to a status` | pass |
| C27 | `run usage / ✓ C27 raises the alert at its limits` | pass |
| C28 | `run server / ✓ C28 answers no account without the providers plugin` | pass |
| C29 | `run server / ✓ C29 the usage plugin is on by default` | pass |
| C30 | `run server / ✓ C30 answers one account or 404` | pass |
| C31 | `run server / ✓ C31 refuses a caller without the token` | pass |
| C32 | `run usage / ✓ C32 reads the five other providers` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/providers run typecheck` | pass |
| Build | `npm --prefix plugins/usage run typecheck` | pass |
| Build | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 / grep 'error TS' / grep -vc TS6059)" = ` | pass |

## Output

`Run structure` - exit 0

```
PASS tests/unit/structure/usage-plugin-structure.test.ts
  usage plugin structure
    ✓ C33 names only the usage plugin (113 ms)
    ✓ C34 has the folders of a plugin (7 ms)
    ✓ C35 owns its two screens (2 ms)
    ✓ C47 the components follow the names of the repository (2 ms)
    ✓ C48 uses the library and the tokens (2 ms)

Test Suites: 1 passed, 1 total
Tests:       5 passed, 5 total
Snapshots:   0 total
Time:        0.621 s
Ran all test suites matching tests/unit/structure/usage-plugin-structure.test.ts.
```

`Run ui` - exit 0

```
 ✓  harness-client  ../../plugins/usage/src/ui/places.spec.ts > the places of the usage > C42 off has no tab and no page 122ms
 ✓  harness-client  ../../plugins/usage/src/ui/places.spec.ts > the places of the usage > leaves the page and the tab when the plugin is turned off 181ms
 ✓  harness-client  ../../plugins/usage/src/ui/places.spec.ts > the places of the usage > C44 the providers stay as they are in the first tab 129ms
 ✓  harness-client  ../../plugins/usage/src/ui/places.spec.ts > the places of the usage > C45 the tab comes from the slot 169ms
 ✓  harness-client  ../../plugins/usage/src/ui/places.spec.ts > the places of the usage > C50 has one title in each place 2768ms

 Test Files  4 passed (4)
      Tests  31 passed (31)
   Start at  10:15:11
   Duration  9.24s (transform 7.02s, setup 832ms, import 12.62s, tests 6.36s, environment 1.23s)


vite-runner memory (8 workers): min: 0.7 GB, avg: 3.1 GB, max: 5.9 GB
stderr | ../../plugins/usage/src/ui/places.spec.ts
NG0912: Component ID generation collision detected. Components '_SettingsHost' and '_PageHost' with selector 'ng-component' generated the same component ID. To fix this, you can change the selector of one of those components or add an extra host attribute to force a different ID. Find more at https://v21.angular.dev/errors/NG0912
```

`Run server` - exit 0

```
  the calls of the built server after a restart
    ✓ C3 the days are the same after a restart (19 ms)
    ✓ C43 answers the saved calls of a period (17 ms)
    ✓ C5 refuses a range that is not real (11 ms)
    ✓ C7 the cost rows have no generated route (13 ms)
    ✓ C8 the budget still counts only what is in memory (4 ms)
    with a token and the usage plugin turned off
      ✓ C43 refuses a caller without the token (5 ms)
      ✓ C9 the days answer with the plugin off (105 ms)

Test Suites: 3 passed, 3 total
Tests:       14 passed, 14 total
Snapshots:   0 total
Time:        7.768 s
Ran all test suites matching tests/integration/server/usage-accounts.
```

`Run core` - exit 0

```

PASS tests/unit/core/cost/cost-history.test.ts
  the saved calls
    ✓ C2 saves one row for each event (ram) (48 ms)
    ✓ C2 saves one row for each event (fs) (19 ms)
    ✓ C4 adds a day by currency and counts the calls without price (24 ms)
    ✓ answers no saved call while the tracking is off (5 ms)
    ✓ C6 a failed save does not break the turn (39 ms)
    ✓ C10 the day is the one of the server (81 ms)

Test Suites: 2 passed, 2 total
Tests:       11 passed, 11 total
Snapshots:   0 total
Time:        1.064 s
Ran all test suites matching tests/unit/core/cost/cost-history.test.ts|tests/unit/core/llm/usage-tokens.test.ts.
```

`Run providers` - exit 0

```
    ✓ C14 bounds the time and the size (126 ms)
    ✓ C15 never shows the key or the headers (17 ms)
    ✓ C16 refuses a provider that changed meanwhile (30 ms)
    ✓ C17 joins two calls for one account (15 ms)
    ✓ C18 reuses an answer for five minutes (27 ms)
    ✓ C19 keeps the last good answer (13 ms)
    ✓ C20 waits the time the provider asked (20 ms)
    ✓ C26 maps every answer to a status (39 ms)
    ✓ lists the providers that are on, and sends nothing without a key or with the plugin off (28 ms)

Test Suites: 1 passed, 1 total
Tests:       12 passed, 12 total
Snapshots:   0 total
Time:        0.918 s, estimated 1 s
Ran all test suites matching tests/unit/query-account.test.ts.
```

`Run usage` - exit 0

```
  the accounts of the providers
    ✓ C22 reads the plan of Z.ai (2 ms)
    ✓ C23 reads the balance of DeepSeek
    ✓ C24 reads the credit of OpenRouter (1 ms)
    ✓ C25 a missing number is never zero (4 ms)
    ✓ C27 raises the alert at its limits
    ✓ C32 reads the five other providers (1 ms)
    ✓ keeps the last good numbers of a failure and asks nothing of an unknown host (2 ms)
    ✓ C59 lists a CLI that is on, and says why one cannot be asked (1 ms)

Test Suites: 1 passed, 1 total
Tests:       8 passed, 8 total
Snapshots:   0 total
Time:        0.431 s, estimated 1 s
Ran all test suites matching tests/unit.
```
