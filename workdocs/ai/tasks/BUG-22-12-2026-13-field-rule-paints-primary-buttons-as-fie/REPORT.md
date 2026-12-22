# BUG-22-12-2026-13-field-rule-paints-primary-buttons-as-fie

**Base commit:** f1389a6 (task commits: `325b868`, `65ff073`, `e7bc00d`; the branch also carries other tasks' commits.)

## Playbook: small-fix

## Root cause

The shared field rule in `src/frontend/src/global.scss` selected
`[class~="cursor-pointer"][class~="min-h-9"][class~="border"]` to reach the library select box
(`combo` + the caller's `className`). Every `ngx-decaf-button` in our themes renders a native
`<button>` (or `<a>` when given `href`) with those three classes, so the unlayered rule painted
their background, border and text with the field tokens. The primary buttons lost their solid
primary fill (light: white; dark: elevated gray) and every ghost/Link/entry button got the field
surface. Fields themselves (`input.border`, `textarea.border`, `select`,
`.appearance-none.border`, `.dcf-searchbar-shell`, and the select box) were the intended targets.

## Decision

Fix once in `src/frontend/src/global.scss` (the shared stylesheet that owns the rule), not in each
theme. The class heuristic cannot express "select box" by element alone because the select box is
a plain `div`; the rule excludes the native `<button>` and `<a>` that `ngx-decaf-button` renders via
`:where(:not(button, a))`. `:where` keeps the selector's zero-type specificity so the later
transparent select-trigger rule (`[class~="min-h-9"][class~="border"] [role="combobox"]`) still
wins; a plain `:not(button, a)` raised the specificity by one type selector and re-bordered the
inner combobox (caught by the live field measurements, fixed in `e7bc00d`).

## Files to change

- `src/frontend/src/global.scss`
- `tests/unit/frontend/harness-ui/field-rule-buttons-css.test.ts`
- `workdocs/ai/tasks/BUG-22-12-2026-13-field-rule-paints-primary-buttons-as-fie/` (`REPORT.md`,
  `REVIEWER-PROMPT.md`, `evidence/`)

## Regression test

required: `tests/unit/frontend/harness-ui/field-rule-buttons-css.test.ts` compiles the global
stylesheet with the existing `compile-global-styles.mjs` helper, extracts the field rule's selector
list and checks selector matching against real class strings with jsdom: the library select box and
a real `input.border` still match; primary and ghost buttons (`<button>`) and the anchor form of
`ngx-decaf-button` (`<a>`) do not. Fails at its own commit (`325b868`), passes at the fix commits.

## Complexity

2/10: one selector in one stylesheet, no API or markup change; affects every button and select
box the shared rule reaches.

## Resolution

### Commits

- `325b868` `DECAF-895 test(ui): reproduce the field rule painting buttons as fields` — the
  failing stylesheet suite (`1 failed, 2 passed of 3`; the button assertion receives `true`).
- `65ff073` `DECAF-895 fix(ui): stop the field rule from painting buttons` — the exclusion in the
  field rule.
- `e7bc00d` `DECAF-895 fix(ui): keep the select trigger transparency over the field rule` — wraps
  the exclusion in `:where` to keep the inner select trigger transparent.
- This report + `REVIEWER-PROMPT.md` + `evidence/` in the closing docs commit.

### What changed at which layer and why

At `src/frontend/src/global.scss:459` the field selector is now
`[class~="cursor-pointer"][class~="min-h-9"][class~="border"]:where(:not(button, a))`. The shared
field rule is the narrowest layer: the classes are applied by the harness themes through
`ngx-decaf-button` and `ngx-decaf-select`, and all other field selectors in the same rule are
unchanged. The nearby card rule, neutral border/text rules and the fixes of `819a224`, `25b0cfb`,
`8180231` and `b81b4c3` are untouched.

### What the old selector matched and what the new selector matches

On the two real screens (live DOM at `evidence/after-measurements.json`):

- **Old selector** matched the projects page buttons `projects-new`, `project-edit-<alpha>`,
  `project-edit-<beta>`, `projects-inspector` (native `<button>` of `ngx-decaf-button`) and the
  project settings button `settings-edit`, plus the select box `div[settings-project-select]`
  (`ngx-decaf-select`'s `combo` + `fieldControl`).
- **New selector** matches the select box `div[settings-project-select]` and neither button; the
  matching field rule keeps `input.border`, `textarea.border`, `select`,
  `.appearance-none.border:not(input, button)` and `.dcf-searchbar-shell`.

App-wide by the theme class strings (`src/ui/harness/**/theme.ts`):

- **Buttons that lose the field paint** (all rendered as `<button>` by `ngx-decaf-button`):
  `harness-projects-page` (`button`, `buttonGhost`, `link`, `inspectorAction`),
  `harness-project-settings` (`button`, `buttonGhost`), `providers` (`button`),
  `runners` (`button`, `quietButton`), `graph-canvas` (`button`, `buttonGhost`, `zoomButton`,
  `zoomValue`), `harness-workspaces-page` (`entry`, `entryDirectory`, `workspaceItem`,
  `workspaceActive`), `harness-workspace-files-tab` (reuses `entry`/`entryDirectory`) and
  `workspaces/theme.ts` (`session`, `sessionActive` via `SESSION_BASE`).
- **Select boxes still matched**: any `ngx-decaf-select` whose className carries `min-h-9` and
  `border` — `harness-workspace-picker` `select`, `harness-project-settings` `fieldControl`,
  `harness-projects-page` `fieldControl`, and `providers` `input` (selects in the providers page
  and provider manager). Selects without those two classes (`board` `min-h-8`, `integrations`
  `min-h-8`, `studio` `min-h-8`, `scoped-*` `min-h-[34px]`, workflow/board default) were not
  matched before and are not matched now; native `<select>` stays covered by the `select` selector.

### Proofs (verbatim)

Failing test at base (`325b868`, before the fix):

```
FAIL tests/unit/frontend/harness-ui/field-rule-buttons-css.test.ts
  shared field rule
    ✓ still paints the select box of a library select (42 ms)
    ✓ still paints a real input field (9 ms)
    ✕ does not paint buttons of the harness themes as fields (18 ms)

  ● shared field rule › does not paint buttons of the harness themes as fields

    expect(received).toBe(expected) // Object.is equality

    Expected: false
    Received: true

      46 |
      47 |   it("does not paint buttons of the harness themes as fields", () => {
    > 48 |     expect(matches("button", PRIMARY_BUTTON)).toBe(false);
         |                                               ^

Test Suites: 1 failed, 1 total
Tests:       1 failed, 2 passed, 3 total
```

Stylesheet suites at final head (`e7bc00d`):

```
Test Suites: 7 passed, 7 total
Tests:       61 passed, 61 total
```

Command: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest
tests/unit/frontend/harness-ui/field-rule-buttons-css.test.ts
tests/unit/frontend/harness-ui/toned-border-css.test.ts
tests/unit/frontend/harness-ui/primary-fill-text-css.test.ts
tests/unit/frontend/harness-ui/invalid-field-css.test.ts
tests/unit/frontend/harness-ui/checkbox-switch-css.test.ts
tests/unit/frontend/harness-ui/menu-overrides.test.ts
tests/unit/frontend/harness-ui/tokens-css.test.ts` (`toned-border` guards `819a224`,
`primary-fill-text` guards `25b0cfb`, `invalid-field` guards `8180231`/`b81b4c3`).

ESLint on the changed test: `npx eslint tests/unit/frontend/harness-ui/field-rule-buttons-css.test.ts --no-warn-ignored`
→ `ESLint: No issues found` (exit 0).

Live proof (isolated API on 4631, Angular dev server on 4632, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`,
`HARNESS__LLM__PROVIDER=mock`, scratch copy of the tree with the probe hook):
`evidence/before-measurements.json` vs `evidence/after-measurements.json`. Selected values:

```
projects-wide-light newButton
before: {"background":"oklch(1 0 0)","color":"rgb(18, 18, 18)","borderTop":"oklch(0 0 0 / 0.08)"}
after:  {"background":"oklch(0.24 0 0)","color":"oklch(0.97 0 0)","borderTop":"oklch(0.204 0 0)"}

projects-wide-dark newButton
before: {"background":"oklch(0.3 0.002 250)","color":"rgb(244, 245, 246)","borderTop":"oklch(1 0 0 / 0.07)"}
after:  {"background":"oklch(0.9 0.002 250)","color":"oklch(0.21 0.002 250)","borderTop":"oklch(0.9 0.002 250)"}

settings-wide-light editButton
before: {"background":"oklch(1 0 0)","color":"rgb(18, 18, 18)","borderTop":"oklch(0 0 0 / 0.08)"}
after:  {"background":"oklch(0.24 0 0)","color":"oklch(0.97 0 0)","borderTop":"oklch(0 0 0 / 0.08)"}

settings-wide-dark editButton
before: {"background":"oklch(0.3 0.002 250)","color":"rgb(244, 245, 246)","borderTop":"oklch(1 0 0 / 0.07)"}
after:  {"background":"oklch(0.9 0.002 250)","color":"oklch(0.21 0.002 250)","borderTop":"oklch(1 0 0 / 0.07)"}
```

Real field on project settings (workspace picker select box: normal, focused, invalid), identical
before and after in both palettes and widths (`before-measurements.json` and
`after-measurements.json`):

```
normal  wide-light  box background oklch(1 0 0) border oklch(0 0 0 / 0.08); combo transparent
focused wide-light  box border oklch(0.64 0 0); combo border oklch(0.64 0 0), background transparent
invalid wide-light  box border rgb(157, 0, 6); combo aria-invalid true, transparent; invalid hint present
normal  wide-dark   box background oklch(0.3 0.002 250) border oklch(1 0 0 / 0.07); combo transparent
focused wide-dark   box border oklch(0.62 0.002 250); combo border oklch(0.62 0.002 250), transparent
invalid wide-dark   box border rgb(251, 73, 52); combo aria-invalid true, transparent; invalid hint present
```

The 12 focused/invalid/normal field PNGs are byte-identical before/after for 11 of 12; the wide-dark
focused PNG differs by 23 of 20,646 pixels (focus-ring anti-aliasing timing), with identical
computed colours.

### Evidence

`evidence/`: `before-*` and `after-*` screenshots of the projects page and project settings at
1440 (`wide`) and 390 px (`narrow390`), light and dark; `before-*`/`after-*` field normal, focused
and invalid states; `before-measurements.json`, `after-measurements.json`; `probe.cjs`;
`REPRO.md`.

### Deviations and difficulties

- The app shell has no `/projects` route wired in `AppRoutes.ts` (the projects plugin contributes
  the page server-side only), so the real `HarnessProjectsPage` and `HarnessProjectSettings`
  components were mounted in the running app through a `src/main.ts` probe hook, as the prior
  `BUG-22-12-2026-09`/`-10` evidence did. The isolated API supplied real `/projects` and
  `/workspaces` data.
- The first fix commit raised selector specificity and made the inner select trigger opaque; the
  live measurement caught it and `e7bc00d` restored the specificity with `:where`.
- Documented symbols: none (`src/frontend/src/global.scss` comment updated for the selector and
  test comments only; no TypeScript/JSDoc/PHPDoc symbols changed).

DECISION FLAGGED FOR REVIEW: excluding the native `button` and `a` elements with
`:where(:not(button, a))` in the shared selector vs rewriting every matched theme slot to drop the
`cursor-pointer min-h-9 border` combination — the shared selector is one place, covers every button
matched today plus future ones, and keeps the select box; the theme split would touch ~15 theme
strings and risk missing new ones.

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE
