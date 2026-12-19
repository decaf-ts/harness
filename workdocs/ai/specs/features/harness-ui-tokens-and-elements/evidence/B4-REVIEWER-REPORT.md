# B4 reviewer report

Reviewer task: `working/harness-ui-b4-reviewer.md` (page id
`01a28bc0-7c79-7581-819f-ce76ac450257`, read with `memory_read_page`, `truncated: false`,
816 chars), which substitutes B3 -> B4 in `working/harness-ui-b3-reviewer.md` (page id
`01a28bac-c566-77d0-b5f8-b6e0e89bc6ff`, `truncated: false`, 2708 chars). Scope is batch B4 only:
commit `b94322c` (diff `578546b..b94322c`); S1 and B1-B3 were not re-reviewed.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Base under review: `578546b549f7dda032da1ef72c078887777679c2` (`DECAF-895 fix(ui-harness): batch B3 review round 1`)
- Head under review: `b94322ca00dd627b8ea6ec8a0e24c195f7210ec2` (`DECAF-895 refactor(ui-harness): batch B4 native elements and standards`)
- Diff: 29 files, 3221 insertions(+), 2764 deletions(-)
- Working tree: no tracked modifications (`git status --porcelain` lists only pre-existing untracked
  evidence/report artifacts plus this report). No code or spec file was edited by this review.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1 with exactly the 3 accepted baseline `ERROR` blocks (`ERROR` lines = 3): `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; 0 new errors, no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | `Test Suites: 1 failed, 4 passed, 5 total`; `Tests: 2 failed, 60 passed, 62 total` (1.304 s); only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b4-standards.test.ts` 6/6 passed; `b1/b2/b3-standards.test.ts` passed |
| Scoped eslint | `git diff --name-only 578546b..b94322c -- '*.ts' \| xargs ./node_modules/.bin/eslint` | exit 0 |
| Scoped spec typecheck | `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` | exit 2 from pre-existing errors (14, all `src/app/components/shell/root-shell.component.spec.ts` TS2339/TS2344); 0 errors in B4/studio files (studio specs are outside `tsconfig.spec.json` include, accepted environment) |
| Standards greps (§7) | BEM `__`/`--`, `is-`/`has-`, `ct-/pe-/dsw-/dsl-/dcfh-`, inline `styles:`/`template:`, `style=`, `[style.`, non-`ngx-decaf-*` selector, missing `theme.ts`, hex/rgb/oklch literals, `prefers-color-scheme`, `dsw-`/`dcfh-`/`@theme` over the 4 B4 folders | zero matches in every grep |
| Native-element grep | `<button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend\b` over the 4 B4 folders (non-spec HTML) | zero matches; no native leftovers (B4 `### Native leftovers` = none) |
| `data-testid` counts | per-folder `data-testid` count vs base `11ac144` (`.ts`/`.html`, specs excluded) | studio 118->118 (hierarchy 59->59: 58 `.html` + 1 `.ts`; agentic 28->28: 27 + 1; editor 14->14; library 11->11; test-bench 6->6); unique static/dynamic testid set base 111 = head 111, none missing, none new |
| Removed-class test grep | every removed BEM/state class token from `578546b..b94322c` grepped over `tests/` and `src/` outside the B4 folders | zero matches (only the `hierarchy-node-has-instructions` testid string, not a class) |
| Scope diff | `git diff --name-only 578546b..b94322c` | exactly the 4 B4 folders (20 files) + 4 `tests/e2e` selector migrations + `tests/unit/frontend/harness-ui/b4-standards.test.ts` + `REPORT.md` + `evidence/B4-IMPLEMENTER-REPORT.md`; zero diff in `AGENTS.md`, `src/frontend`, `src/ui/harness/styles`, `src/ui/primitives`, `plugins`, `src/ui/{agent,gen-ui,slots}`, other harness folders |
| Accessibility scanner (scope) | `python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/a11y_scanner.py src/ui/harness/studio --format json` | 5 files, 15 findings: **12 serious / 3 moderate** — `landmark-no-main` 5, `landmark-no-skip-link` 5, `heading-missing-h1` 2 (`harness-agent-editor.component.html:5`, `harness-agent-test-bench.component.html:3`), `landmark-no-nav` 3 (editor/library/test-bench line 1); zero `aria-live`, label, table or contrast findings |
| Accessibility scanner (global) | `python3 .../a11y_scanner.py src/ui --format text` | 114 files, 430 issues (9 critical / 314 serious / 107 moderate), down from the 495 planner-cutoff baseline; no B4 file in the critical set |
| Contrast checker | `python3 .../contrast_checker.py <fg> <bg>` on the 6 B4 pairs | AA Normal Text PASS all 6: `#ffffff/#5b2ecc` 7.76, `#dc2626/#ffffff` 4.83, `#f87171/#111827` 6.41, `#6b7280/#ffffff` 4.83, `#9ca3af/#030712` 7.93, `#15803d/#f0fdf4` 4.79; resolved OKLCH token mixes used by the B4 themes also >= 4.5:1 (primary-400 `#8476e0` 4.77 on `#111827`; error-700 `#7b1010` 10.92 on white; error-400 `#ef766a` 6.31 on `#111827`; warning-700 `#8f5a0d` 5.78 on white; warning-400 `#ffc178` 11.11 on `#111827`; success-700 `#006a5a` 6.54 on white; success-400 `#78d3bf` 10.03 on `#111827`) |
| Screenshots / visual | `evidence/screens/` absent; development build emits no bundle | `not visually verified` (accepted environment) |

## Requirements verification

### Scope and batch map

- `evidence/STANDARDS.md` §6 B4 row lists exactly the 4 folders under review: `harness/studio`
  (`harness-agent-hierarchy.page`, `harness-agentic-run.page`), `harness/studio/harness-agent-editor`,
  `harness/studio/harness-agent-library`, `harness/studio/harness-agent-test-bench`. All 20 changed
  source files fall inside those folders; the remaining changed files are the 4 migrated e2e files,
  the new `b4-standards.test.ts`, and the two report files. The 2 `## Tokens` lines for B2 fix
  round 1 / B3 inside the `REPORT.md` hunk are the orchestrator edit the task page allows.
- `evidence/ELEMENTS.md` batch B4 lists the 5 element files; all are covered by the 4 folders and
  contain zero remaining target native elements. Allowed native tags left in B4 templates are
  `a`, `form`, `svg`/`path`, headings, `section`/`aside`/`nav`/`header`, lists and text wrappers.
- Theme/component contract: every B4 folder has `theme.ts`; all 5 component/page classes carry
  `@Dynamic()`, an `ngx-decaf-*` selector, `templateUrl` + `styleUrl`; sibling `.html`/`.scss` exist.
  Component `.scss` files are `:host` geometry only (hierarchy adds `height:100%; min-height:0;
  overflow-y:auto; overflow-x:hidden`, library unchanged host overflow rule, rest `display:block`).
- Styling: every B4 `theme.ts` slot is pure Tailwind utilities with `dark:` counterparts for
  palette colours; zero hex/rgb/oklch literals, zero `prefers-color-scheme`, zero `@theme` edits,
  zero `style=`/`[style.*]`/inline `styles:`/`template:`; only the 5 documented non-BEM root hooks
  (`dcf-harness-agent-hierarchy`, `dcf-harness-agentic-run`, `dcf-harness-agent-editor`,
  `dcf-harness-agent-library`, `dcf-harness-agent-test-bench`) remain. `[ngStyle]` is used only for
  the runtime graph coordinates and tree indentation, matching the flagged decision in the report.

### Defect classes from B1-B3 and the B4 extra class (h)

- **(a) ARIA on non-focusable hosts:** zero raw `aria-*`/`role`/`[attr.aria-*]` attributes on any
  `ngx-decaf-*` host in the B4 templates. Button state uses library inputs (`[ariaPressed]`,
  `[ariaLabel]`, `[disabled]`); the hierarchy list `aria-current` goes through
  `HarnessInnerAriaDirective` (`harness-agent-hierarchy.page.html:145`); field error wiring is not
  used on B4 selects. Graph nodes keep `role="treeitem"`/`aria-selected`/`tabindex="0"` on the
  focusable `<li>` (hierarchy); the agentic delegation tree keeps the base template's
  `role="treeitem"` on `<li>` with the now-library button inside (pre-existing structure, see
  notes).
- **(b) Accessible names/labels:** every B4 input/textarea has an `ngx-decaf-label [for]` matching
  the library `[for]` id (`fieldId(...)`, `searchId`, `promptId`); the library search/prompt fields
  use `sr-only` linked labels; every `ngx-decaf-select` has a translated `[placeholder]` giving a
  real `aria-label` (none falls back to `common.select`); every button has visible text, and the
  icon-only reorder buttons carry translated `[ariaLabel]`; decorative glyphs/avatars/dots keep
  `aria-hidden="true"`.
- **(c) Ids:** no authored fixed ids remain; all ids derive from `uid` (`headingId`,
  `editGraphHintId`, `graphHintId` module-counter uid on the hierarchy page; `uid()`-derived
  `fieldId`, `searchId`, `promptId`, and `node-label-<id>` per node) and the create/edit branches
  are mutually exclusive so no duplicate id renders.
- **(d) Duplicate `aria-live`/role:** `b4-standards.test.ts` "names every B4 select and keeps at
  most one aria-live attribute per element" passes; every `role="status"`/`role="alert"` region has
  exactly one explicit `aria-live` on the same element line; scanner reports zero `aria-live`
  findings.
- **(e) Specs/e2e:** hierarchy, agentic and test-bench specs were migrated in-commit to inner
  `button`/`input`/`textarea` queries, `data-slot`/`data-state` selectors and theme slots; the
  scroll/contrast/architecture assertions are preserved (theme slot + host SCSS overflow rules,
  class-list primary/danger checks, AA contrast checks, axe color-contrast run, full deep-link and
  CRUD behavior set; test titles identical base to head). Editor/library specs needed no edit and
  remain compatible (text-based button lookup, slot rendering via forwarded `className`, host-click
  delegation on `ngx-decaf-button`). The 4 e2e files migrate fills to inner controls, publish state
  to `data-state`, removed classes to `data-slot`, and hierarchy selects to combobox/option
  interaction; remaining host `.click()` calls are safe via `DcfButtonComponent.handleHostClick`.
  No removed class or testid remains under `tests/` or `src/`. `b4-standards.test.ts` asserts what
  it claims (non-empty component set, base-commit counts resolved by `git show`, per-tag aria-live
  and select-name checks, uid-derived id patterns).
- **(f)/(h) Docs/JSDoc on changed or added public API:** every added/changed public member and
  theme is documented against its current signature:
  - `HarnessAgentHierarchyPage`: `headingId`, `editGraphHintId`, `graphHintId`, `agentOptions`,
    `addParentOptions`, `addableAgentOptions`, `isCurrent`, `editNodeClass`, `resolvedNodeClass`,
    `fieldId(key)`, `valueOf(value)`, `numberOf(value, fallback)` — all `@param`/`@return` match the
    head signatures; class JSDoc matches behaviour.
  - `HarnessAgenticRunPage`: `agentOptions`, `fieldId(key)`, `valueOf(value)` documented; class
    JSDoc/contract accurate; no changed signatures among the pre-existing public methods.
  - `HarnessAgentEditor`: `fieldId(key)`, `valueOf(value)` documented; class JSDoc updated for the
    external template/theme/`@Dynamic()` and accurate.
  - `HarnessAgentLibrary`: `searchId`, `onSearch(value: unknown)` (was `onSearch(event: Event)`;
    `@param {unknown} value` now matches) and `valueOf(value)` documented; class JSDoc accurate.
  - `HarnessAgentTestBench`: `promptId`, `valueOf(value)` documented; class JSDoc accurate.
  - Themes: `IHarnessHierarchyTheme`/`harnessHierarchyTheme`, `IHarnessAgenticTheme`/
    `harnessAgenticTheme`, `IHarnessAgentEditorTheme`, `IHarnessAgentLibraryTheme`,
    `IHarnessAgentTestBenchTheme` slot docs describe the current utility slots and root hooks (one
    wording note below). READMEs for editor/library/test-bench updated for the library controls,
    new members, data-testid host/inner contract and `data-slot`/`data-state` hooks.
