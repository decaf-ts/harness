# BUG-22-12-2026-30-success-coloured-status-texts-are-under

**Base commit:** `9c778373^` (`9c778373` test, `e4f14389` fix, `eb6a41dd` composer ink follow-up,
plus this report/evidence commit)

## Playbook: bug-fix

## Root cause

Theme slots painted success-coloured text with the success *base* token
`--dcf-harness-color-success` (`#16a34a` light, `#4ade80` dark). In light mode that base has
3.16:1 on `--dcf-harness-bg` and 2.82:1 on `--dcf-harness-bg-2`, below WCAG AA (4.5:1); the TOKEN-MAP
WCAG table already documents raw status tokens as non-text in light and points text to the
`*-strong` variants, but no harness text token existed for success (only
`--dcf-harness-color-text-danger` did). The same base used as a fill with white text
(`chat-composer` `background.success`) gave 3.30:1 light and 1.74:1 dark.

Measured live in the built dev client (`evidence/before-measurements.json`): tool status
"Succeeded" 3.16 light (10.1 dark), approval chip "Approved" 2.89 light (7.93 dark), composer
success background white 3.30 light / 1.74 dark; identical at 390 px. Besides the two measured
slots, 22 more `text-[var(--dcf-harness-color-success)]` slots in 14 other theme files carried the
same defect.

## Decision

Add a dedicated success text token `--dcf-harness-color-text-success` (`#166534` light,
6.83 on `bg` / 6.26 on `bg-2`; `#4ade80` dark, keeping the passing dark look) as the success
counterpart of `--dcf-harness-color-text-danger`, and use it for every success-coloured text slot
in the harness themes (24 slots across 15 theme files, including the two measured ones and their
`chat-message`/`chat-reasoning` streaming labels). For the composer `background.success` fill,
add `--dcf-harness-color-text-on-success` (`#041a0c`, 5.50 on light success, 10.41 on dark
success) and use it as the fill ink. Register both tokens in `TOKEN-MAP.md` Table B and update
the token-count assertions in `tokens-css.test.ts`.

## Files to change

- `src/ui/harness/styles/tokens.css`, `src/ui/harness/styles/TOKEN-MAP.md`
- `src/ui/agent/components/chat-message/theme.ts`, `chat-approval/theme.ts`,
  `chat-tool/theme.ts`, `chat-tool-tracker/theme.ts`, `chat-telemetry/theme.ts`,
  `chat-progress/theme.ts`, `chat-reasoning/theme.ts`, `chat-artifact/theme.ts`,
  `chat-artifact-document/theme.ts`, `chat-artifact-diff/theme.ts`,
  `chat-nested-agent/theme.ts`, `chat-composer/theme.ts`
- `src/ui/harness/workspaces/theme.ts`,
  `src/ui/harness/workspaces/harness-workspace-chat/theme.ts`,
  `src/ui/harness/chat/harness-plan-table/theme.ts`,
  `src/ui/harness/chat/harness-decisions/theme.ts`
- pinned class assertions: `chat-tool.component.spec.ts`,
  `chat-tool-tracker.component.spec.ts`, `chat-telemetry.component.spec.ts`,
  `tests/unit/frontend/harness-ui/b15-standards.test.ts`, `b16-standards.test.ts`,
  `tests/unit/frontend/harness-ui/tokens-css.test.ts`
- regression test: `tests/unit/frontend/harness-ui/success-text-contrast.test.ts`
- `workdocs/ai/tasks/BUG-22-12-2026-30-success-coloured-status-texts-are-under/` (this report,
  `REVIEWER-PROMPT.md`, `evidence/`)

## Regression test

required: `tests/unit/frontend/harness-ui/success-text-contrast.test.ts`
- parses `tokens.css` and computes WCAG contrast from the token literals: `color-text-success`
  must be ≥ 4.5:1 on `bg` and `bg-2` in both palettes;
- asserts the measured slots (`toolState.succeeded`, `statusChip.approved`) use
  `text-[var(--dcf-harness-color-text-success)]` and the chip pairing passes in both palettes;
- parses the composer `background.success` slot and resolves its foreground token against the
  success fill per palette, requiring ≥ 4.5:1 (fails on `text-white` 3.30 light / 1.74 dark).

Fails at `9c778373` (token missing, slots on the old class, composer 3.30 light), passes at
`e4f14389` + `eb6a41dd`.

## Complexity

4/10: one token pair plus a mechanical class swap across the theme slots that used the success
base as text, pinned string assertions updated, one new jest test and the token-map bookkeeping.
No component logic, template structure, API or dependency change.

## Resolution

### Commits

- `9c778373` `DECAF-895 test(ui): reproduce the low-contrast success status texts`
- `e4f14389` `DECAF-895 fix(ui): use a dedicated success text token for success-coloured text`
- `eb6a41dd` `DECAF-895 fix(ui): give the composer success fill a dark ink token`
- Report, `REVIEWER-PROMPT.md` and `evidence/` in the closing docs commit.

### What changed at which layer and why

