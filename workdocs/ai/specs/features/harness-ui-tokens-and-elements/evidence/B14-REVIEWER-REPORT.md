# B14 reviewer report

Reviewer task: `working/harness-ui-b13-b14-reviewer.md` (workspace `default`, project `decaf-ts-harness`, page id `01a28c79-5641-7c82-9235-44648c64112c`, `truncated: false`, 1,922 chars). Its substitutions point at `working/harness-ui-b15-reviewer.md` -> `working/harness-ui-b8-reviewer.md` -> `working/harness-ui-b7-reviewer.md` -> `working/harness-ui-b6-reviewer.md` -> `working/harness-ui-b3-reviewer.md` and `working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `23fc38afc7b91a679f020d2fbaecd144daeac19f` (`DECAF-895 refactor(ui-harness): batch B14 decaf standards`), 36 files, 677 insertions, 306 deletions.
- Scope judged: the eight B14 folders (`chat-attachment-input`, `chat-code-block`, `chat-conversation`, `chat-greeting`, `chat-header`, `chat-history`, `chat-history-item`, `chat-icon`), their sibling specs/themes/templates/SCSS/READMEs, `tests/unit/frontend/harness-ui/b14-standards.test.ts`, and `evidence/B14-IMPLEMENTER-REPORT.md` (plus its documentation-only correction to `evidence/B13-IMPLEMENTER-REPORT.md`). Standards-only batch (S3); no native-element swap listed for these folders in `evidence/ELEMENTS.md` section 3.2 beyond allowed `details`/`summary` and `form`.
- `git show --name-only --format= 23fc38a` matches the report file list; the only path outside B14 folders/tests/reports is the B13 evidence report correction (noted below). No `REPORT.md`, shared stylesheet, `angular.json`, or other lane's file is in the commit.
- Other lanes' uncommitted work in the tree (B15 in `chat-message*`, `chat-reasoning`, `chat-structured-object`, etc.; B10 in `gen-ui`) was not edited, staged or judged.
- Reviewer doc-only fixes: none; no documentation-only finding required a commit.

## Blocking findings

### B14-F1 — AA contrast: `dark:...primary-400` pairs in the B14 theme maps fail (R9 / WCAG 2.2 AA)

At head `--color-primary-400` resolves identically in light and dark (`oklch(0.467998 0 0)` = `#5a5a5a`; Chromium probe over `core.css` + `variables.css` + `tokens.css`, see B13 report for the probe output). The B14 lines below were rewritten while removing hooks and kept/introduced failing dark pairs:

- `src/ui/agent/components/chat-header/theme.ts:25-26` — badge `dark:bg-primary-400 dark:text-gray-950` (`#5a5a5a` background, `#030712` text):

```
$ python3 .../accessibility-audit/scripts/contrast_checker.py '#030712' '#5a5a5a' --json
"ratio": 2.92
"level": "AA Normal Text", "required": 4.5, "pass": false
"level": "AA UI Components", "required": 3.0, "pass": false
```

The report's claim `dark 16.38:1` uses `#030712/#e7e8e9`; `#e7e8e9` is the dark `--dcf-harness-color-primary`, not the resolved `--color-primary-400`. Light `bg-primary-600 text-white` remains **17.93** pass.

- `src/ui/agent/components/chat-history-item/theme.ts:33` — active row `dark:border-primary-400` against the dark history surface (`#101828`), ratio **2.57** UI fail (`contrast_checker.py '#5a5a5a' '#101828'`). The active row's `dark:bg-primary-950` is near-black, so the border is the visible active indicator and must meet 3:1.
- `src/ui/agent/components/chat-greeting/theme.ts:43-44` — `iconContainer` `dark:text-primary-400` on `dark:bg-primary-500/10` over `dark:bg-gray-900` ≈ `#121927`: **2.55** text/icon fail; `dark:border-primary-400` against `#101828`: **2.57** UI fail (`contrast_checker.py` outputs). The container is marked decorative (`aria-hidden="true"`) but the pair is copied in the rewritten line and fails both text and UI thresholds; use an AA-safe step.
- `src/ui/agent/components/chat-attachment-input/theme.ts:18` — the hidden file input's `dark:focus-visible:outline-primary-400` on `dark:bg-gray-900` is **2.57** UI fail (the input is `opacity-0`/`sr-only`, so visual impact is limited, but the utility is copied in the rewritten line; bring it to an AA-safe step with the others). The trigger ring `focus-visible:ring-primary-500/20` / `dark:focus-visible:ring-primary-400/30` (`theme.ts:17`) is a pre-existing low-alpha pattern already noted in B7; note below.

**Required output:** replace every failing dark `primary-400` pair with an AA-safe pair, for example `dark:bg-primary-300 dark:text-gray-950` (**5.53**), `dark:border-primary-300` (**4.87** on `#101828`), `dark:text-primary-300` (**4.83** on `#121927`), and `dark:focus-visible:outline-primary-300` (**4.87**); correct the report's dark contrast figures and run `contrast_checker.py` after the change. The same-pair sweep over the B14 folders found no other `dark:*primary-400` entries beyond these and the B13 counterparts.

### B14-F2 — `chat-history` spec queries a non-existent `[data-active="true"]` attribute and fails (R8)

`src/ui/agent/components/chat-history/chat-history.component.spec.ts:244`:

```
expect(element(fixture).querySelectorAll('[data-active="true"]')).toHaveLength(1);
```

No element in the repo renders `data-active`; the B14 template exposes the state as `data-state="active"` on the `<article>` (`chat-history-item.component.html:1`):

```
$ grep -rn 'data-active' src/ui/agent/components
src/ui/agent/components/chat-history/chat-history.component.spec.ts:244:      expect(element(fixture).querySelectorAll('[data-active="true"]')).toHaveLength(1);
$ grep -n 'data-state' src/ui/agent/components/chat-history-item/chat-history-item.component.html
1:<article [ngClass]="[theme.root, active() ? theme.active ...]" ... [attr.data-state]="active() ? 'active' : confirming() ? 'confirming' : 'default'" [attr.aria-current]="active() ? 'true' : null">
```

The query returns 0 elements, so the assertion fails at this head and also does not test the migrated active state.

**Required output:** replace the selector with `[data-state="active"]` (preferably scoped to `ngx-decaf-chat-history-item [data-state="active"]` or the rendered row) and confirm it returns 1 for `activeId: 'c2'`; the `aria-current` assertions that follow already cover the row.

### B14-F3 — Dropped authored `relative` utility in `chat-attachment-input` root theme (R3/R4)

The base theme root was `dcf-chat-attachment-input chat-attachment-input relative inline-flex items-center gap-2`; head `src/ui/agent/components/chat-attachment-input/theme.ts:15` is:

```
root: 'dcf-chat-attachment-input inline-flex items-center gap-2',
```

The legacy `chat-attachment-input` hook was removed correctly, but the authored `relative` utility was dropped with it. The component's library file input uses the `file` slot with `sr-only absolute h-px w-px ...` (`theme.ts:18`), so the root was its positioned containing block; no other ancestor in the template (`chat-attachment-input.component.html:1-45`) establishes `relative`, and no test or replacement utility accounts for it.

```
$ git show 23fc38a~1:src/ui/agent/components/chat-attachment-input/theme.ts | sed -n '15p'
  root: 'dcf-chat-attachment-input chat-attachment-input relative inline-flex items-center gap-2',
$ sed -n '15p' src/ui/agent/components/chat-attachment-input/theme.ts
  root: 'dcf-chat-attachment-input inline-flex items-center gap-2',
```

**Required output:** restore `relative` on `theme.root` (`'dcf-chat-attachment-input relative inline-flex items-center gap-2'`) so the hidden absolute file input keeps its positioned containing block; keep the legacy hook removed.

## Notes (non-blocking)

- **B13 report edit in B14 commit:** `23fc38a` also changes `evidence/B13-IMPLEMENTER-REPORT.md` (documentation correction moving `chat-header` / `chat-history-item` to the B14 row); it is outside B14's folder set but is a correction to evidence only, listed in the B14 report. No product file outside B14's folders was changed.
- **Weak state assertion:** `chat-history.component.spec.ts:586-596` ("keeps one state class over its base slot") now asserts only `data-variant`/`data-open` and that `core.css` contains `.focus-visible\:outline-2`; it no longer asserts the panel/drawer/open/closed class tokens (the separate `renders every theme slot...` test at `:541-584` does assert them via `expectSlotRendered`, so this is a note rather than a lost proof).
- **No-op slots:** `chat-history-item/theme.ts` `time: 'min-w-0'` and `count: 'min-w-0'` are no-op utilities kept in a public theme interface; specs assert `data-slot` values, so they are harmless but could be removed or given a real purpose.
- **Stale spec title:** `chat-history-item.component.spec.ts:212` "applies the active class and aria-current when active" now asserts `data-state` and `aria-current`; the test title should say active state.
- **Low-alpha focus ring (pre-existing pattern):** `chat-attachment-input/theme.ts:17` `focus-visible:ring-primary-500/20` / `dark:focus-visible:ring-primary-400/30` is the shared pre-existing pattern noted in B7; the trigger's focus indicator is not a hard 3:1 contrast guarantee, owner should verify visually. Not introduced newly beyond the hook removal.
- **SCSS rule map:** `chat-history-item.component.scss` deleted the forced-colors `:host ::ng-deep .dcf-chat-history-item--active` outline rule; mapped to `forced-colors:outline-1 forced-colors:outline-[Highlight] forced-colors:outline-offset-[-1px]` on `theme.active` (`chat-history-item/theme.ts:33`), applied on the same `<article>` element; Tailwind v4 compiles `outline-1` with `outline-style: var(--tw-outline-style)` initial `solid`, so the rule is equivalent. `chat-greeting.component.scss` keeps the irreducible `@keyframes dcf-chat-greeting-enter`; all other B14 SCSS is `:host`-only and no rule was dropped.
- **Build environment:** `ng build --configuration development` exits 1 with 46 `ERROR` blocks (TS2420 protected-theme drift in other folders plus `Model<false>`); grep for the eight B14 folder paths in the log returns 0 matches. No bundle emitted, so `tokens-css.test.ts` `[C1]`/`[C10]` are the accepted failing baseline. Visual verification: `not visually verified`.
- **Specs not executable in this repo config:** `tsconfig.spec.json` includes `src/frontend/src` only; component specs under `src/ui` were verified statically plus Chromium/DOM probes.

## Fixed by the reviewer (documentation-only)

None. No stale JSDoc/TSDoc/README/comment required a separate commit (`chat-history-item/README.md`, `chat-code-block/theme.ts` and `chat-conversation/theme.ts` summaries already reflect the converted contracts, apart from the stale spec title noted above).

## Gates re-run at this head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B13/B14 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b13-standards|b14-standards)" --runInBand --verbose` | `Test Suites: 2 passed; Tests: 14 passed, 14 total` |
| All harness-ui units | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 1 failed, 15 passed, 16 total; Tests: 2 failed, 152 passed, 154 total`; only `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css` |
| Angular build | `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` | `BUILD_EXIT=1`, 46 `ERROR` blocks; 0 mention any B14 path |
| Scoped eslint | `./node_modules/.bin/eslint` on B14 changed TS files | 4 pre-existing findings (same rule-definition errors in `chat-attachment-input.component.ts:59` / `chat-code-block.component.ts:314`, unused `iconNames` in `chat-history-item.component.spec.ts:112`, unused `EVENTS_URL` in B13 `agent-chat.component.spec.ts:56`) |
| Whitespace | `git diff --check 23fc38a~1 23fc38a` | `CHK14=0` |
| §7 greps (`grep -P`) | BEM `__`/`--`, state `is-/has-`, `ct|pe|dsw|dsl|dcfh-`, inline `styles:`/`template:`, `style=`, `[style.`, non-`ngx-decaf` selectors, missing `theme.ts`, native leftovers | zero matches; all 8 folders have `theme.ts`; legacy `chat-attachment-input__*` only remains in the upstream reference mirror under `tests/fixtures/for-angular/agent/components/chat-attachment-input/` (not runtime code) |
| Removed-hook grep | `grep`/`rg` for B14 removed hooks over `src tests plugins` `.ts/.html/.scss/.css` | zero runtime/test matches |
| a11y scanner | `a11y_scanner.py <folder> --format text` per B14 folder | only reusable-fragment landmarks (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`) plus `heading-missing-h1` on `chat-greeting`/`chat-header`/`chat-history` embedded headings; triaged as app-shell/embedded fragments |

