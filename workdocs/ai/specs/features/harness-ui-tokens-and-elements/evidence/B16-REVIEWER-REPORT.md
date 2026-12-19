# B16 reviewer report

Reviewer task: `working/harness-ui-b12-b16-reviewer.md` (workspace `default`, project `decaf-ts-harness`, page id `01a28c83-97da-7010-b312-4e1cd45d57f3`, `truncated: false`, 1,668 chars), which points at `working/harness-ui-b13-b14-reviewer.md` -> `working/harness-ui-b15-reviewer.md` -> `working/harness-ui-b8-reviewer.md` -> `working/harness-ui-b7-reviewer.md` -> `working/harness-ui-b6-reviewer.md` -> `working/harness-ui-b3-reviewer.md` and `working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `b1cb97119c99c1f8f22848c9fc3043a1bc1879cd` (`DECAF-895 refactor(ui-harness): batch B16 decaf standards`), 36 files, 805 insertions, 393 deletions.
- Scope judged: the eight B16 folders (`agent/components/chat-suggested-actions`, `chat-suggestion-dialog`, `chat-telemetry`, `chat-thinking-message`, `chat-tool`, `chat-tool-tracker`, `chat-tool-weather`, `chat-workflow-status`), the permitted selector migration in `agent-chat.component.spec.ts`, their sibling specs/themes/templates/SCSS/READMEs, `tests/unit/frontend/harness-ui/b16-standards.test.ts` and `evidence/B16-IMPLEMENTER-REPORT.md`. Standards-only batch (S3); no native-element swap is listed for these folders in `evidence/ELEMENTS.md`.
- `git show --name-only --format= b1cb971` matches the report file list; `agent-chat.component.spec.ts` contains only the six selector migrations described (removed B16 hooks, no assertion weakening); no `REPORT.md`, shared stylesheet, `angular.json` or file outside B16 folders/tests/evidence is in the commit.
- Other lanes' uncommitted work in the tree (B13/B14/B15 fixes in `agent-chat` and neighbours, `gen-ui` etc.) was not edited, staged or judged; no B16 path has uncommitted changes (`git status --short -- <B16 paths>` empty).
- Reviewer doc-only fixes: none; no stale JSDoc/TSDoc/README/comment required a separate commit.

## Blocking findings

### B16-F1 — AA contrast: missing dark focus outline and dark `primary-400` progress fills fail (R9 / WCAG 2.2 AA)

A Chromium probe loading the shipped `core.css` + `variables.css` (imports stripped) + `tokens.css` resolves the palette identically in light and dark for the `--color-*` scales used by these themes (`primary-300 #868686`, `primary-400 #5a5a5a`, `primary-500 #1f1f1f`, `primary-600 #171717`; `neutral-900 #171717`, `gray-900 #101828`, `gray-700 #364153`).