`tokens.css`:

```css
  --dcf-harness-color-text-success: #166534;   /* .dcf-palette-dark: #4ade80 */
  --dcf-harness-color-text-on-success: #041a0c; /* both palettes */
```

`TOKEN-MAP.md` Table B gained the two rows (436 rows, 553 harness names). All
`text-[var(--dcf-harness-color-success)]` slots in the 15 theme files now use
`text-[var(--dcf-harness-color-text-success)]`; the composer slot became:

```ts
    success:
      'bg-[var(--dcf-harness-color-success)] text-[var(--dcf-harness-color-text-on-success)]',
```

The pinned class assertions in the three component specs and `b15`/`b16` follow the new class;
the token-count assertions in `tokens-css.test.ts` (C14/C27) were raised to 553 names / 436 Table
B rows. The first composer attempt (`text-fg dark:text-bg`) was rejected by the existing
`text-contrast-css` guard (a non-variant text token paired with the success fill must pass in
both palettes); the dedicated on-success ink token satisfies it and works in both palettes.

### Proofs (verbatim)

Failing test at `9c778373`:

```
  ● success-coloured text contrast › defines a success text token at 4.5:1 or better on the harness surfaces in both palettes
    token --dcf-harness-color-text-success not found
  ● success-coloured text contrast › uses the success text token for the measured status slots
  ● success-coloured text contrast › pairs the composer success background with an ink at 4.5:1 or better in both palettes
    light composer success foreground contrast 3.30:1 is below 4.5:1
Tests:       3 failed, 3 total
```

At the fix head (`eb6a41dd`):

```
PASS tests/unit/frontend/harness-ui/success-text-contrast.test.ts
PASS tests/unit/frontend/harness-ui/tokens-css.test.ts
PASS tests/unit/frontend/harness-ui/text-contrast-css.test.ts
PASS tests/unit/frontend/harness-ui/b15-standards.test.ts
PASS tests/unit/frontend/harness-ui/b16-standards.test.ts
Test Suites: 5 passed, 5 total
Tests:       63 passed, 63 total
```

Affected Angular specs (`npm run test:frontend --` with the 15 affected component/page specs):
`Test Files 15 passed (15) / Tests 314 passed (314)`.

ESLint on the changed theme/spec files: no issues.

Live measurements (`evidence/before-measurements.json` vs `after-measurements.json`):

```
wide-light:  message 3.16 -> 6.83 | approval 2.89 -> 6.26 | composer 3.30 -> 5.50
wide-dark:   message 10.10 -> 10.10 | approval 7.93 -> 7.93 | composer 1.74 -> 10.41
narrow390-light: message 6.83, approval 6.26, composer 5.50 (same as wide)
narrow390-dark:  message 10.10, approval 7.93, composer 10.41 (same as wide)
```

After colours: message `rgb(22, 101, 52)` light / `rgb(74, 222, 128)` dark; composer ink
`rgb(4, 26, 12)` on `rgb(22, 163, 74)` light and `rgb(74, 222, 128)` dark.

### Evidence

`evidence/`: `before-measurements.json`, `after-measurements.json`, `probe30.cjs`,
`before-bug30-{message,approval,composer}-{wide,narrow390}-{light,dark}.png` and the matching
`after-bug30-*` screenshots.

### Deviations and difficulties

- The swap covers all 24 success-text theme slots (15 theme files), not only the two slots named
  in the bug, because they share the same root cause and the new token is the single replacement
  (`chat-message`/`chat-reasoning` streaming labels, tool/telemetry/progress/chip/diff/plan/
  decisions/workspaces slots). No colour of any other token changed.
- `chat-message/theme.ts` and `harness-workspace-chat/theme.ts` were temporarily modified by
  another parallel delivery (`command` role work) when bug 30 started; the edit waited until
  those commits landed (`45430a5e`) so only clean files were changed. The probe was mounted in a
  scratch copy (`globalThis.__kb` hook in `src/frontend/src/main.ts`, same technique as
  BUG-22-12-2026/-13/-19), not on a routed chat page.
- The composer fill is unused by any template today; it is fixed at the slot so a future
  `background="success"` consumer inherits AA contrast.

DECISION FLAGGED FOR REVIEW: adding a dedicated dark ink token
`--dcf-harness-color-text-on-success` (`#041a0c` in both palettes) for the composer success fill
vs a palette-dependent `text-fg dark:text-bg` pair — the single token resolves in both palettes
and satisfies the existing `text-contrast-css` guard, which requires a non-variant text token
paired with a fill token to pass in both palettes; the pair failed that guard (dark fg on the
dark success fill 1.60:1).

DECISION FLAGGED FOR REVIEW: migrating every success-coloured text slot in the harness theme
files (24 slots in 15 files) vs only the two measured slots (`chat-message` succeeded,
`chat-approval` approved) — all used the same success base as text and failed in light; one
mechanical class swap fixes the class and leaves no sibling slot with the same defect. The
change touches only the class token name in each slot (plus the pinned string assertions that
named the old class).

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE
