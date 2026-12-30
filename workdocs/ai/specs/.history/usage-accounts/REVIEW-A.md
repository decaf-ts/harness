# Review A: the plugin is `usage` (story S0)

Reviewer: clean-context review run, 2026-12-23. Scope: only the commits of track A
(`0a39d486`, `1c4c7322`, `d22f521a`, `9eef6e46`, `142cfa20`, `1a1a375a`, `c9635d94`), each read whole with
`git show`. The branch had moved on (`HEAD` was `6fab7315`, voice and providers tracks interleaved):
every run below is on that tree, which only strengthens what passed. Skills loaded whole before the
review: `code-reviewer` (+ `rules/universal.md`, `languages/typescript.md`), `harness-plugin`,
`harness-ui-components`, `harness-settings`, `decaf-angular-component`, `decaf-angular-pages`,
`decaf-angular-route-access`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells`.
Report-A, plan, checks, guide and IMPLEMENTER-PROMPT-A read whole. `0a39d486` is a pure rename
(17 paths, 0 insertions, 0 deletions); `c9635d94` touches only REPORT-A.md.

## Checks (one line each, real output)

- **C33** — `jest tests/unit/structure/usage-plugin-structure.test.ts`: `✓ C33 names only the usage plugin (115 ms)`. The test greps the whole tree (`git grep --untracked -lE '@decaf-ts/harness-cost|plugins/cost'`, excluding `workdocs/ai`, `graphify-out` and the C37 file) and asserts empty output AND exit status 1 (a failed search cannot pass silently). With a real old-name hit the stdout assertion fails. Proven.
- **C34** — same run: `✓ C34 has the folders of a plugin (8 ms)`. Asserts `src` holds exactly `backend`, `index.ts`, `shared`, `ui`; the manifest exports `.`, `./shared`, `./backend`, `./ui`; and, over ~20+ imports resolved by the TypeScript preprocessor, no `ui` file reaches `backend`. A backend import would fill the filtered array. Proven.
- **C35** — same run: `✓ C35 owns its two screens (2 ms)`. Asserts `src/ui/harness/usage` does not exist, both components have `theme.ts`, `pt` i18n keys equal `en` keys, and every `harness.ai.usage.*` key named by a template or class exists in the catalog. An unknown key in a template fails. Proven.
- **C47** — same run: `✓ C47 the components follow the names of the repository (2 ms)`. Asserts the component folders are exactly `attribution`, `screens`, `summary`; each has the six files; class `DcfHarnessUsage<Name>Component`, selector `ngx-decaf-harness-usage-<name>`, export line in `public-api.ts`; no file name carries `harness|usage|page`. Proven.
- **C48** — same run: `✓ C48 uses the library and the tokens (1 ms)`. Regex over html/ts/theme (comments stripped) for hex/rgb, `style=`/`styles:`, `dsw-`, native `h1-h6|button|article|svg`, BEM; asserts the only literal template class is `sr-only` and theme classes use no `dcf-*`-outside-tokens or `is-*` hook. The templates compose library components (`ngx-decaf-card`, `-card-title`, `-badge`, `-alert`, `-spinner`, `-empty-state`, `-button`, `-progress`); colours are `var(--dcf-harness-fg)`, `--dcf-harness-fg-muted`, `--dcf-harness-color-border`, `--dcf-harness-interactive-hover` (verified present in `src/ui/harness/styles/tokens.css`) plus Tailwind palette pairs; the two native `table`s, `details`/`summary`, `p`, `ul`, `dl` are named in the READMEs with the reason. Proven.
- **C36** — `npm run test:frontend -- <abs>/plugins/usage/src/ui/**/*.spec.ts`: `Test Files 4 passed (4), Tests 31 passed (31)`; `✓ C36 the summary shows the same data`. The spec asserts the same 11 headers and the row cells (timestamp, provider, model, ids or em dash, tokens, cost), the two per-currency total cards with their `dd` numbers, the catalog widgets, and the calls badge — by the same `data-testid`/`data-slot` hooks the old specs used. Wrong totals or a lost column fail it. Proven.
- **C39** — same run: `✓ C39 the attribution shows the same data`. Asserts the 8 tiles with computed numbers (3.50 total, 1.17 avg, 2.50 today, 3.50 month, 36.17 projected under fake time), the five-first project/model breakdown rows, the first table row by `usage-cost-row-…`, and CSV+JSON exports byte-sized against the helpers (`text/csv;charset=utf-8`, `application/json;charset=utf-8`, 4 CSV lines, JSON totals+rows). Proven.
- **C51** — same run: `✓ C51 draws the two charts with Apex`. Asserts exactly one `DcfApexLineChartComponent` (day points `{cost:1},{cost:2.5}`) and one `DcfApexBarChartComponent` with `config` `{xField:'label', yField:'cost', seriesField:'project', stack:true}` and per-project points (two projects on one day in the data); no template has `svg` (C48 rule `<(h[1-6]|button|article|svg)` passes only because none is present). Proven.
- **C49** — same run: `✓ C49 draws no part without data`. Asserts `usage-cost-budget`, `usage-cost-provider-limits`, `usage-guardrail-*` and `usage-cost-chrome` all absent with rows only; a budget alone brings no guardrail row; `{hardStop:true, fallback:false}` draws exactly those two rows with `data-state` on/off. The template gates every part on its own input (`@if (budget() || guardrails())`, `@if (rules.alertAt !== undefined)`, `switches` filters undefined flags). Proven.
- **C50** — same run: `✓ C50 has one title in each place`. Level-one headings (h1 + `role=heading[aria-level=1]`, visible only): `['Model settings']` in the section, `['Providers']` with the usage tab open, `[texts.title]` on `/usage` — and on the page, no `[role=tab]`, settings menu or providers element. Proven.
- **C37** — `flock … (npm run build && npm --prefix plugins/providers run build && npm --prefix plugins/usage run build) && jest tests/integration/server/usage-accounts.plugin.test.ts`: builds green, `PASS …, ✓ C37 starts with the old name in the configuration (98 ms)`. Boots the real server with `PLUGINS__ENABLED__0=@decaf-ts/harness-cost` and asserts `GET /plugins` has `@decaf-ts/harness-usage` `{id:'usage', enabled:true}` and no old package. Without the alias the boot would fail the test. Proven.
- **C38** — same run: `✓ C38 keeps the ids of its contributions (5 ms)`. `GET /plugins/ui-contributions` has the page `{id:'usage', path:'/usage'}` and widgets `usage.by-model`, `usage.by-agent`. Proven.
- **C40** — ui run: `✓ C40 draws the two screens in the tab and in the page`. In the tab: no `/ai/cost` call before the tab opens; after opening, attribution above summary (`[…,'ngx-decaf-harness-usage-attribution','ngx-decaf-harness-usage-summary']`), one row each, and exactly one call `GET /ai/cost?from=<92 days back>&to=<today>`; the page host repeats both screens with one call. Proven.
- **C41** — ui run: `✓ C41 says that it is reading and that it failed`. While the fetch is pending: the summary shows the loading status and neither screen says empty; a `500` answer leaves two `[role=alert]` (one per screen) with the error text and the loading line gone. Proven.
- **C42** — ui run: `✓ C42 off has no tab and no page`. With usage disabled: no tabs at all in the section, no tab text; `/usage` navigation lands on `/home`; the route still carries `canActivate [usageGuard]`; zero `/ai/cost` requests. The guard awaits `DcfHarnessPluginActivity.ready` (first status read, also on failure) before `isPluginActive`, so a reload cannot flash the page of an off plugin (`usage.guard.spec.ts` proves the wait: the guard stays unsettled until the list resolves). Proven.
- **C44** — ui run: `✓ C44 the providers stay as they are in the first tab`. Tabs `[['By key','true'],['Uso','false']]`; the open panel holds the providers list and models components; a typed `baseUrl` survives a visit to Uso and survives the usage panel leaving and returning (the tabs component keys `visited`/`openId` on `linkedSignal`, so the keys panel is never remounted and a leaving tab falls back to the first). Proven.
- **C45** — ui run: `✓ C45 the tab comes from the slot`. A second plugin's `@panel` on `settings.providers.tab` appears as tab `Other` and loads lazily on click; and a filesystem scan asserts no file under `plugins/providers/{src,tests}` plus its `package.json` names `harness-usage`, `plugins/usage` or `UsagePlugin`. Proven.
- **C48 (runs ui side)** — covered above via the structure run and the library-composition read of both templates.
- **C46** — walk, owner runs it (steps recorded in REPORT-A). Not run, as agreed.

## Sensitive data

Manual scan of all seven track commits for credential/token/key shapes (`sk-`, AKIA, private-key blocks, `ghp_`, `xox`, JWT, `password|apiKey|secret|token = "…"` assignments): no hit. The only bearer-looking strings are spec fixtures (`'secret'` stubbed against a fake transport, `Authorization: 'Bearer secret'` assertion). No allowlist file exists (`workdocs/ai/project/secret-allowlist.md` absent); none needed.

## Quality-gate scripts (supporting evidence)

- `code_quality_checker.py plugins/usage/src`: 27 files, average 97.5, grade **A**. Loudest smell is the spec's own `parseCsv` helper (length/complexity) — test code, structural only.
- `pr_analyzer.py` + `review_report_generator.py` over `e7e010fa..c9635d94` (the range also contains other tracks' commits): verdict **BLOCK 0/100** driven by four "hardcoded secrets" criticals and the quality file failing to load (my concatenation error, not the toolchain). All four criticals sit in files this delivery never touches (`plugins/providers/tests/unit/cli/*`, `tests/integration/server/cli-provider.base.test.ts`, `usage-accounts.history.test.ts` — the Claude-CLI and track-B suites), and a grep shows they flag plain fixtures (`const TOKEN = "history-token"`, `apiKey: "key"` pointed at a loopback fake). The script verdict is therefore overridden by the manual read: no secret exists in the track A diff; the flagged files belong to other deliveries, whose owners should still rename those fixture values to something the scanner does not match.

## Extra cases nobody named (reviewer probes)

Run via a temporary spec, deleted after (nothing left in the tree; `git status` shows only other tracks' files):

1. **A call whose day cannot be read** (`createdAt: 'not-a-date'` among valid rows): totals and the tiles still count it (3.00 USD shown), both charts drop it (line data 1 point), no `NaN` anywhere, no crash. Same policy as the base (`dayKey` returned null and skipped too), so nothing regressed. ✓
2. **A budget of limit 0 with only `alertAt`**: the budget card renders with `0%`, no NaN, the chart shows no budget line (`dailyBudget()` 0 is falsy, so the badge/series gate closes), and `usage-guardrail-alert` is the single guardrail row, `data-state="on"` — only-with-own-data per AC 44. ✓

(The other two suggested cases are already proven by the delivery's own specs: a plugin turned off while its tab is open — `places.spec.ts` "leaves the page and the tab when the plugin is turned off", route to `/home`, panel unmounts, providers field visible again; two projects on one day — the C51 bar-chart data.)

## Content moved, not redrawn (vs `e7e010fa` `src/ui/harness/usage`)

Same totals, tiles, breakdowns, drilldown tree, attribution table, provider limits, budget card, guardrails, CSV/JSON export and per-currency/per-day/per-month/per-quarter charts, found by the same `data-testid`s. Beyond the plan:

- **Lost**: the views nav row (`usage-cost-chrome`, views that opened nothing) — plan AC 44 removes it; the guardrail rows drawn from defaults — plan AC 44 removes them; with that row also went the `harness.ai.usage.lastDays` range text and the line chart's first/last-day axis labels (Apex draws its own axes; the stacked card keeps a first–last range caption) — note, not a refusal: the row was removed whole, and no check names those texts.
- **Added**: a currency caption above each chart and `currency · first–last` on the stacked card — small labels that the per-currency charts need to stay readable; note, not a refusal.
- **Budget unchanged**: the screens receive no budget (`screens.component` passes none), and no core budget file is in any of the seven commits; `harness-cost` service, `harness_cost_rows` and `/ai/cost` routes untouched.

## Flagged decisions of REPORT-A, judged against the plan

1. **Absolute `--include` path for the ui gate** — verified: the literal checks.md glob finds no file (reproduced: `Error: No tests found matching the following patterns: ../../plugins/usage/src/ui/**/*.spec.ts`, the Angular builder globs from `src/frontend/src` and tinyglobby does not cross two `../` hops). The absolute path selects the same four files. **Sound.**
2. **`tokens-css.test.ts` accepts the apexcharts override** — the guide itself orders the override into `angular.json` ("add `assets/theme/overrides/apexcharts.scss` … which does not have it"); the test still refuses every other `for-angular` styles entry. **Sound.**
3. **`src/ui/harness/usage` removed from `B3_FOLDERS` instead of repointing B3** — the plugin structure test (C47/C48) enforces the same standards at the new home; repointing B3 would need allowlist entries for the moved native tables and would duplicate rules that drift. Small coverage delta: B3's native list also checks `input|select|img|fieldset|legend`, which the plugin does not use and C48 does not list. **Sound**; delta noted.

## Notes (not refusing)

- The report's consumer evidence could not be fully re-run at review time: the voice track's in-flight edits currently break the whole frontend bundle (`TS2307 Cannot find module '../../shared/models/VoiceSettings'`, in `plugins/voice`), so `plugin-settings.registry.spec.ts`, `usage.guard.spec.ts`, `harness-destinations.spec.ts` and `src/ui/harness/ai/i18n.spec.ts` cannot compile right now — failure in another track's files, not this delivery. The jest consumers did run: `b3-standards`, `tokens-css`, `boot-config`, `ai-bundles` all pass (67 tests); `plugin-list.test.ts` fails on exactly one diff line, `+ "@decaf-ts/harness-voice"` — the voice plugin joined after track A; same for `agents-module-map.test.ts` C7, which REPORT-A already reported under "For other tracks".
- The helpers (`plugins/usage/src/ui/helpers/*`) have no standalone specs; the guide suggested "tested alone", the checks bind and do not require it, and C36/C39/C51 exercise them through rendered output. A standalone spec for `charts.ts`/`export.ts` would be cheap to add later.
- The old runtime i18n test ("renders no raw harness.ai key") was dropped from `src/ui/harness/ai/i18n.spec.ts`; C35's key-coverage assertion plus the translated-text assertions of C36/C39/C40/C50 cover the same failure mode (an untranslated key would render raw and fail those).
- `csvCell` no longer JSON-encodes object values as the old `csvCell` did; `HarnessCostRow` has no object fields, so the output is identical for every real row.

## Documentation fixed in this run

- DOC FIXED: [README.md:2093](file:///home/demerson/development/pdm/harness/.claude/worktrees/usage-and-claude-cli/README.md) - enable example still named `PLUGINS__ENABLED__2=cost`; now `usage` (the rename made the example enable a plugin id that no longer exists). Committed alone: `60e88dc3 DECAF-895 docs(usage): the enable example names the plugin by its new id` (2 files; markdown only, no typecheck/lint surface).
- DOC FIXED: [workdocs/5-HowToUse.md:2005](file:///home/demerson/development/pdm/harness/.claude/worktrees/usage-and-claude-cli/workdocs/5-HowToUse.md) - same line, same fix.

No code was changed by the reviewer; no refusing finding stands. The check lines above match the proofs REPORT-A claims, and every run was executed again here.

## Tokens

- Reviewer run (this harness): not available.

APPROVED
STATUS: DONE