## Contrast matrix (resolved through Chromium light/dark probe + `contrast_checker.py`)

- Passing changed pairs: history-item preview/meta gray-600 on primary-50 **6.06**, gray-100 **6.87**, white **7.56**, dark gray-400 on primary-950 **8.07**; confirm-delete white/error-600 **11.12**; cancel dark gray-300/gray-900 **12.05**; code-block tokens on neutral-950: neutral-100 **18.16**, gray-400 **7.61**, success-300 **11.45**, warning-300 **9.50**, primary-300 **5.44**, secondary-light-300 **9.61**, gray-300 **13.45**, neutral-300 **13.36**, header neutral-300/neutral-900 **11.97**; attachment error red-700/white **6.42** / red-300/gray-900 **9.25**; conversation scroll icon primary-300/gray-800 **4.03** (UI >=3; icon-only control); history new-chat light primary-800/primary-50 **16.43** / dark **12+**; header namespaces label gray-500/white **4.84**, dark gray-400/gray-900 **6.82**, namespace chip **16.43/13+**; greeting message gray-500/white **4.84**, dark gray-400/gray-900 **6.82**.
- Failing pairs: B14-F1 above (`#030712/#5a5a5a` 2.92; `#5a5a5a/#101828` 2.57; `#5a5a5a/#121927` 2.55). No other dark `primary-400` occurrences in B14.

## Accessibility skill rerun

- `accessibility-audit`: `a11y_scanner.py` per B14 folder — only landmark/heading fragment findings above (app-shell triage, same as B5/B6/B8/B9/B10/B13/B15). `contrast_checker.py` + Chromium-resolved palette probe — B14-F1 is the only real AA failure in B14's changed pairs; the rest pass as listed.
- `fixing-accessibility` / `baseline-ui` static pass: inner-control `data-slot` hooks via `HarnessInnerAriaDirective` on library buttons/links (`button, input, a`); explicit `aria-live="assertive"` on attachment-input error alert, one per element; decorative icons `aria-hidden`; forced-colors active outline preserved; labels/for preserved; targets >=24px/44px; reduced-motion preserved; no hover-only actions. `improve-ui` read-only reference; `fixing-motion-performance` not needed (no new motion).
- False positives triaged: scanner `landmark-*`/`heading-missing-h1` on reusable component fragments and `[attr.*]` Angular bindings; no unresolved real Critical/Serious other than B14-F1.

## Documented symbols check

Changed/added public surface: public `readonly theme` on the eight B14 components (same decision approved in B7/B8/B9/B10/B13); `chat-history-item/README.md` updated for `data-state` active/confirming/default; `chat-code-block` and `chat-conversation` theme summaries updated to root-only hook; `chat-artifact-skeleton` README updated in B13. No method/input/output signature changed. Theme interfaces match the templates. Only stale description found is the B14 spec title note above (description text, no behavior).

## Token report

`evidence/B14-IMPLEMENTER-REPORT.md` has its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited (orchestrator-owned). Reviewer tokens: `not available`.

VERDICT: CHANGES REQUESTED
STATUS: DONE