- **(g) WCAG 2.2 AA static pass (`fixing-accessibility` / `baseline-ui`):** no `tabindex` > 0
  (`tabindex="0"` only on the two scrollable graph regions with `role="region"` + label +
  `aria-describedby`, and on the focusable hierarchy treeitems with Enter/Space handlers); error/status
  regions use single explicit live attributes; `focus-visible` outlines kept on buttons, cards,
  links and graph regions; `focus:outline-hidden` on inputs always paired with
  `focus:ring-3`/`focus:border-*`; icon buttons are `h-7 w-7` (28 px) and small buttons `min-h-6`
  (24 px); no `h-screen`, no new motion beyond a 150 ms colour transition on graph nodes
  (pre-existing), the dotted canvas uses the pre-existing radial-gradient placeholder with palette
  CSS variables. Scanner real findings are the 15 fragment landmark/heading checks triaged
  line-accurately in `REPORT.md`; zero unresolved real Critical/Serious WCAG 2.2 A/AA violation;
  contrast pairs and actual token mixes pass AA in light and dark (ratios above).
  `reduced-motion`-sensitive additions: none.

### Skills rerun at head

- Global `accessibility-audit`: `a11y_scanner.py src/ui/harness/studio --format json` (5 files, 15
  findings, 12 serious / 3 moderate) and `src/ui --format text` global baseline (114 files, 430
  issues: 9/314/107); `contrast_checker.py` on the 6 representative pairs (all AA PASS) plus
  OKLCH-mix verification of the palette tokens actually used in the B4 themes (all >= 4.5:1).
  False positives are the fragment-level landmark/heading checks on components/route views embedded
  in the app shell (`landmark-no-main`/`landmark-no-skip-link`/`landmark-no-nav` at line 1,
  `heading-missing-h1` in editor:5 and test-bench:3).
- Boosters `fixing-accessibility` and `baseline-ui`: static pass over every changed B4 template,
  `theme.ts` and SCSS per the checklist above; no motion, colour, layout or empty-state regression
  found.
- Component specs cannot execute in this environment (accepted baseline `BUG-17-12-2026-05`);
  compile gate is the scoped `tsc -p tsconfig.spec.json --noEmit` filtered (0 touched errors) and
  the Jest `Run ui` group.

## Notes (non-blocking)

- **Test-bench theme slot wording.** `harness-agent-test-bench/theme.ts:28-29` still describes
  `input` as "Native prompt input surface" and `button` as "Native run button fill"; the slots now
  style the inner native `input`/`button` of the library controls via forwarded `className`, so the
  description is not factually wrong; reword to "prompt input"/"run button" in a later cleanup.
- **Unused import.** `DcfInputFieldComponent` is imported (and in `imports`) in
  `harness-agentic-run.page.ts:20,90` but the template uses only select/text-area/label/button;
  eslint passes; harmless.
- **Legacy dark attribute in hierarchy contrast spec.** `harness-agent-hierarchy.page.spec.ts:867,916`
  still sets `document.body[data-ds-dark-theme]`, while Tailwind `dark:` now keys on
  `.dcf-palette-dark`; the dark claim is still pinned by the `dark:bg-primary-500` /
  `dark:text-white` slot assertions and the 7.76 contrast check (same pair in both themes), so the
  test stays meaningful, but the axe color-contrast pass under that stale attribute evaluates the
  light variables only.
