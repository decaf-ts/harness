# Report of track A: the plugin is `usage`

## State (checkpoint of 2026-12-23 06:27)

- Closed: the move (commit "move the cost plugin and its two screens") and the rename of the package everywhere.
- Half done: `plugins/usage/src/ui`. `helpers/`, `i18n/` and `transport/` are written; `components/summary` and
  `components/attribution` still hold the old code (their imports do not resolve yet).
- Next: rewrite the two components, then `components/screens`, `panels.ts`, `plugin.ts`, `shell.ts`, `public-api.ts`; the
  slot and the tabs in `plugins/providers/src/ui`; the route, its guard and `UsagePageModel`; the tests of the checks.

## Baseline

- UI (usage, i18n, destinations, providers, core, main, app plugins): 9 files, 122 tests passed.
- Jest (`tests/unit/structure`, `tests/unit/frontend`, `ai-bundles`): 462 passed, 1 failed, already there:
  `checkbox-switch-css.test.ts`, "sizes the library switch below the field height, from one rule".
