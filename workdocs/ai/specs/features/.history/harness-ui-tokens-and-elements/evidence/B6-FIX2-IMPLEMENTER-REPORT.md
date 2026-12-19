# B6 fix round 2 implementer report

Task page: `working/harness-ui-b6-fix2.md` (`page_id`
`01a28c3c-a352-7db1-8f87-8dee2c8b5f8c`, `truncated: false`, 1286 chars), substituting
B3 -> B6 in `working/harness-ui-b3-fix1.md` (with the parallel-lane rules page winning on
commit method, `REPORT.md` and `ng build`). Base head: `9dd4f4` chain (current head
`507e3c5` includes later parallel-lane B7/B9 commits). Worktree:
`/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`. Reviewer report:
`evidence/B6-REVIEWER-REPORT-round2.md` (CHANGES REQUESTED).

## Blocking findings

### F5 — neutral `priority` pill still fails AA (same `#6a7282/#f3f4f6` pair as round-1 F2)

Changed `harnessBoardPageTheme.priority` to `text-gray-600` (keeping
`dark:bg-white/10 dark:text-gray-400`) and recorded the pair in the `IHarnessBoardPageTheme`
JSDoc for `priority`, matching `pill`/`graphIcon`.

Proof (`grep -n -A2 '^  priority:' src/ui/harness/board/harness-board-page/theme.ts`):

```
219:  priority:
220-    'inline-flex h-[18px] items-center rounded-full bg-gray-100 px-[7px] text-[10.5px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-400',
221-  spacer: 'flex-1',
```

JSDoc proof (`grep -n 'priority -' src/ui/harness/board/harness-board-page/theme.ts`):

```
46: * @property {string} priority - Priority pill base; the neutral muted text uses `text-gray-600` on `bg-gray-100` for AA in light mode.
```

Contrast proof (`python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py '#4a5565' '#f3f4f6' --json`):

```
"ratio": 6.87,
"AA Normal Text", "required": 4.5, "ratio": 6.87, "pass": true
```

Dark pair re-check (`contrast_checker.py '#030712' '#dddedf' --json`): `"ratio": 14.95`,
AA Normal Text pass.

Sibling check across all five B6 theme files (same `text-gray-500` on `bg-gray-100` pair):

```
$ grep -rn "text-gray-500[^']*bg-gray-100\|bg-gray-100[^']*text-gray-500" \
  src/ui/harness/board/harness-board-page src/ui/harness/graph/graph-canvas \
  src/ui/harness/workflow/harness-block-inspector src/ui/harness/workflow/harness-block-palette \
  src/ui/harness/workflow/harness-workflow-canvas --include='theme.ts' || echo no-gray-500-on-gray-100
src/ui/harness/board/harness-board-page/theme.ts:22: * `text-gray-500 dark:text-gray-400`, with `text-gray-600` on `bg-gray-100` for the neutral pills
```

Only the module-summary prose matches; zero actual class slots use the failing pair. The other
`bg-gray-100` slots in B6 are `action` (`text-gray-900`), workflow `logEvent` (inherits
`text-gray-900` from root; `dark:bg-white/10` over dark root white), and workflow
`nodeStatus`/`state` `cancelled` entries (`text-gray-600`, already passing). Workflow
`logEvent` has no `text-gray-500` ancestor (`logHead` has no colour utilities; root is
`text-gray-900 dark:text-white`), so it is not a sibling of the failing pair.

### F6 — `saa-4084` scoped axe filter weakened by the `SCOPED_CLASSES` -> `SCOPED_HOOKS` migration

Added `data-slot="badge"`, `data-testid="workflow-run-start"` and
`data-testid="workflow-add-block"` to `SCOPED_HOOKS` in
`tests/e2e/saa-4084-workflow-a11y.e2e.ts`, restoring coverage of the round-1 retest
conditions (Mixed badge span; primary buttons publish, add-block and run-start; the existing
publish, remove-edge, node-kind/status/gate, run-status and log-line-error hooks remain).

Proof (`sed -n '33,47p' tests/e2e/saa-4084-workflow-a11y.e2e.ts`):

```
// The data hooks named in the retest conditions. A color-contrast finding
// landing on any of these is a regression.
const SCOPED_HOOKS = [
  'data-slot="node-kind"',
  'data-testid="workflow-publish"',
  'data-testid="workflow-mix"',
  'data-slot="badge"',
  'data-testid="workflow-add-block"',
  'data-testid="workflow-run-start"',
  'data-testid="workflow-remove-edge"',
  'data-slot="node-status"',
  'data-slot="node-gate"',
  'data-testid="workflow-run-status"',
  'data-slot="log-line-error"',
];
```

Axe selector probe (Playwright chromium over the installed axe-core bundle and the template's
exact attribute shapes with low-contrast text, reading `SCOPED_HOOKS` from the modified e2e
file; script at `/home/demerson/.claude/jobs/bdd5686f/tmp/probe-b6-fix2.mjs`):

```
$ node /home/demerson/.claude/jobs/bdd5686f/tmp/probe-b6-fix2.mjs
span[data-slot="badge"] => matched hook: data-slot="badge"
ngx-decaf-button[data-testid="workflow-run-start"] > button => matched hook: data-testid="workflow-run-start"
ngx-decaf-button[data-testid="workflow-add-block"] > button => matched hook: data-testid="workflow-add-block"
ngx-decaf-button[data-testid="workflow-publish"] > button => matched hook: data-testid="workflow-publish"
span[data-slot="node-kind"] => matched hook: data-slot="node-kind"
```

Every previously uncovered target from the reviewer's probe now matches a hook.

## Cheap non-blocking notes handled

- `tests/e2e/saa-4061-workflow-canvas.e2e.ts`: replaced the stale
  `/harness-workflow/u` axe target filter (tests 3 and 4) with `CANVAS_TARGET`, matching the
  B6 hooks (`data-slot=`, `data-testid="workflow-`/`studio-workflows-page`,
  `dcf-harness-workflow-canvas`, `data-mix=`, `data-block-kind=`).
- `tests/e2e/board-routing-chat-commands.e2e.ts`: added `"data-route"` to
  `REPAIRED_DRAWER_HOOKS` so the route-chip guard is order-independent when axe emits
  `span[data-route="..."]` instead of the `data-testid` selector.

Proof (`grep -n 'CANVAS_TARGET\|data-route' tests/e2e/saa-4061-workflow-canvas.e2e.ts tests/e2e/board-routing-chat-commands.e2e.ts`):

```
tests/e2e/saa-4061-workflow-canvas.e2e.ts:31:const CANVAS_TARGET =
tests/e2e/saa-4061-workflow-canvas.e2e.ts:303:      violation.nodes.filter((node) => CANVAS_TARGET.test(node.target.join(" ")))
tests/e2e/saa-4061-workflow-canvas.e2e.ts:332:      violation.nodes.filter((node) => CANVAS_TARGET.test(node.target.join(" ")))
tests/e2e/board-routing-chat-commands.e2e.ts:499:  "data-route",
```

## Files changed

- `src/ui/harness/board/harness-board-page/theme.ts`
- `tests/e2e/saa-4084-workflow-a11y.e2e.ts`
- `tests/e2e/saa-4061-workflow-canvas.e2e.ts`
- `tests/e2e/board-routing-chat-commands.e2e.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B6-FIX2-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `IHarnessBoardPageTheme.priority` JSDoc.

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `./node_modules/.bin/eslint` on the changed `.ts` files -> `ESLINT_EXIT=0`.
- `git diff --check` -> `CHECK_EXIT=0`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> `Test Suites: 1 failed, 8 passed, 9 total; Tests: 2 failed, 89 passed, 91 total`;
  only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT
  .../dist/client2/browser/styles.css`; `b6-standards.test.ts` 8/8 passed (including the e2e
  syntax guard).
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)`
  -> `BUILD_EXIT=1` with 74 `ERROR` blocks, all caused by the concurrent update of the
  read-only `for-angular` dist (`IDecafComponent.theme` now public, `DcfModelDirective`
  `theme`/`resolvedTheme`, Kanban event payload types, etc.) across app/shell/agent/plugins
  and untouched components; none is in a file changed by this round (the only B6 `.ts` change
  is a Tailwind class string in `theme.ts`, and the e2e files are outside the Angular build).
  Re-run the build once the library dist is settled; previous round at `9edd4f4` had the
  accepted 3 baseline errors.
- Visual verification: `not visually verified` (accepted environment).

## Tokens

- implementer B6 fix round 2: input: not available, output: not available (harness exposes no
  token usage).

## Flags

No new flagged decisions.

Commit: `DECAF-895 fix(ui-harness): batch B6 review round 2` on top of the parallel-lane head
`507e3c5` (hash in the commit itself; verified with `git show --stat HEAD` and `git status
--short` before reporting).

STATUS: DONE
