# BUG-22-12-2026-19-project-avatar-and-selected-block-text-low-contrast

**Base commit:** `76dae84` (task commits: `800472e` test, `1f0fac9` fix, plus the report/evidence commit)

## Playbook: bug-fix

## Root cause

1. `HarnessProjectsPage` mark/avatar tones in
   `src/ui/harness/projects/harness-projects-page/theme.ts` set white text on `dark:bg-error-500`
   and `dark:bg-warning-500`; in dark mode those semantic bases are the lighter `--dcf-color-*`
   values (`#fb4934`, `#f06445`), giving 3.44:1 and 3.18:1. The success tone had the same defect
   (`dark:bg-success-500`, `#4ade80`, 1.74:1); the bug report had not measured it. The `-600`
   step (`color-mix(in oklch, base 85%, black)`) gives 5.09:1 error and 4.73:1 warning; success
   needs `-700` in dark (5.19:1) because its dark base is brighter.
2. `HarnessWorkflowCanvas` selected node (`nodeActive`) uses `dark:bg-primary-500/[0.12]` over
   the canvas frame; the kind tag (`nodeKind`) uses the muted text token
   (`text-gray-500 dark:text-gray-400`, resolved by the global rule to `--dcf-harness-fg-muted`,
   `oklch(0.72 0.002 250)`), which measures 4.09:1 on the selected tint (`bg [65,66,66]`,
   `fg [164,165,166]`).

Both confirmed live (`evidence/before-measurements.json`). No competing hypothesis: the theme
strings are the only source of those colours.

## Decision

1. Projects: fix the palette tone strings in `markTones` — `bg-warning-600` and `bg-error-600`
   for both palettes (no dark override) and `bg-success-600 dark:bg-success-700`; primary keeps
   `bg-primary-600 dark:bg-primary-500` because the app-wide primary contrast override paints
   its text with `--dcf-harness-color-primary-contrast` (13.17:1 dark, 16.44:1 light); gray
   unchanged (4.84:1 dark, 7.56:1 light). The mark and member avatar share `markTones` via
   `projectMarkTone`, so one change covers both.
2. Workflow canvas: add a selected-only theme slot `nodeKindActive` used when `entry.selected`
   is true, with `text-[var(--dcf-harness-fg-muted)]` in light and
   `dark:text-[var(--dcf-harness-fg)]` in dark (9.24:1 on the measured selected tint). The
   unselected `nodeKind` stays muted (6.46:1 dark, 6.58:1 light). Using the token utility also
   avoids the unlayered global `text-gray-500` override that pinned the old colour to the muted
   token in both palettes.

## Files to change

- `src/ui/harness/projects/harness-projects-page/theme.ts`
- `src/ui/harness/workflow/harness-workflow-canvas/theme.ts`
- `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.html`
- `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.spec.ts`
- `src/ui/harness/workflow/harness-workflow-canvas/README.md`
- `tests/unit/frontend/harness-ui/mark-and-selected-block-contrast.test.ts`
- `workdocs/ai/tasks/BUG-22-12-2026-19-project-avatar-and-selected-block-text-low-contrast/`
  (`REPORT.md`, `REVIEWER-PROMPT.md`, `evidence/`)

## Regression test

required: `tests/unit/frontend/harness-ui/mark-and-selected-block-contrast.test.ts`:
- for every `markTones` entry and both palettes, resolves the effective background class
  against a measured RGB table (from the live compiled Tailwind styles), computes WCAG relative
  luminance and asserts contrast of white (or the primary contrast token for primary) ≥ 4.5;
  unknown/unsafe classes fail explicitly;
- for the selected workflow block, reads the dark `nodeKindActive` token from `theme.ts` and
  asserts its `dark:text-[var(--dcf-harness-fg)]` and computed contrast ≥ 4.5 on the measured
  selected tint `[66,66,66]`, while the previous muted token is < 4.5 (4.13) on that tint.

Fails at `800472e`, passes at `1f0fac9`.

## Complexity

3/10: two theme files, one template conditional, one theme slot and its spec assertion; no API
or contract change beyond the added `nodeKindActive` theme slot; primary/gray tones untouched.

## Resolution

### Commits

- `800472e` `DECAF-895 test(ui): reproduce the low-contrast mark initials and selected block label`
- `1f0fac9` `DECAF-895 fix(ui): raise mark initials and selected block label contrast to AA`
- Report, `REVIEWER-PROMPT.md` and `evidence/` in the closing docs commit.

