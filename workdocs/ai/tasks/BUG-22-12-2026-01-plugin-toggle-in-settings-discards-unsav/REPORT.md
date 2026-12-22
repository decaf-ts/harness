# BUG-22-12-2026-01 plugin toggle in settings discards unsaved text: report

**Base commit:** 5836f06

The branch is shared with parallel deliveries: review this task with `git show 71b04fc` (test) and
`git show 0286bdb` (fix), not with `5836f06..HEAD`.

## Playbook: small-fix

Route: bug, the open `BUG-22-12-2026-01`. Two files, one mechanism, no contract change.

## Root cause

Confirmed. `renderModel` depended on the plugin status and on `modelRevision`: a successful toggle republished
the status and a failed one bumped the revision. Both built a new model instance, and the library renderer
destroys the form for every new `model` reference.

## Decision

Narrowest layer: `MainComponent`. A toggle writes only the `enabled` field of the mounted form. One obvious
shape, no proposals.

## Files to change

src/frontend/src/app/components/main/main.component.ts
src/frontend/src/app/components/main/main.component.spec.ts

## Complexity

2 - one component, reusing the field writer of BUG-21-12-2026-16; no one-way door.

## Regression test

required: `main.component.spec.ts`, "plugin toggle": the form element and the unsaved text survive a toggle and
a failed toggle. No test guarded it.

## Baseline gates

- `NO_COLOR=1 npm run test:frontend -- 'src/app/components/main/main.component.spec.ts'`
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` and `-p tsconfig.spec.json`: only `TS6059` errors
  about files outside `src/frontend`.
- ESLint ignores these paths.

## Resolution

- `renderModel` reads the plugin status untracked, so the instance changes only when a section publishes a model;
  `modelRevision` is gone.
- `applyPluginEnabled` sets the `enabled` field to the refreshed status, or back to the previous one on failure.

Proof before (`evidence/before-spec.txt`): 2 failed, 12 passed. After (`evidence/after-spec.txt`): 14 passed.
Live (`evidence/after-live.txt`, script `evidence/live.cjs`): off, on and a refused request keep the same element
and the text "unsaved text", and the switch shows the right state. Screenshot:
`evidence/after-toggle-off.png`.

Deviations:
- The test commit removes "keeps the submitted values in the form a toggle rebuilds when the refresh failed"
  (BUG-21-12-2026-16): it asserted the rebuild this task removes.
- The fix commit also changes the spec: the switch classes are compared sorted and awaited, because the class
  order changes after a toggle.

Not run: the full frontend suite (forbidden by the dispatch).

Documented symbols: `renderModel`, `applyPluginEnabled`.

## Tokens

- planner: not available
