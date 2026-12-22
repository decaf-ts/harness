# BUG-22-12-2026-12 plugin switch shows the old status after returning: report

**Base commit:** d10d809

Review with `git show 60b6a1d` (test) and `git show 0cee4e8` (fix); the branch is shared.

## Playbook: small-fix

Route: bug, the open `BUG-22-12-2026-12`. Three files, one mechanism, no contract change.

## Root cause

Confirmed. Leaving the section cleared the published plugin, which bumped `toggleSeq`; the result of the toggle was
then dropped, and the returned form had read the status before the toggle landed.

## Decision

The rule of BUG-21-12-2026-16, round 2, covers it: one operation at a time, held in the page store, and its result
goes to the form on screen. Rows 19 to 23 of the orderings in that report. No proposals.

## Files to change

src/frontend/src/app/components/main/main.component.ts
src/frontend/src/app/components/settings-menu/settings-menu.component.ts
src/frontend/src/app/components/main/main.component.spec.ts

## Complexity

3 - two components, reuses the mechanism of BUG-21-12-2026-16; the risk is in async ordering.

## Regression test

required: `main.component.spec.ts`, "plugin toggle": no test guarded a toggle that ends after leaving and returning.

## Baseline gates

- `NO_COLOR=1 npm run test:frontend -- 'src/app/components/main/main.component.spec.ts'`
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` and `-p tsconfig.spec.json`: only `TS6059` errors about
  files outside `src/frontend`.
- ESLint ignores these paths.

## Resolution

- A plugin accepts one toggle at a time, also on the form returned to. `toggleSeq` and `togglePending` are gone.
- When the toggle ends, `publishToggle` gives the status to the form on screen if it is the same section, loads the
  section again if it was still loading, and leaves another section alone.
- `section` and `reload` are published for every section, because a section without `save` can have the switch.
- A toggle that never answers ends after 30 seconds and the switch moves back.
- The result toast now shows also after leaving the section, as it does for a save.

Proof before (`evidence/before-spec.txt`): 5 failed, 21 passed. After (`evidence/after-spec.txt`): 26 passed.
Live (`evidence/after-live.txt`): the reviewer's five toggle scenarios are `ok`.

Documented symbols: `SettingsToggle`, `resolvedToggle`, `handleRendererEvent`, `applyPluginEnabled`,
`publishToggle`.

## Tokens

- planner: not available
