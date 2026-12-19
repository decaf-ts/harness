# B6 fix round 1 implementer report

Task page: `working/harness-ui-b6-fix1.md` (`page_id`
`01a28bf8-d818-7fa1-bc26-2ebddfa9a1f2`, `truncated: false`), which substitutes B3 -> B6 in
`working/harness-ui-b3-fix1.md` (`page_id` `01a28bb3-6bef-7c22-bfce-9ef7bfe309af`).
Base: `3c2db6c` (`DECAF-895 refactor(ui-harness): batch B6 native elements and standards`).
Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`. Reviewer report: `evidence/B6-REVIEWER-REPORT.md`
(CHANGES REQUESTED).

## Blocking findings

### F1 — dark-mode primary avatars fail AA contrast

`harnessBoardPageTheme.avatarSm` and `.avatar` now flip their foreground in dark mode with
`dark:text-gray-950`, matching `newTask`/`actionPrimary`.

Proof (`grep -n -A2 'avatarSm:\|^  avatar:' src/ui/harness/board/harness-board-page/theme.ts`):

```
231:  avatarSm:
232-    'grid h-5 w-5 place-items-center rounded-[7px] bg-primary-600 text-[9px] font-bold text-white dark:bg-primary-500 dark:text-gray-950',
233-  cardAssignee: 'max-w-36 truncate',
...
255:  avatar:
256-    'grid h-[22px] w-[22px] place-items-center rounded-[7px] bg-primary-600 text-[9px] font-bold text-white dark:bg-primary-500 dark:text-gray-950',
```

Contrast proof (`python3 .../accessibility-audit/scripts/contrast_checker.py <fg> <bg> --json`):

```
# dark primary-500 #dddedf with dark:text-gray-950 #030712
"ratio": 14.95
"AA Normal Text", "required": 4.5, "pass": true

# light primary-600 #1f1f1f with text-white #ffffff (unchanged)
"ratio": 16.48
"AA Normal Text", "required": 4.5, "pass": true
```

### F2 — light-mode muted text on gray-100 fails AA (4.39:1)

`harnessBoardPageTheme.pill` and `.graphIcon` now use `text-gray-600` in light mode
(`text-gray-600` resolves to Tailwind v4 `#4a5565`; `gray-100` is `#f3f4f6`), keeping the
`dark:bg-white/10 dark:text-gray-400` pair.

Proof (`grep -n -A2 '^  pill:\|^  graphIcon:' src/ui/harness/board/harness-board-page/theme.ts`):

```
234:  pill:
235-    'inline-flex h-[18px] items-center whitespace-nowrap rounded-full bg-gray-100 px-[7px] text-[10px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-400',
236-  pillRun:
...
261:  graphIcon:
262-    'inline-grid h-[18px] w-[18px] place-items-center rounded-full bg-gray-100 text-[9px] text-gray-600 dark:bg-white/10 dark:text-gray-400',
```

Contrast proof (`python3 .../contrast_checker.py '#4a5565' '#f3f4f6' --json`):

```
"ratio": 6.87
"AA Normal Text", "required": 4.5, "pass": true
```

### F3 — e2e selectors and assertions against host-to-inner-control templates

**Host-to-inner controls:** every listed site now drives the inner native control.

- `tests/e2e/board-routing-chat-commands.e2e.ts`: all 5 `selectOption` sites use a new
  `pickOption(host, label)` helper that clicks the host `[role="combobox"]`, asserts exactly
  one matching `[role="option"]`, and clicks it. The `board-route-agent` /
  `board-route-workflow` locators target `... button`, so `toBeDisabled()`/`toBeEnabled()`
  assert the real inner button state.
- `tests/e2e/saa-4061-workflow-canvas.e2e.ts`, `tests/e2e/workflow-live-run.e2e.ts`,
  `tests/e2e/phase2-r1-r3-controls.e2e.ts`: `workflow-run-input` fills target `... input`.
- `tests/e2e/saa-4061-workflow-canvas.e2e.ts`, `tests/e2e/saa-4084-workflow-a11y.e2e.ts`,
  `tests/e2e/workflow-live-run.e2e.ts`: `workflow-run-start` enabled checks target
  `... button`.
- `tests/e2e/p9v-ui-live-studio.e2e.ts`: `workflow-validate` enabled check and click target
  `... button`.

**Stale class selectors:** all B6-component `.harness-board__*`, `.harness-graph__*`,
`.harness-palette__item`, `.harness-inspector__exec*` and B6 workflow-canvas
`.harness-workflow__*` selectors in `tests/e2e/**` were migrated to existing
`data-testid`/role/data-attribute selectors plus new documented `data-slot`/`data-state`
hooks in the B6 templates (`board`: card-id, card-title, avatar, card-assignee, status-pill,
graph-node, cost-row; `workflow`: workflow-stage-legend testid, data-selected on the selected
chip, data-state on nodes, node-kind/node-status/node-gate/node-io/port-in/port-out/swatch/
badge/run-chip-id/log-line-error data-slots). Board and workflow README data contracts were
updated. `tests/e2e` files changed: `board-routing-chat-commands.e2e.ts`,
`p9v-ui-live-p9a-redesign.e2e.ts`, `p9v-ui-live-projects-board-graph.e2e.ts`,
`p9v-ui-live-studio.e2e.ts`, `phase2-r1-r3-controls.e2e.ts`,
`phase2-screens-set2.e2e.ts`, `saa-4061-workflow-canvas.e2e.ts`,
`saa-4084-workflow-a11y.e2e.ts`, `workflow-live-run.e2e.ts`.