### What changed at which layer and why

At `src/ui/harness/projects/harness-projects-page/theme.ts` `markTones` became:

```ts
  markTones: [
    'bg-primary-600 dark:bg-primary-500',
    'bg-success-600 dark:bg-success-700',
    'bg-warning-600',
    'bg-error-600',
    'bg-gray-600 dark:bg-gray-500',
  ],
```

At `src/ui/harness/workflow/harness-workflow-canvas/theme.ts` added `nodeKindActive`:

```ts
  nodeKindActive:
    'text-[10px] font-bold tracking-[0.05em] text-[var(--dcf-harness-fg-muted)] uppercase dark:text-[var(--dcf-harness-fg)]',
```

and the template's kind span now binds
`[class]="entry.selected ? theme.nodeKindActive : theme.nodeKind"`. Interface, JSDoc property
list and the theme-contract spec assertion were updated; README records the contrast rule.

### Proofs (verbatim)

Failing test at `800472e`:

```
FAIL tests/unit/frontend/harness-ui/mark-and-selected-block-contrast.test.ts
  ✕ keeps white initials at 4.5:1 or better on every mark tone in both palettes
    unknown or unsafe mark background "bg-success-500" in bg-success-600 dark:bg-success-500
  ✕ keeps the selected workflow block kind label at 4.5:1 or better in dark mode
    workflow theme slot nodeKindActive not found
Tests:       2 failed, 2 total
```

At the fix head (`1f0fac9`):

```
PASS tests/unit/frontend/harness-ui/mark-and-selected-block-contrast.test.ts
  ✓ keeps white initials at 4.5:1 or better on every mark tone in both palettes
  ✓ keeps the selected workflow block kind label at 4.5:1 or better in dark mode
Test Suites: 1 passed, 1 total
Tests:       2 passed, 2 total
```

Affected component specs (scratch copy of tree at `HEAD`+fix, `npm run test:frontend --` for
`harness-workflow-canvas.component.spec.ts` and `harness-projects-page.component.spec.ts`):
`Test Files 2 passed (2) / Tests 58 passed (58)`.

Live measurements (`evidence/before-measurements.json` vs `after-measurements.json`):

```
projects-wide-dark before: GC 3.18 | RC 3.44 | YC 1.74 | BE 13.17 | SC 4.84
projects-wide-dark after:  GC 4.73 | RC 5.09 | YC 5.19 | BE 13.17 | SC 4.84
workflow-wide-dark before: command(selected) 4.09 (bg 65,66,66 / fg 164,165,166), llm 6.46
workflow-wide-dark after:  command(selected) 9.24 (bg 65,66,66 / fg 244,245,246), llm 6.46
```

Light mode values unchanged before/after; narrow390 repeats the dark values.

### Evidence

`evidence/`: `before-bug19-*` and `after-bug19-*` screenshots (projects and workflow, 1440/390,
light/dark); `before-measurements.json`, `after-measurements.json`; `probe.cjs`; `REPRO.md`.

### Deviations and difficulties

- Fixed the success mark tone as well (`bg-success-500` dark 1.74:1), found by the same
  measurement and regression test though the bug file named only error/warning; it is the same
  cause and the same line (`markTones`).
- `/projects` and `/studio/workflows` are not routed in this client, so the live proof mounts the
  real components through the scratch-copy probe hook (same technique as BUG-22-12-2026-13).
- Documented symbols: `IHarnessWorkflowCanvasTheme` / `harnessWorkflowCanvasTheme` (added
  `nodeKindActive` slot with JSDoc `@property`); `HarnessWorkflowCanvas` spec theme assertion
  and README updated. No other JSDoc changed.

DECISION FLAGGED FOR REVIEW: adding a selected-only `nodeKindActive` theme slot vs raising the
shared dark muted token (`--dcf-harness-fg-muted`) globally or brightening `nodeKind` for every
node — the selected-only slot fixes the 4.09:1 case without changing unselected nodes or the
app-wide muted palette; the global token bump would affect every muted text in dark mode, and
brightening every node kind label would lose the hierarchy between kind and label. Also flagged:
fixing `bg-success-500` → `dark:bg-success-700` beyond the two tones named in the bug, because
the live measurement showed the same white-initials failure (1.74:1).

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE
