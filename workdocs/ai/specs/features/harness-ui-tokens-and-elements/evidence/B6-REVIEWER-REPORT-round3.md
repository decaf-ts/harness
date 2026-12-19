# B6 reviewer report — round 3 (incremental)

Reviewer task: `working/harness-ui-b6-reviewer-round3.md` (page id
`01a28c4f-f242-7ec2-a89e-e51c1933601d`, `truncated: false`, 1091 chars), read with
`memory_read_page` (`workspace` default, project `decaf-ts-harness`). It points at
`working/harness-ui-b6-reviewer-round2.md` (`01a28c01-ecb5-70f3-b8aa-6ab3f566272d`,
`truncated: false`, 941 chars), `working/harness-ui-b3-reviewer-round2.md`
(`01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`, `truncated: false`, 1577 chars) and
`working/harness-ui-parallel-rules.md` (`01a28c01-beab-7620-ac14-54e13bb337fb`,
`truncated: false`, 3813 chars). Scope is the round-2 fix commit `4c2d052` on top of
`507e3c5` (diff `9edd4f4..4c2d052`, judged only for that commit and B6's folders/e2e
files); S1, B1-B5, B7 and B9 were not re-reviewed.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head at review: `713dc86`
- Base for the incremental check: `9edd4f4` (`DECAF-895 docs(ui-harness): batch B6 review doc fixes`)
- Commit under review: `4c2d0522356c8e905dc8817898c032ffd2b8d48d`
  (`DECAF-895 fix(ui-harness): batch B6 review round 2`)
- Commit content (`git diff-tree --no-commit-id --name-only -r 4c2d052`): 4 B6 code/test files
  plus `evidence/B6-FIX2-IMPLEMENTER-REPORT.md`:
  - `src/ui/harness/board/harness-board-page/theme.ts` (`priority` class + JSDoc)
  - `tests/e2e/saa-4084-workflow-a11y.e2e.ts` (3 `SCOPED_HOOKS` entries)
  - `tests/e2e/saa-4061-workflow-canvas.e2e.ts` (`CANVAS_TARGET` regex, 2 call sites)
  - `tests/e2e/board-routing-chat-commands.e2e.ts` (`"data-route"` in `REPAIRED_DRAWER_HOOKS`)
- Code/test diff of `4c2d052`: 12 insertions(+), 4 deletions(-).
- Other lanes' work in the same file range: `63c742e` (B7) also touched
  `tests/e2e/board-routing-chat-commands.e2e.ts` (chat slash palette selectors at lines
  115, 560, 715) — excluded from this review. Unknown concurrent lanes left uncommitted
  edits in the tree during this session (including `tests/e2e/board-routing-chat-commands.e2e.ts:645`,
  a chat slash palette assertion); untouched, and outside commit `4c2d052`. All evidence below
  for the reviewed commit was also verified against `git show 4c2d052`.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 74 `ERROR` blocks — NOT the accepted 3-error baseline; see environment note below. None stems from `4c2d052` (the only Angular source change is a Tailwind class string in `theme.ts`; the e2e files are outside the Angular build) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 8 passed, 9 total`; `Tests: 2 failed, 92 passed, 94 total`; only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b6-standards.test.ts` passes (e2e syntax and stale-hook guards). Counts rose from the fix report's 91/89 to 94/92 between runs because other lanes concurrently edited `b7-standards.test.ts`/`b9-standards.test.ts` in the shared tree |
| Scoped eslint | `git diff --name-only 9edd4f4..4c2d052 -- <4 changed .ts files> \| xargs ./node_modules/.bin/eslint` | `ESLINT_EXIT=0` |
| Whitespace | `git diff --check 9edd4f4..4c2d052 -- <4 changed files>` | `CHECK_EXIT=0` |
| Contrast checker | `python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py <fg> <bg> --json` | every round-2 pair recomputed below; all claims match |
| Screenshots / visual | `evidence/screens/` absent; build emits no bundle | `not visually verified` (accepted environment) |

### Environment note — Angular build baseline drift (non-blocking)

The build no longer produces the 3 accepted `Model<false>` baseline errors. At this head it emits
74 `ERROR` blocks from the read-only `for-angular` dist update already flagged in the fix report
(`IDecafComponent.theme` now public, `IDecafComponent.valueOf` signature, `DcfModelDirective`
`theme`/`resolvedTheme`, Kanban `Event` payload types). Some error lines name B6 files:

```
$ grep -n -B6 -A3 'harness-board-page\|harness-workflow-canvas\|graph-canvas\|harness-block-inspector\|harness-block-palette' build.log
TS2339: Property 'task' does not exist on type 'Event'.
    ../ui/harness/board/harness-board-page/harness-board-page.component.html:80:48
TS2345: Argument of type 'Event' is not assignable to parameter of type 'TaskMoveEvent<TaskView>'.
    ../ui/harness/board/harness-board-page/harness-board-page.component.html:82:31
TS2345: Argument of type 'Event' is not assignable to parameter of type 'TaskMoveRejectedEvent<TaskView>'.
    ../ui/harness/board/harness-board-page/harness-board-page.component.html:83:45
TS2416: Property 'valueOf' in type 'HarnessBoardPage' is not assignable to the same property in base type 'IDecafComponent'.
    ../ui/harness/board/harness-board-page/harness-board-page.component.ts:267:2
TS2420: Class 'GraphCanvas' incorrectly implements interface 'IDecafComponent'.
    Property 'theme' is protected in type 'GraphCanvas' but public in type 'IDecafComponent'.
    ../ui/harness/graph/graph-canvas/graph-canvas.component.ts:82:13
TS2416: Property 'valueOf' in type 'HarnessBlockInspector' ... not assignable ... 'IDecafComponent'
    ../ui/harness/workflow/harness-block-inspector/harness-block-inspector.component.ts:150:2
TS2420: Class 'HarnessBlockPalette' incorrectly implements interface 'IDecafComponent'.
    ../ui/harness/workflow/harness-block-palette/harness-block-palette.component.ts:55:13
TS2416: Property 'valueOf' in type 'HarnessWorkflowCanvas' ... not assignable ... 'IDecafComponent'
    ../ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.ts:638:2
```

Every one is the same library-interface drift class present across 74 sites in app, shell,
agent, plugins and untouched components; none is caused by `4c2d052` (which changes only a
Tailwind class string and two string literals in `theme.ts`, plus Playwright e2e files). The
library is read-only under the parallel-lane rules, so this is recorded as an environment
regression, not a B6 finding; re-run `ng build` once the `for-angular` dist settles.

## Round-2 findings re-run at head

### F5 — neutral `priority` pill still fails AA: FIXED

```
$ grep -n -A2 '^  priority:' src/ui/harness/board/harness-board-page/theme.ts
219:  priority:
220-    'inline-flex h-[18px] items-center rounded-full bg-gray-100 px-[7px] text-[10.5px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-400',
221-  spacer: 'flex-1',
$ grep -n 'priority -' src/ui/harness/board/harness-board-page/theme.ts
46: * @property {string} priority - Priority pill base; the neutral muted text uses `text-gray-600` on `bg-gray-100` for AA in light mode.
$ python3 .../contrast_checker.py '#4a5565' '#f3f4f6' --json
"ratio": 6.87, "AA Normal Text" required 4.5 -> "pass": true
$ python3 .../contrast_checker.py '#6a7282' '#f3f4f6' --json
"ratio": 4.39, "AA Normal Text" required 4.5 -> "pass": false   (old pair, no longer used)
```

The JSDoc wording matches `pill` (`theme.ts:57`) and `graphIcon` (`theme.ts:73`), and the pair
is recorded in the `IHarnessBoardPageTheme` JSDoc as required. Dark pairing unchanged
(`dark:bg-white/10 dark:text-gray-400`), recomputed below.

### F6 — `saa-4084` scoped axe filter weakened by the `SCOPED_CLASSES` -> `SCOPED_HOOKS` migration: FIXED

```
$ grep -n 'SCOPED_HOOKS' -A14 tests/e2e/saa-4084-workflow-a11y.e2e.ts
35:const SCOPED_HOOKS = [
36-  'data-slot="node-kind"',
37-  'data-testid="workflow-publish"',
38-  'data-testid="workflow-mix"',
39-  'data-slot="badge"',
40-  'data-testid="workflow-add-block"',
41-  'data-testid="workflow-run-start"',
42-  'data-testid="workflow-remove-edge"',
43-  'data-slot="node-status"',
44-  'data-slot="node-gate"',
45-  'data-testid="workflow-run-status"',
46-  'data-slot="log-line-error"',
47-];
```

The three required hooks are present, and the template shape proof at head:

```
$ grep -n 'workflow-mix\|data-slot="badge"\|workflow-publish\|workflow-add-block\|workflow-run-start' src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.html
7:      <div [class]="theme.mix" data-testid="workflow-mix" [attr.data-mix]="mix().badge">
8:        <span [class]="theme.badge[mix().badge]" data-slot="badge">
60:        data-testid="workflow-publish"
135:          data-testid="workflow-add-block"
391:            data-testid="workflow-run-start"
```

The round-2 probe target shapes (`span[data-slot="badge"]`,
`ngx-decaf-button[data-testid="workflow-run-start"] > button`,
`ngx-decaf-button[data-testid="workflow-add-block"] > button`,
`ngx-decaf-button[data-testid="workflow-publish"] > button`, `span[data-slot="node-kind"]`) all
contain one of these hooks, so `SCOPED_HOOKS.some(hook => node.target.join(" ").includes(hook))`
matches every one of them. The round-1 retest conditions (primary buttons publish, add-block,
run-start; Mixed badge span; node-kind/status/gate; run-status; log-line-error; remove-edge) are
covered without weakening.

## Round-1 findings re-verified unchanged at head

```
$ grep -n -A2 'avatarSm:\|^  avatar:' src/ui/harness/board/harness-board-page/theme.ts
232:  avatarSm:
233-    'grid h-5 w-5 place-items-center rounded-[7px] bg-primary-600 text-[9px] font-bold text-white dark:bg-primary-500 dark:text-gray-950',
256:  avatar:
257-    'grid h-[22px] w-[22px] place-items-center rounded-[7px] bg-primary-600 text-[9px] font-bold text-white dark:bg-primary-500 dark:text-gray-950',
$ grep -n -A2 '^  pill:\|^  graphIcon:' src/ui/harness/board/harness-board-page/theme.ts
235:  pill:
236-    'inline-flex h-[18px] items-center whitespace-nowrap rounded-full bg-gray-100 px-[7px] text-[10px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-400',
262:  graphIcon:
263-    'inline-grid h-[18px] w-[18px] place-items-center rounded-full bg-gray-100 text-[9px] text-gray-600 dark:bg-white/10 dark:text-gray-400',
$ grep -n 'fieldset' src/ui/harness/workflow/harness-block-inspector/theme.ts || echo no-fieldset
no-fieldset
$ grep -n 'execution group' src/ui/harness/workflow/harness-block-inspector/theme.ts
7: * (`empty`, the routing rows, the execution group and the kind-specific fields) render only
```

## Contrast pairs recomputed at head

| Pair (fg/bg) | Ratio | AA Normal Text | Where |
| --- | --- | --- | --- |
| `#4a5565` / `#f3f4f6` | 6.87 | pass (>= 4.5) | `priority`, `pill`, `graphIcon` light, and `cancelled` badge/state light |
| `#6a7282` / `#f3f4f6` | 4.39 | fail (old pair, removed) | no slot uses it on `bg-gray-100` |
| `#030712` / `#dddedf` | 14.95 | pass | avatar dark (`dark:bg-primary-500 dark:text-gray-950`) |
| `#ffffff` / `#1f1f1f` | 16.48 | pass | avatar light (`bg-primary-600 text-white`) |
| `#6a7282` / `#ffffff` | 4.84 | pass | board muted text on white surfaces |
| `#99a1af` / `#0b0e19` | 7.4 | pass | dark muted text over dark page ground |

Sibling grep across all five B6 theme files for the failing `gray-500` on `gray-100` pair:

```
$ grep -rn "text-gray-500[^']*bg-gray-100\|bg-gray-100[^']*text-gray-500\|text-gray-500[^\"]*bg-gray-100\|bg-gray-100[^\"]*text-gray-500" \
  src/ui/harness/board/harness-board-page src/ui/harness/graph/graph-canvas \
  src/ui/harness/workflow/harness-block-inspector src/ui/harness/workflow/harness-block-palette \
  src/ui/harness/workflow/harness-workflow-canvas --include='theme.ts'
src/ui/harness/board/harness-board-page/theme.ts:22: * `text-gray-500 dark:text-gray-400`, with `text-gray-600` on `bg-gray-100` for the neutral pills
```

Only the module-summary prose matches; zero class slots use the pair. All `bg-gray-100` slots in
B6 themes:

- board `theme.ts:220` (`priority` `text-gray-600`), `:236` (`pill` `text-gray-600`), `:263`
  (`graphIcon` `text-gray-600`), `:287` (`action` `text-gray-900` over `bg-gray-100`,
  `dark:bg-white/10 dark:text-white`) — all pass.
- workflow `theme.ts:352` (`logEvent`, no colour utility; inherits `text-gray-900 dark:text-white`
  from the canvas root `theme.ts:246`), `:401` and `:417` (`cancelled` badge/state,
  `text-gray-600`, `dark:text-gray-300`) — all pass; no `text-gray-500` ancestor.
- graph-canvas, harness-block-inspector and harness-block-palette themes contain no `bg-gray-100`.
- Remaining `text-gray-500` slots in B6 themes sit on `bg-white`, transparent, or `bg-gray-50`
  surfaces (round-1/2 reviewed), never on `bg-gray-100`.

## Notes (non-blocking)

- **Non-blocking e2e notes handled:** `tests/e2e/saa-4061-workflow-canvas.e2e.ts:31` now defines
  `CANVAS_TARGET = /\[data-slot=|\[data-testid="(?:workflow-|studio-workflows-page)|dcf-harness-workflow-canvas|\[data-mix=|\[data-block-kind=/u`
  and both filters at `:303` and `:332` use it. Each alternative matches a template hook:
  `data-slot` on node kind/status/gate/ports/swatch/log-line-error, `data-testid="workflow-*"`
  on every workflow control (`:82,108,135,164,195,258,...`), `data-testid="studio-workflows-page"`
  on the root section (`:1`), `[data-mix=]` on `:7`, `[data-block-kind=]` on `:204`, and the root
  class `dcf-harness-workflow-canvas` in `theme.ts:246`. This replaces the stale
  `/harness-workflow/u` filter as round 2 suggested.
- **`board-routing-chat-commands.e2e.ts:499`:** `"data-route"` added to
  `REPAIRED_DRAWER_HOOKS`; in the committed template `data-route` appears only on the drawer
  route chip (`harness-board-page.component.html:204`), so the guard now also catches axe's
  order-independent `span[data-route="..."]` target without widening to unrelated elements.
  The other changes in this file under `9edd4f4..4c2d052` are B7's (`63c742e`), excluded.
- **Playwright e2e not executed** (no bundle in the accepted environment); the Jest e2e
  syntax/stale-hook guard (`b6-standards.test.ts`) passes.
- **No new defect of the round-1 classes:** commit `4c2d052` changes no markup, ARIA attribute,
  id, or component behaviour; no new ARIA on non-focusable hosts, no shared/fixed ids, no
  weakened assertions, no stale docs. No documentation-only leftover was found, so the reviewer
  made no commit this round.
- **Visual verification:** `not visually verified` (accepted environment).
- **Tokens:** implementer/fix and reviewer token counts: not available (harness exposes no token
  usage).
- **`REPORT.md`:** untouched by this review (orchestrator-owned).

VERDICT: APPROVED
STATUS: DONE