**E2E syntax + stale-hook guard:** `tests/unit/frontend/harness-ui/b6-standards.test.ts`
now transpiles every `tests/e2e/**/*.e2e.ts` with `ts.transpileModule` and fails on any syntax
diagnostic, and fails if `tests/e2e`/`tests/unit` reference the removed B6 class hooks.

Proof (`NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b6-standards" --runInBand --verbose`):

```
PASS tests/unit/frontend/harness-ui/b6-standards.test.ts
  batch B6 standards and native elements
    ✓ keeps a theme.ts in every B6 component folder
    ✓ uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B6 component/page
    ✓ has zero BEM, state, legacy-prefix hooks, inline styles or unexpected native elements in B6 files
    ✓ keeps every base 11ac144 data-testid hook (count never decreases per folder)
    ✓ derives every control id from the component uid instead of fixed ids
    ✓ names every B6 select and keeps at most one aria-live attribute per element
    ✓ keeps every B6 e2e spec syntactically valid
    ✓ keeps tests free of the removed B6 class hooks
Tests:       8 passed, 8 total
```

Proof of selector migrations (`rg` commands run at head):

```
$ rg -n 'selectOption' tests/e2e/board-routing-chat-commands.e2e.ts || echo no-selectOption
no-selectOption

$ sed -n '28,38p' tests/e2e/board-routing-chat-commands.e2e.ts
async function pickOption(host: Locator, label: string): Promise<void> {
  await host.locator('[role="combobox"]').click();
  const option = host.locator('[role="option"]', { hasText: label });
  await expect(option).toHaveCount(1);
  await option.click();
}

$ rg -n 'workflow-run-input' tests/e2e
tests/e2e/saa-4061-workflow-canvas.e2e.ts:181:  if (input) await page.locator('[data-testid="workflow-run-input"] input').fill(input);
tests/e2e/workflow-live-run.e2e.ts:86:    await page.locator('[data-testid="workflow-run-input"] input').fill(input);
tests/e2e/phase2-r1-r3-controls.e2e.ts:550:    await page.fill('[data-testid="workflow-run-input"] input', "summarise");

$ rg -n 'workflow-run-start.*toBeEnabled|board-route-(agent|workflow).*button' tests/e2e/board-routing-chat-commands.e2e.ts tests/e2e/saa-4061-workflow-canvas.e2e.ts tests/e2e/saa-4084-workflow-a11y.e2e.ts tests/e2e/workflow-live-run.e2e.ts tests/e2e/p9v-ui-live-studio.e2e.ts
tests/e2e/board-routing-chat-commands.e2e.ts:66:    const runAgent = page.locator('[data-testid="board-route-agent"] button');
tests/e2e/board-routing-chat-commands.e2e.ts:85:    const runWorkflow = page.locator('[data-testid="board-route-workflow"] button');
tests/e2e/board-routing-chat-commands.e2e.ts:793:      const runAgent = drawer.locator('[data-testid="board-route-agent"] button');
tests/e2e/board-routing-chat-commands.e2e.ts:836:      const runWorkflow = drawer.locator('[data-testid="board-route-workflow"] button');
tests/e2e/p9v-ui-live-studio.e2e.ts:188:    const validate = page.locator('[data-testid="workflow-validate"] button');
tests/e2e/saa-4061-workflow-canvas.e2e.ts:122:  await expect(page.locator('[data-testid="workflow-run-start"] button')).toBeEnabled();
tests/e2e/saa-4084-workflow-a11y.e2e.ts:137:  await expect(page.locator('[data-testid="workflow-run-start"] button')).toBeEnabled();
tests/e2e/workflow-live-run.e2e.ts:81:  await expect(page.locator('[data-testid="workflow-run-start"] button')).toBeEnabled();
tests/e2e/workflow-live-run.e2e.ts:113:    await expect(page.locator('[data-testid="workflow-run-start"] button')).toBeEnabled();

$ rg -n 'harness-board__|harness-workflow__|harness-graph__|harness-inspector__|harness-palette__' tests/e2e --glob '*.e2e.ts' | grep -vE 'harness-workflow__toggle|harness-workflow__tab|harness-inspector__close|harness-session-panel' || echo no-stale-b6-selectors
no-stale-b6-selectors
```

Note: the Playwright e2e suites were not executed because the development build cannot emit
a bundle in this environment (3 accepted baseline errors); the added Jest guard passes
syntax validation over every `tests/e2e/**/*.e2e.ts` file. The untouched `harness-workflow__toggle`,
`harness-workflow__tab` and `harness-inspector__close` strings belong to pre-existing obsolete
non-B6 chat workflow-panel/shell-inspector selectors, not to B6 components.

### F4 — stale JSDoc: inspector theme still says "execution fieldset"

Updated the module `@summary` in `src/ui/harness/workflow/harness-block-inspector/theme.ts`
to say execution group, matching the template `role="group"`, component JSDoc and README.

Proof:

```
$ grep -n 'fieldset' src/ui/harness/workflow/harness-block-inspector/theme.ts || echo no-fieldset
no-fieldset

$ grep -n 'execution group' src/ui/harness/workflow/harness-block-inspector/theme.ts
7: * (`empty`, the routing rows, the execution group and the kind-specific fields) render only
```

## Non-blocking notes handled

- `harness-workflow-canvas/README.md`: moved `edgeBranchOptions` out of "Public signals"
  and listed it as a plain readonly array; the four computed `*Options` are under Computeds.
- `harness-block-palette/README.md`: corrected the `block-palette-item-<kind>` target to the
  `ngx-decaf-button` host (inner `<button>` owns the click).
- `b6-standards.test.ts`: positively asserts `readonly uid = input(` on every B6 component/page.
- `REPORT.md`: updated the B6 `## Accessibility audit` row with the fix-round contrast pairs
  and 8/8 Jest result (the `## Tokens` section was not edited).
- Visual verification remains `not visually verified` (accepted environment: development build
  emits no bundle; no dev-server touch).

## Files changed

- `src/ui/harness/board/harness-board-page/theme.ts`
- `src/ui/harness/board/harness-board-page/harness-board-page.component.html`
- `src/ui/harness/board/harness-board-page/README.md`
- `src/ui/harness/workflow/harness-block-inspector/theme.ts`
- `src/ui/harness/workflow/harness-block-palette/README.md`
- `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.html`
- `src/ui/harness/workflow/harness-workflow-canvas/README.md`
- `tests/e2e/board-routing-chat-commands.e2e.ts`
- `tests/e2e/p9v-ui-live-p9a-redesign.e2e.ts`
- `tests/e2e/p9v-ui-live-projects-board-graph.e2e.ts`
- `tests/e2e/p9v-ui-live-studio.e2e.ts`
- `tests/e2e/phase2-r1-r3-controls.e2e.ts`
- `tests/e2e/phase2-screens-set2.e2e.ts`
- `tests/e2e/saa-4061-workflow-canvas.e2e.ts`
- `tests/e2e/saa-4084-workflow-a11y.e2e.ts`
- `tests/e2e/workflow-live-run.e2e.ts`
- `tests/unit/frontend/harness-ui/b6-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md` (B6 accessibility row)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B6-FIX1-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `IHarnessBoardPageTheme` (`avatarSm`, `avatar`, `pill`,
`graphIcon`), `harness-block-inspector/theme.ts` module `@summary`,
`harness-workflow-canvas/README.md` public API + data hooks, `harness-board-page/README.md`
data-slot contract, `harness-block-palette/README.md` testid contract.

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0` (no output).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline `ERROR`s (`grep -c ERROR` = 3: TS2322
  `src/app/components/main/main.component.html:22:13`, TS2344
  `src/app/components/shell/root-shell.component.ts:139:58`, TS2322
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46:33`); 0 new
  errors.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> `Test Suites: 1 failed, 6 passed, 7 total; Tests: 2 failed, 74 passed, 76 total`;
  only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` missing
  `dist/client2/browser/styles.css`; `b6-standards.test.ts` 8/8 passed.
- `./node_modules/.bin/eslint` on changed `.ts`/spec/e2e files -> exit 0 (0 errors; the two
  `.html` files are not linted by the repo config).
- Contrast checker on F1/F2 pairs -> AA Normal Text PASS (`14.95`, `16.48`, `6.87`).
- Visual verification: `not visually verified` (accepted environment).

## Tokens

- implementer B6 fix round 1: input: not available, output: not available (harness exposes no
  token usage).

## Flags

`DECISION FLAGGED FOR REVIEW: added documented data-slot hooks and the workflow-stage-legend testid to the B6 templates to migrate stale e2e selectors vs keeping class selectors or forcing all assertions through existing testids — existing hooks did not identify node kind/status/gate/io/ports/legend swatches/card title/assignee/cost rows without weakening assertions; followed the existing graph/B4/B5 data-slot pattern and updated READMEs.`

`DECISION FLAGGED FOR REVIEW: left pre-existing non-B6 legacy selectors (harness-workflow__toggle, harness-workflow__tab, harness-session-panel__*, harness-inspector__close) untouched vs migrating them — they target obsolete chat workflow-panel/session-panel/shell-inspector components outside batch B6 and were already stale at base; all B6-component selectors are migrated.`

Commit: `DECAF-895 fix(ui-harness): batch B6 review round 1` on top of `3c2db6c` (hash in the
commit itself; verified with `git log --oneline -1` and `git status --short` before reporting).

STATUS: DONE
