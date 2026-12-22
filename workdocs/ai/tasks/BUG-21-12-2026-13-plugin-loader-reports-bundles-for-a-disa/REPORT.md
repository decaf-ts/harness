# BUG-21-12-2026-13 inactive plugin reports bundles — report

**Base commit:** bbc8a3be28035979997463f751f3037bbc3bfc81

The branch is shared; review only `747b878` (test) and `8122bb6` (fix).

## Playbook: small-fix

Route: bug. Three files, one mechanism, field type unchanged.

## Root cause

`toStatus` projected `entry.bundles` without looking at `entry.enabled`. `entry.bundles` is a module
cache: `disableWithHandle` keeps it, and `registerAlways` can fill it for a plugin that is not enabled.
With an empty cache, the manifest entry specifiers (`./bundle.mjs`) were reported as bundle names.

The artifact blames only the manifest fallback. Its fixture declares no `bundles`, so the reported
`["creator"]` cannot come from there, and removing only the fallback would leave the defect.
The cited integration test turned green because `8cf81bde` made the creator plugin activate in npm
mode and rewrote the assertion from 0 to 1; the projection was not fixed.

## Decision

Layer: `PluginLoaderService.toStatus`, the single projection behind every status. `entry.bundles` is not
cleared, because re-enable, always registration and reload rollback use it. One obvious shape, no proposals.

DECISION FLAGGED FOR REVIEW: an inactive plugin reports `[]` vs keeping the manifest fallback that the
`PluginStatus.bundles` comment documented — removed plugins already report `[]`, and
`manifestFor()` and the full inspect output still expose the declared list. Visible effect: the BUNDLES column of
the CLI, `GET /plugins`, plugin detail and host inventory are empty for inactive plugins, and the
creator apply record is empty for a plugin that was just installed.

Consumers read: CLI plugin list, `plugin-detail.ts`, `PluginInventoryService`, inspect providers,
`CreatorPipelineService.applyPlugin`. All only copy or print the value; none branches on it.

## Files to change

src/plugins/PluginLoaderService.ts
src/plugins/types.ts
tests/unit/plugins/harness-plugins.test.ts

## Complexity

2 — one conditional in one projection, consumers only copy the value.

## Regression test

required: `tests/unit/plugins/harness-plugins.test.ts`, first test — bundles are empty after install,
named while enabled, and empty after disable. The status has outside consumers and nothing guarded this.

## Resolution

Before (`747b878`), the test fails with `installed: ["./bundle.mjs"]` and
`disabled: ["harness-self-managed-fixture-bundle"]`, both expected `[]`. After (`8122bb6`) it passes.

Gates at the fix, with the `test:unit` flags. No separate baseline of these
gates was taken before the fix.

- `tests/unit/plugins`, plugin detail and plugin inventory: 120 suites passed, 1 skipped; 885 tests passed, 4 skipped
- `tests/integration/server/plugins-status-shape.test.ts` and `plugins-toggle-persistence.test.ts`: 7 passed
- `npx tsc -p tsconfig.json --noEmit` and eslint on the two source files: exit 0

`plugin-loader-d1-residual.test.ts` STEP 3 fails when jest runs with `--preserve-symlinks`, with or
without the fix; the flag changes the snapshot digest. It passes with the repository flags.

`plugin-loading-npm-boot.test.ts` was not run: it boots `lib/`, so it needs a rebuild to see this change,
and it now covers only an enabled plugin.

Documented symbols: `PluginStatus.bundles`, `PluginLoaderService.toStatus`.

## Tokens

- Planner (also implemented): not available
