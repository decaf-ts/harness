# Tooltip titles on the 44 pending icon buttons — implementer report

Commit: `c624f4cab` (`DECAF-895 tooltip titles on the 44 pending icon buttons`), which carries the change, specs, docs and this report (the commit id line itself updated in a follow-up docs commit).

## What changed

- Replaced the native `title` / `[title]` / `[attr.title]` of 41 of the 44 icon-only buttons
  listed in `PENDING` of `tests/unit/structure/icon-button-tooltips.test.ts` with
  `[ngx-decaf-tooltip]="{ text: ..., limit: 0, position: 'bottom' }"`, using the same
  icon-only detection as the structure test. Every other `title` stays.
- Added `DcfTooltipDirective` (from `@decaf-ts/for-angular`) to the `imports` of each
  component whose template changed.
- Existing `aria-label` / `[ariaLabel]` kept on every changed button; no button needed
  a new name.
- READMEs updated where they said the button names itself with a native `title`:
  `chat/message-actions`, `chat/at-file-picker`, `chat/reference-text`,
  `workspaces/info`.
- Specs that asserted the old native `title` attribute now assert the new behaviour:
  no `title`, `dcf-tooltip-parent` class, and the balloon text on hover:
  - `chat/message-actions.component.spec.ts`
  - `chat/reference-chip.component.spec.ts` (remove button)
  - `chat/reference-text.component.spec.ts` (C18 skill button)
  - `core/artifact-diff.component.spec.ts` (GP-C10, GP-F1)
  - `workspaces/info.component.spec.ts` (C17: no tooltip with no session; tooltip with one)
- `PENDING` emptied down to the one documented exception below.

## Left out on purpose

`plugins/files/src/ui/components/tab/tab.component.html` keeps 3 buttons with their
native `[attr.title]` and stays in `PENDING` (count 3): the file-view controls
**reload**, **split** and **toggle navigator** (`#fileControlsTpl`). The existing spec
`tab.component.spec.ts` — "the file view holds no tooltip that would widen its scroll
box" — forbids any `[ngx-decaf-tooltip]` inside `[data-testid="workspace-files-file-view"]`,
and these three render inside that view's header/trailing slot. The other 6 buttons of
that template (outside the file view) moved to the kit tooltip.

## Gates

- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`: passed (no output).
- `npm run test:frontend -- <26 specs of the changed components and consumers>`: after
  updating the 5 specs above that asserted the old `title`, 5 failed specs re-run green
  (97/97 tests). Full changed-spec run before the spec updates: 605 passed, 6 failed —
  all 6 were old-`title` assertions; the tab file-view spec passed with the 3 buttons
  kept native.
- `npx eslint <changed .ts files>`: "ESLint: No issues found".
- `npx vitest run tests/unit/structure`: 45 files passed, 1 known failure
  (`tests/unit/structure/ui-skill.test.ts`, "generator is too old"), 609/610 tests passed,
  including `icon-button-tooltips.test.ts` (2 passed).
- `graphify update .` run before committing: no tracked changes under `graphify-out/`.

## Decisions

DECISION FLAGGED FOR REVIEW: kept native `title` on the 3 file-view controls (reload,
split, toggle navigator) vs converting them to the kit tooltip — the existing spec
forbids any tooltip inside the file view because it would widen its scroll box; per the
task instructions the rule is kept and those buttons stay listed in `PENDING`.

STATUS: DONE
