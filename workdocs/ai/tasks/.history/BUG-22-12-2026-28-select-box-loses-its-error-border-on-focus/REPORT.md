# BUG-22-12-2026-28-select-box-loses-its-error-border-on-focus

**Base commit:** `7b168466^` (`7b168466` test, `1bad78b8` fix, plus this report/evidence commit)

## Playbook: bug-fix

## Root cause

In `src/frontend/src/global.scss` the shared field rule paints the focus border with

```scss
&:not([class*="border-error"], [class*="border-success"]):is(:focus, :focus-within) {
  border-color: var(--dcf-harness-alias-border-focus);
```

The compiled selector for the library select box is
`[class~=cursor-pointer][class~=min-h-9][class~=border]:where(:not(button, a)):not([class*=border-error], [class*=border-success]):is(:focus, :focus-within)`
— specificity `(0,5,0)`. The library select nests the state class (`border-error-500`,
`border-success-500`) on the inner `div[role="combobox"]`, while the outer box carries only the
caller classes (`cursor-pointer min-h-9 border ...`). The box's own `:not(...)` therefore does not
match, and the focus rule `(0,5,0)` beats the later state rule
`[class~=min-h-9][class~=border]:has([role=combobox][class*=border-error])` with specificity
`(0,4,0)`. The error border is replaced by the focus border as soon as the box has focus.

Reproduced live in the built dev client with the real `HarnessWorkspacePickerComponent`
mounted with an unknown stored workspace (`value` `ghost-workspace`, no registered workspaces,
so `isUnknown()` makes the select `error`): light box border `rgb(157, 0, 6)` at rest →
`oklch(0.64 0 0)` focused; dark `rgb(251, 73, 52)` → `oklch(0.62 0.002 250)`
(`evidence/before-measurements.json`). Same values at 390 px.

## Decision

Fix the shared field rule in `src/frontend/src/global.scss` (the one rule that owns the field
focus repaint) by also excluding a box that wraps a state-styled combobox:
`:not([class*="border-error"], [class*="border-success"], :has([role="combobox"][class*="border-error"], [role="combobox"][class*="border-success"]))`.
The later `:has(...)` box rules remain the single painter of the state border, in both palettes
and on focus; no component theme or library change.

## Files to change

- `src/frontend/src/global.scss`
- `tests/unit/frontend/harness-ui/select-state-focus-css.test.ts` (regression test)
- `workdocs/ai/tasks/BUG-22-12-2026-28-select-box-loses-its-error-border-on-focus/` (this
  report, `REVIEWER-PROMPT.md`, `evidence/`)

## Regression test

required: `tests/unit/frontend/harness-ui/select-state-focus-css.test.ts` compiles the global
stylesheets with the same esbuild/Sass/Tailwind pipeline as the app, extracts the compiled focus
selector of the shared field rule, drops its `:is(:focus, :focus-within)` gate and matches it
with jsdom against a real select-box DOM shape: a plain box must match (focus still repaints a
normal select), a box whose inner `[role="combobox"]` carries `border-error-500` or
`border-success-500` must not match, and a box carrying the state class itself must still not
match.

Fails at `7b168466` (`does not repaint a box whose inner combobox carries the error or success
state`: expected false, received true), passes at `1bad78b8`.

## Complexity

2/10: one selector change in one stylesheet rule plus one jest test. No template, component,
library or token change; no API or contract change.

## Resolution

### Commits

- `7b168466` `DECAF-895 test(ui): reproduce the select error border lost on focus`
- `1bad78b8` `DECAF-895 fix(ui): keep the select error border while the box is focused`
- Report, `REVIEWER-PROMPT.md` and `evidence/` in the closing docs commit.

### What changed at which layer and why

`src/frontend/src/global.scss` shared field rule:

```scss
  // The error/success class of a library select sits on the inner `role="combobox"` trigger, not
  // on the box, so also exclude a box that wraps a state-styled combobox from the focus repaint.
  &:not(
      [class*="border-error"],
      [class*="border-success"],
      :has([role="combobox"][class*="border-error"], [role="combobox"][class*="border-success"])
    ):is(:focus, :focus-within) {
    border-color: var(--dcf-harness-alias-border-focus);
    --tw-ring-color: color-mix(in oklch, var(--dcf-harness-alias-border-focus) 30%, transparent);
  }
```

The wrapper box with an invalid picker no longer matches the focus repaint; the
`[class~="min-h-9"][class~="border"]:has([role="combobox"][class*="border-error"])` rule keeps
painting the error border from rest through focus. Plain selects and boxes whose own class
carries the state are unaffected.

### Proofs (verbatim)

Failing test at `7b168466`:

```
  ● shared field rule focus exclusion for library selects › does not repaint a box whose inner combobox carries the error or success state
    Expected: false
    Received: true
Tests:       1 failed, 2 passed, 3 total
```

At the fix head (`1bad78b8`):

```
PASS tests/unit/frontend/harness-ui/select-state-focus-css.test.ts
  shared field rule focus exclusion for library selects
    ✓ still repaints a plain select box on focus
    ✓ does not repaint a box whose inner combobox carries the error or success state
    ✓ keeps excluding boxes that carry the state class themselves
Test Suites: 1 passed, 1 total
Tests:       3 passed, 3 total
```

Related stylesheet suites (unchanged by this fix, run at the fix head):

```
PASS tests/unit/frontend/harness-ui/invalid-field-css.test.ts (3 passed)
PASS tests/unit/frontend/harness-ui/field-rule-buttons-css.test.ts (3 passed)
PASS tests/unit/frontend/harness-ui/toned-border-css.test.ts (5 passed)
```

Live measurements (`evidence/before-measurements.json` vs `after-measurements.json`), box
`border-top-color` of the workspace picker select:

```
before wide-light:  rest rgb(157, 0, 6)  focused oklch(0.64 0 0)
before wide-dark:   rest rgb(251, 73, 52) focused oklch(0.62 0.002 250)
after  wide-light:  rest rgb(157, 0, 6)  focused rgb(157, 0, 6)
after  wide-dark:   rest rgb(251, 73, 52) focused rgb(251, 73, 52)
narrow390 repeats the same values in both phases.
```

### Evidence

`evidence/`: `before-measurements.json`, `after-measurements.json`, `probe28.cjs`,
`before-bug28-picker-{wide,narrow390}-{light,dark}-{rest,focus}.png` and the matching
`after-bug28-*` screenshots.

### Deviations and difficulties

- The picker was mounted through the scratch-copy probe hook (`globalThis.__kb` in
  `src/frontend/src/main.ts`, same technique as BUG-22-12-2026-13/-19) instead of navigating to
  the project settings route; the real `HarnessWorkspacePickerComponent` and its library select
  render with the app styles, and the invalid state comes from `isUnknown()` on the stored id.
- The exclusion uses `:has()`, already required elsewhere in the same stylesheet for the select
  box state border; no new browser baseline.

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE
