# B13 reviewer report

Reviewer task: `working/harness-ui-b13-b14-reviewer.md` (workspace `default`, project `decaf-ts-harness`, page id `01a28c79-5641-7c82-9235-44648c64112c`, `truncated: false`, 1,922 chars). Its substitutions point at `working/harness-ui-b15-reviewer.md` -> `working/harness-ui-b8-reviewer.md` -> `working/harness-ui-b7-reviewer.md` -> `working/harness-ui-b6-reviewer.md` -> `working/harness-ui-b3-reviewer.md` and `working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `f969dc945a23514afbc0299492cc20ae3e8bbfd6` (`DECAF-895 refactor(ui-harness): batch B13 decaf standards`), 34 files, 683 insertions, 307 deletions.
- Scope judged: the eight B13 folders (`agent-chat`, `chat-agent-step`, `chat-approval`, `chat-artifact-console`, `chat-artifact-diff`, `chat-artifact-skeleton`, `chat-artifact-toolbar`, `chat-artifact-version-footer`), their sibling specs/themes/templates/SCSS/READMEs, `tests/unit/frontend/harness-ui/b13-standards.test.ts` and `evidence/B13-IMPLEMENTER-REPORT.md`. Standards-only batch (S3); no native-element swap listed for these folders in `evidence/ELEMENTS.md` section 3.2 beyond allowed `details`/`summary`.
- `git show --name-only --format= f969dc9` matches the report file list; no `REPORT.md`, shared stylesheet, `angular.json` or other lane's file is in the commit.
- Other lanes' uncommitted work in the tree (B15 in `chat-message*`, `chat-reasoning`, `chat-structured-object`; B10 in `gen-ui`; later uncommitted files in `chat-suggested-actions`) was not edited, staged or judged.
- Reviewer doc-only fixes: none; no documentation-only finding required a commit.

## Blocking findings

### B13-F1 — AA contrast: `dark:...primary-400` pairs and dark-surface focus outlines fail (R9 / WCAG 2.2 AA)

At head, `--color-primary-400` is defined only from the light `--dcf-color-primary` in `src/ui/harness/styles/variables.css:93-96` / `:root` (the `.dcf-palette-dark` block in `tokens.css` only overrides `--dcf-harness-color-primary`, which does not propagate into the already-resolved `--dcf-color-primary`). A Chromium probe loading `core.css`, `variables.css` (imports stripped) and `tokens.css` at head resolves `var(--color-primary-400)` under `.dcf-palette-dark` identically to light:

```
$ node node_modules/.../probe.mjs   # Chromium page with core.css + variables.css + tokens.css
primary-400          L oklch(0.467998 0.0000149396 0) D oklch(0.467998 0.0000149396 0)
primary-300          L oklch(0.619997 0.0000248993 0) D oklch(0.619997 0.0000248993 0)
primary-600          L oklch(0.204 0 0) D oklch(0.204 0 0)
gray-950             L oklch(0.13 0.028 261.692) D oklch(0.13 0.028 261.692)
```

`#5a5a5a` is `oklch(0.468 0 0)`; `#868686` is `oklch(0.62 0 0)`. The batch rewrote these lines while removing hooks and kept failing pairs:

- `src/ui/agent/components/chat-artifact-diff/theme.ts:47` — `modeState.active` has `dark:bg-primary-400 dark:text-gray-950`:

```
$ python3 .../accessibility-audit/scripts/contrast_checker.py '#030712' '#5a5a5a' --json
"ratio": 2.92
"level": "AA Normal Text", "required": 4.5, "pass": false
"level": "AA UI Components", "required": 3.0, "pass": false
```

- `src/ui/agent/components/chat-artifact-toolbar/theme.ts:25` — active tool `dark:border-primary-400` on the toolbar dark surface (`dark:bg-gray-900` = `#101828`):

```
$ python3 .../contrast_checker.py '#5a5a5a' '#101828' --json
"ratio": 2.57
"level": "AA UI Components", "required": 3.0, "pass": false
```

- `src/ui/agent/components/chat-artifact-console/theme.ts:24,31` — focus outline `focus-visible:outline-primary-400` on the permanent dark console surfaces (`bg-gray-800` = `#1e2939`): ratio **2.13** UI fail (`contrast_checker.py '#5a5a5a' '#1e2939'`). The console is dark in both palettes, so this is not a light/dark variant issue.
- `src/ui/agent/components/chat-code-block/theme.ts:55,56` — `focus-visible:outline-primary-400` on `bg-neutral-900` (`#171717`) = **2.60** and on `bg-neutral-950` (`#0a0a0a`) = **2.87**, both below 3:1 UI.