- **Literal palette fallbacks in contrast assertions.** The hierarchy contrast spec checks
  `#dc2626/#ffffff` and `#f87171/#111827` (4.83 / 6.41); the actual `error-700`/`error-400` OKLCH
  mixes used by `buttonDanger` measure `#7b1010` (10.92 on white) and `#ef766a` (6.31 on
  `#111827`), so no real WCAG miss; token-derived pair coverage lives in S1 `tokens-css.test.ts`
  `[C7]`/`[C29]`.
- **Pre-existing agentic treeitem structure.** `harness-agentic-run.page.html:156-163` keeps
  `role="treeitem"`/`aria-selected` on a non-focusable `<li>` with the focusable library button
  inside; the base inline template had the same `<li><button>` structure, so it is carried over,
  not newly introduced; no scanner finding.
- **Pre-existing Angular spec i18n import.** Both studio page specs import
  `../../lib/i18n/data/en.json`, absent in this checkout, and studio specs are outside
  `tsconfig.spec.json` include; unchanged from base (accepted environment).
- **E2E combobox index shift.** `tests/e2e/p9v-ui-live-studio.e2e.ts` UI-139 now selects
  `options.nth(1)`; the old `selectOption({ index: 1 })` picked the first real agent because the
  placeholder was option 0. The test asserts no root identity and the create still succeeds with a
  valid selected agent; coherent.
- **Visual verification** remains `not visually verified` per the accepted environment (no
  screenshots directory; build emits no bundle; dev server 4210 untouched).
- **`## Tokens`:** B4 implementer `### Tokens` line is present in the appended report
  ("not available"); the `REPORT.md` `## Tokens` B4 line is the orchestrator's to fill per the task
  page. Reviewer token counts: `not available` (delegate harness exposes no token usage).

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B4-REVIEWER-REPORT.md`.
- Documented symbols checked: `HarnessAgentHierarchyPage` (`headingId`, `editGraphHintId`,
  `graphHintId`, `agentOptions`, `addParentOptions`, `addableAgentOptions`, `isCurrent`,
  `editNodeClass`, `resolvedNodeClass`, `fieldId`, `valueOf`, `numberOf`, class/theme JSDoc);
  `HarnessAgenticRunPage` (`agentOptions`, `fieldId`, `valueOf`, class/theme JSDoc);
  `HarnessAgentEditor` (`fieldId`, `valueOf`, class JSDoc); `HarnessAgentLibrary` (`searchId`,
  `onSearch(value)`, `valueOf`, class JSDoc); `HarnessAgentTestBench` (`promptId`, `valueOf`,
  class JSDoc); `IHarnessHierarchyTheme`/`harnessHierarchyTheme`,
  `IHarnessAgenticTheme`/`harnessAgenticTheme`, the editor/library/test-bench theme docs and
  READMEs.
- Accessibility skill rerun results: global `accessibility-audit` scanner over
  `src/ui/harness/studio` = 5 files, 15 findings (12 serious / 3 moderate), fragment-level
  landmark/heading false positives triaged line-accurately in `REPORT.md`; global `src/ui` baseline
  = 430 issues (9/314/107), below the 495 cutoff; `contrast_checker.py` AA Normal Text PASS 6/6,
  plus resolved palette token pairs all >= 4.5:1; boosters `fixing-accessibility` and `baseline-ui`
  static pass clean; visual verification `not visually verified`.
- Token report: implementer B4 line present (`not available`); reviewer token counts:
  `not available`.
- Gates match the accepted environment baseline (3 baseline TS errors in `ng build`, 2 accepted
  `tokens-css.test.ts` failures in Jest); standards greps, native grep, testid parity, removed-class
  grep and scope diff clean; all defect classes (a)-(h) verified with only non-blocking notes; no
  blocking finding.

VERDICT: APPROVED
STATUS: DONE