1. `src/ui/agent/components/chat-suggested-actions/theme.ts:13` — `item` has `focus-visible:outline-primary-600` with **no `dark:` focus outline**. In the dark palette `primary-600` stays `#171717` (dark's `--dcf-harness-color-primary` does not propagate into the already-resolved `--color-primary-600`), and the button sits on `dark:bg-neutral-900` (`#171717`) / dark chat surface (`#101828`):

```
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py '#171717' '#171717' --json
  "ratio": 1.0
      "level": "AA UI Components", "required": 3.0, "pass": false
```
Probe: `#171717` on `#101828` = **1.01**; both fail 3:1 UI. The light outline `#171717` on white is 17.93 and passes. This is the exact dark-surface focus-outline class found in B13/B14/B15 and copied in the converted line.

2. `src/ui/agent/components/chat-tool-tracker/theme.ts:53,56` — `connectorFill` and `progressFill` both use `bg-primary-600 dark:bg-primary-400`; in dark `primary-400` is `#5a5a5a`, and the track is `dark:bg-gray-700` (`#364153`):

```
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py '#5a5a5a' '#364153' --json
  "ratio": 1.49
      "level": "AA UI Components", "required": 3.0, "pass": false
```
The progress/connector fills are the graphical state indicators on the track; 1.49:1 fails WCAG 1.4.11 non-text contrast (the light `#171717` on `#e5e7eb` is 14.48 and passes). Both lines were rewritten in this commit while removing hooks (`git show b1cb971 -- src/ui/agent/components/chat-tool-tracker/theme.ts`), so the batch copies the failing pair into the converted theme (the B15-F2 rule).

**Required output:** add a verified dark focus outline to `chat-suggested-actions` `item` (for example `dark:focus-visible:outline-primary-300`: `#868686` on `#171717` = **4.92** and on `#101828` = **4.87**, both >= 3:1 UI; keep the light `primary-600`), and move both tracker fills to a dark step that reaches 3:1 against `dark:bg-gray-700` (for example `dark:bg-primary-200` `#a9a9a9` = **4.38** on `#364153`, or `dark:bg-primary-300` is only **2.83** on `#364153` — do not use it there). Extend `b16-standards.test.ts` so a color/outline utility without an AA dark pair fails.

### B16-F2 — `chat-tool` spec queries an invalid selector `[data-slot="trigger"]-label` and fails (R8)

`src/ui/agent/components/chat-tool/chat-tool.component.spec.ts:172` and `:178`:

```
expect(text(fixture, '[data-slot="trigger"]-label')).toBe('Show details');
expect(text(fixture, '[data-slot="trigger"]-label')).toBe('Hide details');
```

The template exposes the span as `data-slot="trigger-label"` (`chat-tool.component.html:12`). The selector is not valid CSS (a type selector cannot follow an attribute selector); Chromium throws and jsdom returns `null`, making `text(...)` return `''`, so both assertions fail at this head:

```
$ node ... Chromium page.evaluate(...)
{"err":"SyntaxError: Failed to execute 'querySelector' on 'Document': '[data-slot=\"trigger\"]-label' is not a valid selector.","found":null,"correct":"Show details"}
$ node ... jsdom querySelector('[data-slot="trigger"]-label')
sel result: null
correct selector: Show details
```

**Required output:** replace both selectors with `[data-slot="trigger-label"]` (the selector already used by the template). The test must find the rendered label text in both expanded and collapsed states.

### B16-F3 — Theme-slot assertions in five migrated specs are vacuous after hook removal (R8)

The specs below still assert `root.outerHTML`/concatenated HTML `.toContain(theme[key].split(' ')[0])`. With hook classes removed, the first token is a generic utility duplicated across slots and already present elsewhere in the rendered HTML, so removing a slot binding no longer fails the test:

```
$ node -e '... extract first token of slots ...'
chat-telemetry: duration[0]="text-gray-600" status[0]="text-gray-600"
chat-telemetry: nodes[0]="text-gray-500" tokens[0]="text-gray-500"
chat-tool: triggerLabel[0]="min-w-0" heading[0]="min-w-0"
chat-tool-tracker: header[0]="flex" step[0]="flex"
chat-tool-weather: loading[0]="flex" header[0]="flex"
```

Concrete cases at head:
- `chat-telemetry.component.spec.ts:324` (`for key ... expect(root.outerHTML).toContain(chatTelemetryTheme[key].split(' ')[0])`): `duration` and `status` both start `text-gray-600`; `chat-telemetry.component.html:20` binds `theme.duration` and `:25` binds `theme.status`. Removing `[ngClass]="theme.duration"` from the duration span still leaves `text-gray-600` in the status span, so the assertion still passes. `nodes`/`tokens` (both `text-gray-500`), `error`/`metadata`/`context` (all `mt-2`), `count`/`replayed` (`rounded-full`), `run`/`mono` (`font-mono`) are the same; `title` first token `flex-1` is also a substring of `inline-flex`/`flex`.
- `chat-tool.component.spec.ts:303-304`: the 13-key loop uses `outerHTML` substring matching; `triggerLabel: 'min-w-0'` is a no-op utility already in `heading` and `pane`, and `icon` (`text-gray-500`) duplicates `toolName`, `name` (`text-sm`) duplicates `trigger`/`error`, etc. Removing `theme.triggerLabel` or `theme.heading` binding passes.
- `chat-tool-tracker.component.spec.ts:314`: `header`/`step`/`node` all start `flex`; `connectorFill`/`progress`/`progressFill` all start `block`; `title`? etc. Removing `theme.header` or `theme.stepLabel` binding still leaves `flex`/`text-xs` elsewhere; `:296` `expect(root.className).not.toContain(status)` is a meaningless negative assertion for the status fallback.
- `chat-tool-weather.component.spec.ts:196`: concatenated outerHTML of all states; `header`, `heading`, `loading`, `temperature` all start `flex`; `location`/`condition` both start `text-sm`; `:201` `not.toContain('__')` is vacuous for slot rendering.
- `chat-workflow-status.component.spec.ts:198`: `header`/`row` start `flex`; `title`/`list` `m-0`; `count`/`chip` `rounded-full`; `error`/`output` `mt-2`; removing a slot binding still satisfies the substring check via the sibling slot.

By contrast, `chat-suggested-actions.component.spec.ts` and `chat-thinking-message.component.spec.ts` already use per-slot `[data-slot="..."]` queries (keep that pattern); the five specs above need the same treatment.

**Required output:** replace the `outerHTML` substring loops with per-slot `data-slot`/role assertions that fail when the slot binding is removed (assert the slot's full distinguishing class or its semantic `data-*` attribute), remove no-op/duplicated slot strings such as `chatToolTheme.triggerLabel: 'min-w-0'` or assert semantic attributes instead, and change `chat-tool-tracker`'s status-fallback assertion to assert `data-status` plus a real state marker. Re-run the mutated-slot check for each slot.

## Notes (non-blocking)

- **`chat-tool` `triggerLabel: 'min-w-0'`** is a no-op utility string in a public theme interface; it is part of B16-F3 but harmless visually. `chat-tool` and `chat-tool-tracker` state border pairs below 3:1 in dark (`stepState.active` `border-primary-500` on `gray-900` ≈ 1.05; pending `border-gray-600`; cancelled `border-error-500`) are pre-existing single-token border values copied while removing hooks; the state is also conveyed by icon/text/background, so noted rather than blocking beyond the fill finding above.
- **B16 README/JSDoc check:** `chat-thinking-message/README.md` updated for `data-animated`, `data-slot` and the reduced-motion attribute rule; `chat-tool-weather/README.md` already documents the `data-state`/`data-variant` contract; the other B16 READMEs describe current behavior and theme maps. No stale JSDoc/TSDoc/README text requiring a reviewer doc commit.
- **Build environment:** `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` exits `1` with 43 `ERROR` blocks at this head (other lanes' uncommitted edits / for-angular dist drift); grep of the log for the eight B16 folder paths returns 0 matches. No bundle is emitted, so `tokens-css.test.ts` `[C1]`/`[C10]` remain the accepted failing baseline. Visual verification: `not visually verified`.
- **Specs under `src/ui` are not in the repo Jest config:** findings were proven with Chromium/jsdom selector probes, Chromium palette + `contrast_checker.py`, and source/theme probes. `chat-tool.component.spec.ts` is the only failing-test finding with an independent selector proof; the five B16 spec suites are not runnable through `jest.config.cjs`.
- **Token report:** `evidence/B16-IMPLEMENTER-REPORT.md` has its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited (orchestrator-owned). Reviewer tokens: `not available`.

## Fixed by the reviewer (documentation-only)

None.

## Gates re-run at this head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B12/B16 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b12-standards|b16-standards)" --runInBand --verbose` | `Test Suites: 2 passed; Tests: 16 passed, 16 total` (`b16-standards` 8/8) |
| All harness-ui unit suites | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 1 failed, 15 passed, 16 total; Tests: 2 failed, 154 passed, 156 total`; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css` |
| Angular build | `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` | `BUILD_EXIT=1`, 43 `ERROR` blocks; 0 mention any B16 path |
| Whitespace | `git diff --check b1cb971~1 b1cb971` | `CHK16=0` |
| §7 greps | BEM/state/legacy-prefix hooks, inline `styles:`/`template:`, `style=`, `[style.` over the eight folders | zero matches; no stale B16 hook in `tests/` or `src/ui/**/*.spec.ts` (independent grep over `src tests plugins` returned zero) |
| Native leftovers | `NATIVE_RE` over B16 templates | zero unexpected native controls (structural `section`/`header`/`footer`/`details`/`summary`/`pre`/`blockquote`/`dl` allowed) |
| a11y scanner | `a11y_scanner.py <folder> --format text` per folder | only reusable-fragment landmarks/embedded heading findings (triaged) |
| Contrast probe | Chromium `core.css` + `variables.css` (imports stripped) + `tokens.css`; sRGB conversion + `contrast_checker.py` | B16-F1 failures above; passing pairs verified |

## Contrast matrix (resolved through Chromium light/dark probe + `contrast_checker.py`)

- Failing: suggested-actions item dark focus outline `#171717` on `#171717` 1.00 / on `#101828` 1.01 (< 3:1 UI); tracker `connectorFill`/`progressFill` dark `#5a5a5a` on `#364153` 1.49 (< 3:1 UI).
- Passing changed pairs: suggested item light neutral-800 on white 15.13 / hover 14.50, disabled neutral-600 on neutral-100 7.17, dark neutral-100 on neutral-900 16.44 / hover 13.88, disabled neutral-300 on neutral-800 10.21, title light 4.74 / dark 6.94; dialog close light 7.56 / hover 6.87, dark 6.82 / hover 5.64; primary white on cyan-700 5.28, hover cyan-800 7.22, dark gray-950 on cyan-400 11.13, hover cyan-300 13.96, focus outlines light cyan-700 5.28 / dark cyan-300 12.30, panel/close/secondary dark cyan-400 9.81; disabled light 6.10 / dark 7.00; telemetry root light 10.30 / dark 12.05, count 9.36/9.96, run 14.67/16.13, muted 4.84/6.82, replayed 15.67/4.84, succeeded 8.52/15.78, json focus 17.16/4.03; thinking avatar 7.17/10.21, root 15.13/16.44; tool root 10.30/12.05, success 8.52/15.78, denied 16.37/15.89, trigger dark 11.85, focus dark 4.87/4.03; tracker root 10.30/12.05, status 15.67/4.84, complete 7.68/13.60, pending 4.84/5.64, active 15.67/4.84, cancelled 5.45/14.35, progress focus 17.93/4.87; weather condition 4.84/6.82, error 6.22/8.32; workflow root 10.30/12.05, count 4.63/5.64, success chip 9.29/10.69, failed 8.67/11.95, suspended 8.97/11.27, running 8.26/11.90, waiting 10.30/12.05, summary focus 17.93/4.87.
- Candidate AA replacements: suggested dark outline `primary-300` `#868686` 4.92 on `#171717` / 4.87 on `#101828`; tracker dark fill `primary-200` `#a9a9a9` 4.38 on `#364153` (`primary-300` is 2.83 there, below 3:1).

## Accessibility skill rerun

- `accessibility-audit`: `a11y_scanner.py` per B16 folder — only reusable-fragment landmarks/embedded heading findings (app-shell triage, same as B5–B15). `contrast_checker.py` + Chromium palette probe — B16-F1 real failures; other changed pairs pass as listed.
- Boosters `fixing-accessibility` and `baseline-ui` static pass: explicit `aria-live` on alert/status elements; `role="alert"` + `aria-live="assertive"` on errors; library buttons keep `aria-label`/`aria-expanded`/`aria-controls` forwarding and inner-control `data-slot` via `HarnessInnerAriaDirective`; decorative icons marked `aria-hidden`; `chat-suggestion-dialog` keeps dialog labels, focus/Escape behavior and button labels; `chat-thinking-message` keeps status label and reduced-motion guard (`@media (prefers-reduced-motion: no-preference)`); geometry stays in `[ngStyle]`; no hover-only actions; targets meet existing `min-h-*`/touch-target rules. `improve-ui` read-only; `fixing-motion-performance` not needed beyond the preserved pulse/reduced-motion.
- False positives triaged: scanner `landmark-*`/`heading-missing-h1` on reusable component fragments; no unresolved real scanner Critical/Serious other than B16-F1.

## Documented symbols check

Changed/added public surface: public `readonly theme` on `chat-suggested-actions`, `chat-suggestion-dialog`, `chat-thinking-message` (same decision approved in B7–B15); `IChatSuggestedActionsTheme` (removed dead `state` map), `IChatSuggestionDialogTheme`/`chatSuggestionDialogTheme` (contrast fixes), `IChatTelemetryTheme`/`chatTelemetryTheme` (status tone/outline fixes), `IChatThinkingMessageTheme`/`chatThinkingMessageTheme` (removed `state` map; template uses `data-animated`), `IChatToolTheme`/`chatToolTheme` (state map now real utilities; busy via `data-busy`), `IChatToolTrackerTheme`/`chatToolTrackerTheme` (removed `statusClass`; status via `data-status`), `IChatToolWeatherTheme`/`chatToolWeatherTheme` (removed state/variant maps; `data-state`/`data-variant`), `IChatWorkflowStatusTheme`/`chatWorkflowStatusTheme` (status row surfaces/borders fixed); `chat-thinking-message/README.md` updated for `data-animated`, `data-slot` and the reduced-motion attribute rule. No public method/input/output signature changed. Remaining docs match the converted contracts (no stale JSDoc/README requiring a reviewer doc commit).

## Token report

`evidence/B16-IMPLEMENTER-REPORT.md` contains its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited (orchestrator-owned). Reviewer tokens: `not available`.

VERDICT: CHANGES REQUESTED
STATUS: DONE