The same-pair grep over the batch shows no other `dark:*primary-400` utility outside these files and the B14 counterparts. The implementer report's claimed dark contrast values `#030712/#e7e8e9` (16.38) for the header badge and diff active mode are not the resolved head values; `#e7e8e9` is the dark `--dcf-harness-color-primary`, not the resolved `--color-primary-400`.

**Required output:** replace every failing dark `primary-400` pair with an AA-safe step in both themes (for example `dark:bg-primary-300 dark:text-gray-950` = **5.53** text; `dark:border-primary-300` = **4.87** UI on `#101828`; focus outlines `primary-300` = **4.03** UI on `#1e2939` / **4.92** on `#171717` / **5.44** on `#0a0a0a`) or another verified pair, and correct the contrast claims in the report. Extend the B13 standards/contrast check so the same pair cannot return.

### B13-F2 — Migrated `agent-chat` spec selectors are ambiguous or impossible and would fail (R8)

`src/ui/agent/components/agent-chat/agent-chat.component.spec.ts`:

1. Lines 344, 352 and 362 query the generic `[data-slot="empty"]`. The composed chat renders the history rail first (`agent-chat.component.html:42-56`; defaults `showHistory = true` at `agent-chat.component.ts:155`, `historyOpen = signal(true)` at `:183`, `historyEntries = signal([])` at `:191`). `chat-history.component.html:35` renders `<li [ngClass]="theme.empty" data-slot="empty">` before the conversation's `<div ... data-slot="empty">` (`chat-conversation.component.html:4`), so `querySelector('[data-slot="empty"]')` returns the history `<li>`:

```
$ grep -n 'data-slot="empty"' src/ui/agent/components/chat-history/chat-history.component.html src/ui/agent/components/chat-conversation/chat-conversation.component.html
chat-history.component.html:35:      <li [ngClass]="theme.empty" data-slot="empty">
chat-conversation.component.html:4:      <div [ngClass]="theme.empty" data-slot="empty">
```

With that first match, line 354 `empty.querySelector('ngx-decaf-chat-greeting')` is `null` (the greeting is in the conversation empty div, not the history `<li>`), so `expect(greeting).not.toBeNull()` fails; line 362 `querySelector('[data-slot="empty"]')` after sending still matches the history `<li>` (history stays empty), so `toBeNull()` fails. A Chromium DOM probe reproduces the collision:

```
{"firstSlot":"LI","firstText":"history-empty","greetingInFirst":null,"selfQuery":null}
```

2. Line 357 `greeting.querySelector('ngx-decaf-chat-greeting')` queries the component's own tag inside itself; `greeting` is already the `<ngx-decaf-chat-greeting>` element, and `querySelector` never matches the context element itself, so this is always `null` (the base check `greeting.querySelector('.dcf-chat-greeting')` targeted the rendered root). Same probe output `"selfQuery":null`.

**Required output:** scope the conversation assertions (for example `ngx-decaf-chat-conversation [data-slot="empty"]`, or the existing `[data-slot="chat-empty"]` wrapper) and replace the self-query with a descendant assertion such as `greeting.querySelector('.dcf-chat-greeting')` or `greeting.querySelector('[data-slot="title"]')`; verify the test still fails when the greeting is not projected and passes in the empty state.

### B13-F3 — No-op/duplicated theme utilities make migrated slot assertions vacuous or weakened (R8)

- `chat-artifact-skeleton`: `theme.full` already contains `flex-col` (`theme.ts:24`) and `theme.inline` already contains `items-center` (`:25`), while `variant.full = 'flex-col'` and `variant.inline = 'items-center'` (`theme.ts:35-37`). The spec assertions at `chat-artifact-skeleton.component.spec.ts:77,80,85,93-94` therefore pass whether or not `theme.variant[...]` is applied:
```
$ node -e 'const s="flex min-h-48 flex-col gap-2 ..."; console.log(s.split(" ").includes("flex-col"))'
true
```
(`variant.inline = 'items-center'` is present in `theme.inline` for the same reason; line 94's negative `contains(variant.full)` only checks one direction.)
- `chat-artifact-toolbar`: `label: ''` (`theme.ts:30`); `expectSlot` (`chat-artifact-toolbar.component.spec.ts:68-76`) splits/filters to zero tokens, and `[].every(...)` is `true`, so `expectSlot(root, chatArtifactToolbarTheme.label, 'label')` at line 100 always passes for any node even if the template stops rendering the label:
```
$ node -e 'const t="".split(/\s+/).filter(Boolean); console.log("tokens:", JSON.stringify(t), "every:", t.every(() => false))'
tokens: [] every: true
```
The template already renders `data-slot="label"` (`chat-artifact-toolbar.component.html:13`).
- `chat-artifact-diff`: `sideCell` already contains `min-w-0` (`theme.ts:73`), and `sideCellPrevious` / `sideCellCurrent` are both `'min-w-0'` (`theme.ts:75-76`, duplicates). The spec loop includes both keys (`chat-artifact-diff.component.spec.ts:116-119`), so each assertion matches the shared side-cell element even if the previous/current slot is not applied; the template already exposes `data-side="previous|current"` (`chat-artifact-diff.component.html:65,68`).
- `chat-approval`/`chat-agent-step`: the migrated slot tests still assert `outerHTML.toContain(theme[key].split(' ')[0])` (`chat-approval.component.spec.ts:216-222`; `chat-agent-step.component.spec.ts:187-189`). The first token is now a generic utility that already occurs elsewhere (`header` -> `flex`, `heading` -> `min-w-0`, `tool`/`runId` -> `font-mono`, etc.), so removing a slot binding from the template no longer fails these checks. Both templates now carry `data-slot` attributes for the slots (e.g. `chat-approval.component.html:4-18`, `chat-agent-step.component.html:8-20`).

**Required output:** give the variant/state slots a distinguishing assertion or semantic attribute and assert it (for example assert `data-slot`/`data-variant`/`data-side` in the templates); remove the duplicated `flex-col`/`items-center`/`min-w-0` entries or make them non-duplicating; make `expectSlot`/`expectSlotRendered` reject empty token lists (`expect(tokens.length).toBeGreaterThan(0)`); and replace the approval/agent-step first-token checks with per-slot `data-slot` assertions so each test fails if its slot stops rendering. Keep the existing `data-slot` hooks and assertions behavior-equivalent.

## Notes (non-blocking)

- **Skeleton shimmer conversion** (`chat-artifact-skeleton/theme.ts:28`): the authored `opacity: 0.18` SCSS rule is approximated by `via-current/20` (20%) and `linear-gradient` now compiles through Tailwind's `in oklab` interpolation; the static color stops are equivalent in intent, but 0.18 -> 0.20 is a small authored-value change. Decision was flagged; owner should visually verify the shimmer in light/dark.
- **Dead/empty slots:** `chat-agent-step/theme.ts:23` `busyIcon: ''` (the old hook had no rule), `chat-artifact-toolbar/theme.ts:30` `label: ''`, `chat-code-block` (B14) `token: ''`; these are not asserted by theme-class tests after the fixes above and are harmless, but they are no-op strings kept in public theme interfaces. No behavior change.
- **Stale spec title:** `chat-history-item.component.spec.ts:212` "applies the active class and aria-current when active" now asserts `data-state` (B14 folder; noted for the implementer).
- **Other-batch hooks in B13 folder spec:** `agent-chat.component.spec.ts:572,578,580,587,678,689` still query `dcf-chat-telemetry__*` / `dcf-chat-suggested-actions__*` / `.chat-suggested-actions` owned by later batches; they are not B13 removed hooks and were left for their owning batch.
- **SCSS rule map:** the only deleted SCSS rule in B13 is `.dcf-agent-artifact-skeleton__bar` (`background-image`, `background-size`, `opacity`, 5 lines removed); mapped to `theme.bar` utilities and `:host` only remains. `chat-agent-step`/`chat-approval` SCSS were already comment-only; no other rule was dropped. `chat-history-item` SCSS belongs to B14.
- **Build environment:** `ng build --configuration development` exits 1 with 46 `ERROR` blocks (TS2420 protected-theme drift in other folders plus `Model<false>`); grep for the eight B13 folder paths in the build log returns 0 matches. No bundle is emitted, so `tokens-css.test.ts` `[C1]`/`[C10]` remain the accepted failing baseline. Visual verification: `not visually verified`.
- **Specs not executable in this repo config:** `tsconfig.spec.json` includes `src/frontend/src` only; component specs under `src/ui` were verified statically plus Chromium/DOM probes as above.

## Fixed by the reviewer (documentation-only)

None. No stale JSDoc/TSDoc/README/comment required a separate commit; the documentation fixes for the batch are already in `f969dc9` (`chat-artifact-skeleton/README.md` and the updated theme summaries) and the B14 commit's correction to `evidence/B13-IMPLEMENTER-REPORT.md`.

## Gates re-run at this head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B13/B14 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b13-standards|b14-standards)" --runInBand --verbose` | `Test Suites: 2 passed; Tests: 14 passed, 14 total` |
| All harness-ui units | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 1 failed, 15 passed, 16 total; Tests: 2 failed, 152 passed, 154 total`; only `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css` |
| Angular build | `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` | `BUILD_EXIT=1`, 46 `ERROR` blocks; 0 mention any B13 path |
| Scoped eslint | `./node_modules/.bin/eslint` on B13/B14 changed TS files | 4 pre-existing findings (2 `@angular-eslint/no-output-native` rule-definition errors in `chat-attachment-input.component.ts:59` / `chat-code-block.component.ts:314`, unused `EVENTS_URL` in `agent-chat.component.spec.ts:56`, unused `iconNames` in `chat-history-item.component.spec.ts:112`) |
| Whitespace | `git diff --check f969dc9~1 f969dc9` | `CHK13=0` |
| §7 greps (`grep -P`; repo `rg` lacks PCRE2) | BEM `__`/`--`, state `is-/has-`, `ct|pe|dsw|dsl|dcfh-`, inline `styles:`/`template:`, `style=`, `[style.`, non-`ngx-decaf` selectors, missing `theme.ts`, native leftovers | zero matches; all 8 folders have `theme.ts`; no stale B13 hooks in `src/ tests/ plugins/` beyond the report/evidence text |
| Removed-hook grep | `rg`/`grep` for `dcf-(agent-chat|chat-agent-step|chat-approval|agent-artifact-*)(__|--)` over `src tests plugins` `.ts/.html/.scss/.css` | zero runtime/test matches |
| a11y scanner | `a11y_scanner.py <folder> --format text` per B13 folder | only reusable-fragment landmarks (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`) plus `heading-missing-h1` on `chat-approval`/`chat-greeting`/`chat-header`/`chat-history` embedded headings; triaged as app-shell/embedded fragments |

## Contrast matrix (resolved through Chromium light/dark probe + `contrast_checker.py`)

- Passing changed pairs: approval approve white/success-700 **8.52**, hover 0.9 alpha **6.59/9.23**; pending chip warning-800 on warning-tint/20 **15.99** light / warning-tint **8.86** dark; approved chip success-700 **8.34** light / **8.73** dark; rejected **6.21/8.35**; agent-step root gray-700 on underscores **8.26-9.23**, error light danger-shade/danger-tint **5.30**, dark danger-tint/danger-10 **14.37**, icon/id gray-600 on tints **6.06-6.77**, dark gray-400 **6.04-6.74**; console info/debug/warn/error text **16.03/7.74/12.05/11.12**, header/count **9.96/5.64**; diff stats green-700 **4.95** light / green-300 **12.67** dark, red-700 **6.42** / red-300 **9.25**, line rows **6.91-16.95**; skeleton label **7.56/6.82**; version footer label gray-500 white **4.84** / gray-400 gray-900 **6.82**.
- Failing pairs: B13-F1 above (`#030712/#5a5a5a` 2.92; `#5a5a5a/#101828` 2.57; `#5a5a5a/#1e2939` 2.13; `#5a5a5a/#0a0a0a` 2.87; `#5a5a5a/#171717` 2.60). B13/B14 dark `primary-400` same-pair sweep found no other occurrences.

## Accessibility skill rerun

- `accessibility-audit`: `a11y_scanner.py` per B13 folder — only landmark/heading fragment findings above (app-shell triage, same as B5/B6/B8/B9/B10/B15). `contrast_checker.py` + Chromium-resolved palette probe — B13-F1 is the only real AA failure in B13's changed pairs; the rest pass as listed.
- `fixing-accessibility` / `baseline-ui` static pass: accessible names on library buttons preserved (`ariaLabel`/`aria-label`, inner-control `data-slot` via `HarnessInnerAriaDirective`); one `aria-live` per element; no hover-only actions; focus outlines present (contrast issue B13-F1); reduced-motion preserved; no gradients added beyond the mapped skeleton bar; targets >=24px/44px on buttons. `improve-ui` read-only reference; `fixing-motion-performance` not needed (no new motion).
- False positives triaged: scanner `landmark-*`/`heading-missing-h1` on reusable component fragments and `[attr.*]` Angular bindings (known scanner limitation); no unresolved real Critical/Serious other than B13-F1.

## Documented symbols check

Changed/added public surface: public `readonly theme` on the eight B13 components (same decision approved in B7/B8/B9/B10; `IDecafComponent` contract), `agent-chat` theme summary updated to root-only hook, `chat-artifact-skeleton/README.md` updated for the utility gradient. No public method signatures or inputs/outputs changed. B13 theme interfaces (`IChatArtifact*Theme`, `IChatAgentStepTheme`, etc.) match their templates; remaining docs describe current behavior after the B14 report correction. The stale descriptions found are B14-owned (`chat-history-item` spec title, B14-F notes).

## Token report

`evidence/B13-IMPLEMENTER-REPORT.md` has its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited (orchestrator-owned). Reviewer tokens: `not available`.

VERDICT: CHANGES REQUESTED
STATUS: DONE
