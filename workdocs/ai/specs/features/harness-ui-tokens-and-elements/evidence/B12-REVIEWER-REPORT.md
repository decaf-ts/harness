# B12 reviewer report

Reviewer task: `working/harness-ui-b12-b16-reviewer.md` (workspace `default`, project `decaf-ts-harness`, page id `01a28c83-97da-7010-b312-4e1cd45d57f3`, `truncated: false`, 1,668 chars), which points at `working/harness-ui-b13-b14-reviewer.md` -> `working/harness-ui-b15-reviewer.md` -> `working/harness-ui-b8-reviewer.md` -> `working/harness-ui-b7-reviewer.md` -> `working/harness-ui-b6-reviewer.md` -> `working/harness-ui-b3-reviewer.md` and `working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `3ef720737ca0be67c6725bf123794f7ef548992e` (`DECAF-895 refactor(ui-harness): batch B12 decaf standards`), 17 files, 505 insertions, 139 deletions.
- Scope judged: the three B12 folders (`harness/graph/run-graph-mini`, `harness/memory/harness-memory-skills`, `harness/workspaces/harness-workspaces-list`), their sibling specs/themes/templates/SCSS/READMEs, `tests/unit/frontend/harness-ui/b12-standards.test.ts` and `evidence/B12-IMPLEMENTER-REPORT.md`. Standards-only batch (S3); no native-element swap is listed for these folders in `evidence/ELEMENTS.md`.
- `git show --name-only --format= 3ef7207` matches the report file list; no `REPORT.md`, shared stylesheet, `angular.json`, other lane's file, or file outside the three folders/tests/evidence is in the commit.
- Other lanes' uncommitted work in the tree (`src/ui/agent/**`, `src/ui/gen-ui/**`, etc.) was not edited, staged or judged; no B12 path has uncommitted changes (`git status --short -- <B12 paths>` empty).
- Reviewer doc-only fixes: none; no stale JSDoc/TSDoc/README/comment required a separate commit.

## Blocking findings

### B12-F1 — AA contrast failures in the converted B12 themes (R9 / WCAG 2.2 AA)

The batch rewrote the three theme maps removing hooks while keeping failing dark pairs. A Chromium probe loading the shipped `core.css` + `variables.css` (imports stripped) + `tokens.css` at this head resolves the palette identically in light and dark for these custom properties (CSS custom properties resolve their `var()` references on `:root` and inherit the resolved value; `.dcf-palette-dark` overrides only the `--dcf-harness-*` names, not the already-resolved `--color-*` scales). Measured sRGB values:

```
primary-300 #868686   primary-400 #5a5a5a   primary-500 #1f1f1f   primary-600 #171717
error-300   #d78f85   error-400   #c26256   error-600   #7e0004
dark --dcf-harness-content-background #181819   dark --dcf-harness-card-background #212223
```

The implementer report's `error-400 #f87171` and `error-600 #bb1f20` are not the resolved head values (`#f87171` is the stock Tailwind red-400); the measured token values above are used below.

Failing occurrences at head:

1. `src/ui/harness/memory/harness-memory-skills/theme.ts:133` — `buttonPrimary` uses `dark:text-primary-400` on `dark:bg-primary-500/[0.12]` (over the dark card surface), `#5a5a5a` text. Text contrast is below 4.5:1 even against the lightest dark harness surface:

```
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py '#5a5a5a' '#101828' --json
  "ratio": 2.57
      "level": "AA Normal Text", "required": 4.5, "pass": false
```
Probe over the actual dark surfaces: `#5a5a5a` on `#181819` = **2.57**, on card `#212223` = **2.31**, on button tint over `#101828` = **2.55** — all fail AA normal text.

2. Dark focus outlines use `dark:focus-visible:outline-primary-400` / `dark:focus-within:outline-primary-400` (`#5a5a5a`):
   - `src/ui/harness/graph/run-graph-mini/theme.ts:54` (`viewport`)
   - `src/ui/harness/memory/harness-memory-skills/theme.ts:131` (`button`)
   - `src/ui/harness/memory/harness-memory-skills/theme.ts:151` (`toggle`)

```
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py '#5a5a5a' '#101828' --json
  "level": "AA UI Components", "required": 3.0, "pass": false
```
Probe: `#5a5a5a` on content `#181819` **2.57**, card `#212223` **2.31**, `gray-900` `#101828` **2.57**, `gray-800` `#1e2939` **2.13** — all below 3:1 UI. (The light `focus-visible:outline-primary-500` `#1f1f1f` on white is 16.48 and passes.)

3. `dark:text-error-400` resolves to `#c26256`, which fails 4.5:1 normal text on every dark harness surface. The rewritten lines carrying it are:
   - `src/ui/harness/graph/run-graph-mini/theme.ts:52` (`stateError`)
   - `src/ui/harness/memory/harness-memory-skills/theme.ts:135` (`buttonDanger`), `:137` (`error`), `:149` (`fieldError`), `:160` (`blockers`)
   - `src/ui/harness/workspaces/harness-workspaces-list/theme.ts:94` (`stateError`), `:97` (`alert`)

```
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py '#c26256' '#212223' --json
  "ratio": 3.93
      "level": "AA Normal Text", "required": 4.5, "pass": false
```
Probe: `#c26256` on dark content `#181819` **4.37**, card `#212223` **3.93**, button surface `#171f2e` **4.07**, error-tint 10% banner **4.34**, `gray-900` `#101828` **4.37** — all fail 4.5:1 normal text (0.82rem/0.75rem/0.8rem text; none is large text). The light `text-error-600` `#7e0004` on white is 11.12 and passes.

**Required output:** replace every failing dark pair above with a verified AA-safe pair, for example:
- `dark:text-error-300` (`#d78f85`): **6.19** on dark card `#212223`, **6.89** on `#181819`/`#101828` (normal text passes);
- `dark:text-primary-200` (`#a9a9a9`) for `buttonPrimary` text on the dark card/tint (**6.78** on `#212223`) — note the B13/B14 recommendation `primary-300` (`#868686`) is only **4.38** on the actual dark card `#212223` (though **4.87** on explicit `gray-900`), so use a pair verified against the surface the component actually sits on;
- `dark:focus-visible:outline-primary-300` / `dark:focus-within:outline-primary-300` (`#868686`) for focus outlines: **4.87** on `#101828`, **4.38** on `#212223` (>= 3:1 UI; or `primary-200` if preferred).

Correct the contrast figures in `evidence/B12-IMPLEMENTER-REPORT.md` (the claimed `#f87171/#101828 6.42` and `#bb1f20/#ffffff 6.31` values are not the head tokens), and extend `b12-standards.test.ts` with a guard so `dark:text-primary-400`/`dark:text-error-400`/`dark:*outline-primary-400` cannot return.

### B12-F2 — Hook removal turned existing theme-slot spec assertions vacuous (R8)

The batch removed the `hms__*` classes from the theme strings but left `harness-memory-skills.component.spec.ts` asserting with `expectSlotRendered` (`:152-158`), which searches any descendant whose class list contains all tokens of a slot string. Four slots now have the identical string `flex flex-col gap-1`:

```
$ node -e '... read hms theme slots heading, field, dedupe, previewHeader ...'
heading => "flex flex-col gap-1"
field => "flex flex-col gap-1"
dedupe => "flex flex-col gap-1"
previewHeader => "flex flex-col gap-1"
```

Mutation probe (remove the `[class]="theme.field"` binding from the field div and run the helper against the remaining DOM): the heading div (`harness-memory-skills.component.html:10`, `[class]="theme.heading"`) still satisfies all tokens of `theme.field`:

```
$ node -e '... jsdom: heading div matches field tokens after field binding removed ...'
field slot matched after binding removed: true matched data-slot: heading
```

So removing the `field`, `dedupe`, or `previewHeader` binding (`.html:51/123`, `:90`, `:429`) still lets `expectSlotRendered` pass; the base hook classes made each slot unique before the conversion. The same helper is the only slot-rendering proof in the spec.

**Required output:** give each originally-hooked slot a distinguishing assertion or semantic `data-slot` attribute (assert the `data-slot` value on the rendered element) and/or remove the duplicated slots so each assertion fails if its template binding is removed; do not weaken the existing `expectSlotRendered` intent.

## Notes (non-blocking)

- **B12 theme/SCSS rule map:** no non-hook utility was dropped except the intentional contrast/disabled replacements (`disabled:opacity-60` -> explicit disabled colours, graph strokes raised, `dcfh-fade-rise` -> local `dcf-harness-workspaces-enter`). The workspaces list SCSS keeps all forced library overrides under the new non-BEM `.dcf-harness-workspaces-grid` hook; the local keyframes and `prefers-reduced-motion` rule are present. No non-BEM selector or `dcfh-` token remains in the three folders.
- **Implementer report stroke wording:** actual diff: `edge` `stroke-gray-400 -> stroke-gray-600` light / `dark:stroke-gray-500 -> dark:stroke-gray-300`; `edgeDepends` stays `stroke-gray-500` / `dark:stroke-gray-400`; `node` rect `stroke-gray-300 -> stroke-gray-500` / dark `stroke-gray-600 -> dark:stroke-gray-400`. The report's summary compresses these; no file change required.
- **Accessibility scanner:** `a11y_scanner.py <folder> --format text` over the three folders reports only reusable-fragment landmarks (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`) and embedded heading order (`heading-missing-h1`), matching the accepted app-shell/embedded-component triage from B5–B15. No scanner Critical/Serious finding other than the contrast findings above.
- **Build environment:** `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` exits `1` with 43 `ERROR` blocks at this head (other lanes' uncommitted edits / for-angular dist drift); grep of the log for the three B12 folder paths returns 0 matches. No bundle is emitted, so `tokens-css.test.ts` `[C1]`/`[C10]` remain the accepted failing baseline. Visual verification: `not visually verified`.
- **Specs under `src/ui` are not in the repo Jest config:** `jest.config.cjs` `testRegex` covers `tests/**` and `src/frontend/src/**/*.spec.ts`; the B12 findings were proven with Chromium palette probes, `contrast_checker.py`, jsdom selector/helper probes and source checks.
- **Token report:** `evidence/B12-IMPLEMENTER-REPORT.md` has its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited. Reviewer tokens: `not available`.

## Fixed by the reviewer (documentation-only)

None.

## Gates re-run at this head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B12/B16 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b12-standards|b16-standards)" --runInBand --verbose` | `Test Suites: 2 passed; Tests: 16 passed, 16 total` (`b12-standards` 8/8) |
| All harness-ui unit suites | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 1 failed, 15 passed, 16 total; Tests: 2 failed, 154 passed, 156 total`; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css` |
| Angular build | `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` | `BUILD_EXIT=1`, 43 `ERROR` blocks; 0 mention any B12 path |
| Whitespace | `git diff --check 3ef7207~1 3ef7207` | `CHK12=0` |
| §7 greps | BEM/state/legacy-prefix hooks, inline `styles:`/`template:`, `style=`, `[style.` over the three folders | zero matches; no stale B12 hook in `tests/` or `src/ui/**/*.spec.ts` |
| Stale hook grep | exact removed B12 hooks over `src tests plugins` | zero matches (only `b12-standards.test.ts` and evidence prose mention them) |
| a11y scanner | `a11y_scanner.py <folder> --format text` per folder | only reusable-fragment landmarks/heading findings (triaged) |
| Contrast probe | Chromium `core.css` + `variables.css` (imports stripped) + `tokens.css`; sRGB conversion + `contrast_checker.py` | B12-F1 failures above; passing pairs verified: light/large surfaces and non-text pass as listed |

## Contrast matrix (resolved through Chromium light/dark probe + `contrast_checker.py`)

- Failing: `#5a5a5a` primary-400 on `#101828` 2.57, `#212223` 2.31, `#181819` 2.57, `#1e2939` 2.13 (text and dark focus outlines); `#c26256` error-400 on `#101828` 4.37, `#181819` 4.37, `#212223` 3.93, `#171f2e` 4.07, error-tint banner 4.34 (normal text).
- Passing: light primary-700 on primary-50 15.67; light error-600 on white 11.12; disabled light gray-500 on gray-50 4.63; disabled dark gray-400 on dark 6.51; state light gray-500 on white 4.84; state dark gray-400 on gray-900 6.82; graph strokes light `#4a5565`/`#6a7282` on white 7.56/4.84, dark `#d1d5dc`/`#99a1af` on gray-900 12.05/6.82; workspaces muted 4.84 light / 6.82 dark.
- Candidate AA replacements: error-300 `#d78f85` 6.19 on `#212223`, 6.89 on `#181819`/`#101828`; primary-200 `#a9a9a9` 6.78 on `#212223`; primary-300 `#868686` 4.87 on `#101828` / 4.38 on `#212223` (UI outlines >= 3).

## Accessibility skill rerun

- `accessibility-audit`: `a11y_scanner.py` per B12 folder — only reusable-fragment landmarks/embedded heading findings (app-shell triage, same as B5–B15). `contrast_checker.py` + Chromium palette probe — B12-F1 real failures; other changed pairs pass as listed.
- Boosters `fixing-accessibility` and `baseline-ui` static pass: explicit `aria-live` on alerts/statuses (`assertive` on `role="alert"`, `polite` on `role="status"`), one per element; preview table caption added with the existing `harness.memory.skills.tableCaption` key; inputs keep labels/`aria-invalid`/`aria-describedby`; native buttons/inputs/table/fieldset retained as documented B12 exception; graph viewport keeps `role="group"`/`tabindex="0"`/`aria-busy`; reduced-motion rule added for the card entrance; no hover-only actions; targets meet size rules via existing `min-h-8`/`min-h-9` button/input classes where present. `improve-ui` read-only; `fixing-motion-performance` not needed beyond the preserved reduced-motion rule.
- False positives triaged: scanner `landmark-*`/`heading-missing-h1` on reusable component fragments; no unresolved real scanner Critical/Serious other than B12-F1.

## Documented symbols check

Changed/added public surface: public `readonly theme` on `RunGraphMini`, `HarnessMemorySkillsComponent`, `HarnessWorkspacesList`, `HarnessWorkspaceCardComponent` (same decision approved in B7–B14); `IHarnessRunGraphMiniTheme`, `IHarnessMemorySkillsTheme`, `IHarnessWorkspacesListTheme` the class map interfaces and `harness*Theme` constants, with `panel`/`grid`/`startButton` removed from the workspaces interface (dead hook-only slots; no consumer reads them); added `styleUrl`/`:host` SCSS to the card component; updated READMEs for memory-skills and workspaces-list; theme JSDoc and `@property` text reflect the hook-free utilities and the local keyframes. No public method/input/output signature changed. No stale JSDoc/TSDoc/README claim beyond the vacuous-spec finding above; no reviewer doc commit.

## Token report

`evidence/B12-IMPLEMENTER-REPORT.md` contains its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited (orchestrator-owned). Reviewer tokens: `not available`.

VERDICT: CHANGES REQUESTED
STATUS: DONE
