# Report of track A: the plugin is `usage`

## State (final, 2026-12-23)

- Closed: C33 to C42, C44, C45 and C47 to C51, minus C46 (a walk — see below). This session closed the
  leftover half (structure test, component READMEs, C37/C38 server test) and repaired the three consumer
  suites the move had left stale.
- C43 and the saved-call rows of C40 were track B's and are in (`usage-accounts.history.test.ts`, green).
- Nothing is half done. The next step in this track is none; the owner walks C46.

## Baseline

- UI (usage, i18n, destinations, providers, core, main, app plugins): 9 files, 122 tests passed.
- Jest (`tests/unit/structure`, `tests/unit/frontend`, `ai-bundles`): 462 passed, 1 failed, already there:
  `checkbox-switch-css.test.ts`, "sizes the library switch below the field height, from one rule".

## What changed

| Commit | Content |
| --- | --- |
| `0a39d486` | the pure move: `git mv plugins/cost` → `plugins/usage`, `src/ui/harness/usage` → the plugin |
| `1c4c7322` | the package renamed everywhere (`@decaf-ts/harness-usage`), on by default |
| `d22f521a` | the two screens rewritten in the repository pattern, with Apex charts |
| `9eef6e46` | the usage as a tab of the providers settings (slot) and a page of its own (`/usage`, guard) |
| `142cfa20` | `tests/unit/structure/usage-plugin-structure.test.ts` (C33, C34, C35, C47, C48) and the README of the three component folders (C47) |
| `1a1a375a` | `tests/integration/server/usage-accounts.plugin.test.ts` (C37, C38); the consumers left stale by the move fixed: `plugin-settings.registry.spec.ts` (providers section is the tabs layout now), `b3-standards.test.ts` (`src/ui/harness/usage` left the B3 list), `tokens-css.test.ts` (the apexcharts override entry of `angular.json`) |

An empty leftover folder `src/ui/harness/usage` (nothing tracked in it) was removed with `rmdir` so C35 holds.

## Proofs (verbatim)

Run structure — `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/structure/usage-plugin-structure.test.ts`:

```
Tests:       5 passed, 5 total
```
(C33 names only the usage plugin · C34 has the folders of a plugin · C35 owns its two screens ·
C47 the components follow the names of the repository · C48 uses the library and the tokens)

Run ui — `npm run test:frontend -- <absolute>/plugins/usage/src/ui/**/*.spec.ts`:

```
Test Files  4 passed (4)
     Tests  31 passed (31)
```
(C36 the summary shows the same data · C39 the attribution shows the same data · C40 draws the two screens
in the tab and in the page · C41 says that it is reading and that it failed · C42 off has no tab and no page ·
C44 the providers stay as they are in the first tab · C45 the tab comes from the slot · C49 draws no part
without data · C50 has one title in each place · C51 draws the two charts with Apex)

Run server — build of root, providers and usage, then
`NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/usage-accounts --verbose`:

```
PASS tests/integration/server/usage-accounts.plugin.test.ts
  ✓ C37 starts with the old name in the configuration (114 ms)
  ✓ C38 keeps the ids of its contributions (5 ms)
PASS tests/integration/server/usage-accounts.history.test.ts (7.453 s)
Test Suites: 2 passed, 2 total
Tests:       9 passed, 9 total
```

Consumers — the 14 spec files of i18n, destinations, providers, core tabs, guard, main, app plugins and the
settings registry: 170 passed; the one failure (`plugin-settings.registry.spec.ts`) was fixed in `1a1a375a`
and the file re-ran green (8 passed). Jest consumers after the fix: `tests/unit/structure`,
`tests/unit/frontend`, `ai-bundles` — 468 tests, the only failures being
`agents-module-map.test.ts` C7 (see *For other tracks*) and the pre-existing `checkbox-switch-css.test.ts`.

Typecheck: `npx tsc -p tsconfig.json --noEmit` exit 0; `npm --prefix plugins/usage run typecheck` clean;
`npm --prefix plugins/providers run typecheck` clean; frontend `npx tsc -p tsconfig.app.json --noEmit` with
the checks.md formula prints 0 errors (TS6059 excluded). Lint: `npx eslint` over every file of this track
prints "ESLint: No issues found"; `npm run lint` over the whole tree fails only inside `angular-lib/`
(git-ignored build output, pre-existing, no source file of the repository in it).

## C46 — not run: the owner walks it

Steps: open the application, Settings → Provedores → the tab "Uso" (attribution over summary, one `h1`, the
settings one); type `/usage` in the address and reload (the same two screens, the usage `h1`); repeat in
light and dark, at 1440 and 390 px, moving through the tab, the page and the first providers tab with the
keyboard only.

## Deviations and flagged decisions

- `DECISION FLAGGED FOR REVIEW: ran the ui gate with an absolute `--include` path vs the literal line of
  checks.md — the Angular builder globs with cwd `src/frontend/src`, and tinyglobby matches no pattern that
  crosses two `../` hops, so `'../../plugins/usage/src/ui/**/*.spec.ts'` finds no file. The absolute path
  selects exactly the same four spec files.
- `DECISION FLAGGED FOR REVIEW: updated `tokens-css.test.ts` to accept the apexcharts override vs removing
  the entry from `angular.json` — the entry came with the Apex rewrite (`d22f521a`), the charts of the
  plugin draw through it, and it is a component override, not a token entry, so the "no for-angular tokens"
  rule keeps its meaning with it listed.
- `DECISION FLAGGED FOR REVIEW: removed the moved folder from `B3_FOLDERS` vs repointing the B3 test at
  `plugins/usage` — the plugin's structure test (C47, C48) already enforces the same standards there; a
  second copy of the rules would drift.

## For other tracks

- `tests/unit/structure/agents-module-map.test.ts` C7 fails since `plugins/voice` appeared: the module map
  of the root `AGENTS.md` must list the new plugin folder (the test expects 33 directories, there are 34).
  It belongs to whoever adds `plugins/voice`; no file of this track touches it.
- `tests/unit/frontend/harness-ui/checkbox-switch-css.test.ts` fails on the base commit already (the
  baseline of this report); not this track's.
- `npm run lint` over the whole tree reports ~7800 errors, all of them in `angular-lib/**` (git-ignored
  build output). If the owner wants `npm run lint` green as a gate, the lint ignore list needs
  `angular-lib/`.

## Tokens

- Track A (this implementer, both runs): not available.
