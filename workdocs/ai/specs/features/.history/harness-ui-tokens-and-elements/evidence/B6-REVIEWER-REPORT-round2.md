# B6 reviewer report — round 2 (incremental)

Reviewer task: `working/harness-ui-b6-reviewer-round2.md` (page id
`01a28c01-ecb5-70f3-b8aa-6ab3f566272d`, read with `memory_read_page`, `truncated: false`,
941 chars), which substitutes B3 -> B6 in `working/harness-ui-b3-reviewer-round2.md`
(page id `01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`, `truncated: false`, 1577 chars), with the
parallel-lane rules from `working/harness-ui-parallel-rules.md`
(page id `01a28c01-beab-7620-ac14-54e13bb337fb`, `truncated: false`, 3813 chars). Scope is the
incremental diff `3c2db6c..a3fe0a5` (F1-F4 fix and round-1 defect classes); S1 and B1-B5 were
not re-reviewed.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Round-1 base: `3c2db6cedc0bc4741c07d43b28dec2da7aca49dc`
  (`DECAF-895 refactor(ui-harness): batch B6 native elements and standards`)
- Head under review: `a3fe0a5` (`DECAF-895 fix(ui-harness): batch B6 review round 1`)
- Incremental diff: 19 files, 490 insertions(+), 177 deletions(-)
- Working tree: other lane's uncommitted `src/ui/agent/components/chat-composer/*` files left
  untouched. Reviewer doc-only fix committed separately as `9edd4f4`
  (`DECAF-895 docs(ui-harness): batch B6 review doc fixes`, 1 file:
  `src/ui/harness/board/harness-board-page/theme.ts` module summary only).

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, exactly the 3 accepted baseline `ERROR` blocks (`grep -c ERROR` = 3): TS2322 `main.component.html:22`, TS2344 `root-shell.component.ts:139`, TS2322 `dsw-settings-drawer.component.html:46`; no new error, no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 6 passed, 7 total`; `Tests: 2 failed, 74 passed, 76 total`; only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b6-standards.test.ts` 8/8 passed (incl. new e2e syntax and stale-hook tests) |
| Scoped eslint | `git diff --name-only 3c2db6c..a3fe0a5 -- '*.ts' \| xargs ./node_modules/.bin/eslint` | `ESLINT_EXIT=0` |
| Whitespace | `git diff --check 3c2db6c..a3fe0a5` | `CHECK_EXIT=0` |
| Contrast checker | `python3 .../accessibility-audit/scripts/contrast_checker.py <fg> <bg> --json` | every ratio claimed by the fix recomputed below; tokens converted from `tokens.css`/Tailwind `oklch`: gray-100 `#f3f4f6`, gray-500 `#6a7282`, gray-600 `#4a5565`, gray-950 `#030712`, light primary-600 `#1f1f1f`, dark primary-500 `#dddedf` |
| Screenshots / visual | `evidence/screens/` absent; build emits no bundle | `not visually verified` (accepted environment) |

## Round-1 findings re-run at head

### F1 — dark-mode primary avatars fail AA contrast: FIXED

```
$ grep -n -A2 'avatarSm:\|^  avatar:' src/ui/harness/board/harness-board-page/theme.ts
231:  avatarSm:
232-    'grid h-5 w-5 place-items-center rounded-[7px] bg-primary-600 text-[9px] font-bold text-white dark:bg-primary-500 dark:text-gray-950',
255:  avatar:
256-    'grid h-[22px] w-[22px] place-items-center rounded-[7px] bg-primary-600 text-[9px] font-bold text-white dark:bg-primary-500 dark:text-gray-950',
$ python3 .../contrast_checker.py '#030712' '#dddedf' --json   -> "ratio": 14.95, "pass": true (AA Normal Text)
$ python3 .../contrast_checker.py '#ffffff' '#1f1f1f' --json   -> "ratio": 16.48, "pass": true (AA Normal Text)
```

Both avatars now flip the foreground in dark mode; recomputed ratios match the fix claim
(14.95 dark, 16.48 light) and `dark:text-gray-950` resolves to `#030712`.

### F2 — light-mode muted text on `gray-100`: FIXED for `pill`/`graphIcon`, sibling missed

```
$ grep -n -A2 '^  pill:\|^  graphIcon:' src/ui/harness/board/harness-board-page/theme.ts
234:  pill:
235-    'inline-flex h-[18px] items-center whitespace-nowrap rounded-full bg-gray-100 px-[7px] text-[10px] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-400',
261:  graphIcon:
262-    'inline-grid h-[18px] w-[18px] place-items-center rounded-full bg-gray-100 text-[9px] text-gray-600 dark:bg-white/10 dark:text-gray-400',
$ python3 .../contrast_checker.py '#4a5565' '#f3f4f6' --json  -> "ratio": 6.87, "pass": true (AA Normal Text)
```

The two named slots are fixed and the claimed ratio matches. The same B6 theme file still has
the identical failing pair on the neutral `priority` pill — blocking finding F5 below.

### F4 — stale inspector theme JSDoc: FIXED

```
$ grep -n 'fieldset' src/ui/harness/workflow/harness-block-inspector/theme.ts || echo no-fieldset
no-fieldset
$ grep -n 'execution group' src/ui/harness/workflow/harness-block-inspector/theme.ts
7: * (`empty`, the routing rows, the execution group and the kind-specific fields) render only
```

Matches the template `role="group"` at `harness-block-inspector.component.html:101`, the
component JSDoc and README.

## Blocking findings

### F5 — neutral `priority` pill still fails AA (same `#6a7282/#f3f4f6` pair as round-1 F2)

`harnessBoardPageTheme.priority` (the neutral base for every priority other than
`high`/`critical` — rendered by the card at
`harness-board-page.component.html:97-102` and the drawer header at `:150`) still uses
`text-gray-500` on `bg-gray-100`:

```
$ grep -n -A1 '^  priority:' src/ui/harness/board/harness-board-page/theme.ts
218:  priority:
219-    'inline-flex h-[18px] items-center rounded-full bg-gray-100 px-[7px] text-[10.5px] font-semibold text-gray-500 dark:bg-white/10 dark:text-gray-400',
$ python3 .../contrast_checker.py '#6a7282' '#f3f4f6' --json
"ratio": 4.39,
"AA Normal Text", "required": 4.5, "pass": false
$ python3 .../contrast_checker.py '#4a5565' '#f3f4f6' --json
"ratio": 6.87,
"AA Normal Text", "required": 4.5, "pass": true
```

This is the exact pair round-1 F2 fixed on `pill`/`graphIcon` (and B5 round 2 fixed on its
neutral pill); the fix report's "0 unresolved real" claim is therefore incomplete in a
B6-changed theme file.

**Required output:** change `priority` at `theme.ts:219` to `text-gray-600` (6.87:1 PASS in
light; keep `dark:bg-white/10 dark:text-gray-400`) and record the pair in the theme JSDoc for
`priority`, matching `pill`/`graphIcon`.

### F6 — `saa-4084` scoped axe filter weakened by the `SCOPED_CLASSES` -> `SCOPED_HOOKS` migration

The incremental fix replaced the retest selector list with attribute hooks, but dropped two
classes of target from the scoped contrast guard:

```
$ grep -n 'SCOPED_HOOKS' -A10 tests/e2e/saa-4084-workflow-a11y.e2e.ts
35:const SCOPED_HOOKS = [
36-  'data-slot="node-kind"',
37-  'data-testid="workflow-publish"',
38-  'data-testid="workflow-mix"',
39-  'data-testid="workflow-remove-edge"',
40-  'data-slot="node-status"',
41-  'data-slot="node-gate"',
42-  'data-testid="workflow-run-status"',
43-  'data-slot="log-line-error"',
44-];
$ grep -n 'data-testid="workflow-mix"\|data-slot="badge"\|data-testid="workflow-publish"\|data-testid="workflow-run-start"\|data-testid="workflow-add-block"' src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.html
7:      <div [class]="theme.mix" data-testid="workflow-mix" [attr.data-mix]="mix().badge">
8:        <span [class]="theme.badge[mix().badge]" data-slot="badge">
60:        data-testid="workflow-publish"
135:          data-testid="workflow-add-block"
391:            data-testid="workflow-run-start"
```

Probe over the installed axe-core bundle with the template's exact attribute shapes
(`span[data-slot="badge"]` inside `div[data-testid="workflow-mix"]`; `ngx-decaf-button
[data-testid="workflow-run-start"] > button`) shows the targets axe emits and whether
`SCOPED_HOOKS.some(hook => target.includes(hook))` matches:

```
span[data-slot="badge"] => matched hook: null
ngx-decaf-button[data-testid="workflow-run-start"] > button => matched hook: null
span[data-slot="node-kind"] => matched hook: data-slot="node-kind"
```

A `color-contrast` finding on the Mixed badge or the run/start primary button (the round-1
retest condition `.harness-workflow__button--primary` covered publish, add-block and run-start;
`.harness-workflow__mix[data-mix="mixed"] .harness-workflow__badge` named the badge span) now
lands in `otherContrastTargets` only and never fails `scopedContrast`. `workflow-mix` matches
the container, not the badge child; `workflow-publish` alone does not cover
`workflow-run-start` or `workflow-add-block`.

**Required output:** add `data-slot="badge"`, `data-testid="workflow-run-start"` and
`data-testid="workflow-add-block"` (or a canvas-root assertion covering every contrast target
inside `[data-testid="studio-workflows-page"]`) to `SCOPED_HOOKS`, so the scoped contrast guard
still covers every retest condition without weakening.

## Documentation fixed by the reviewer

- `src/ui/harness/board/harness-board-page/theme.ts` module `@summary`: noted that the muted
  palette uses `text-gray-600` on `bg-gray-100` for the neutral pills and status glyph that need
  light-mode AA (the F2 change was undocumented in the module summary). Commit `9edd4f4`
  (`DECAF-895 docs(ui-harness): batch B6 review doc fixes`) made with the exact-pathspec method;
  `git show --stat HEAD` shows only that one file. No behaviour or markup changed.

## Notes (non-blocking)

- **F3 inner-control migrations verified statically:** the five `selectOption` sites in
  `board-routing-chat-commands.e2e.ts` use `pickOption(host, label)` (`role="combobox"` click,
  exact-one `role="option"` via `hasText`, matching `select.component.html:11,28,119,132`);
  `workflow-run-input` fills target `... input` in `saa-4061`, `workflow-live-run` and
  `phase2-r1-r3-controls`; disabled/enabled assertions target `... button` in the listed files
  and `p9v-ui-live-studio` (`workflow-validate button`); the migrated hooks exist in the
  templates (`board-card-<id>`, `board-drawer-route-kind`/`data-route`, `[data-slot]`,
  `workflow-chip-<id>`/`data-selected`, `workflow-stage-legend`, `workflow-edge-<i>`/
  `workflow-remove-edge`, `workflow-name-input`, `workflow-validation`, `workflow-status`,
  `workflow-node-<id>`/`data-state`/`data-block-kind`/`data-tone`, graph legend/zoom/svg/state).
  Remaining legacy selectors in `tests/e2e` (`harness-workflow__toggle`, `harness-workflow__tab`,
  `harness-inspector__close`, `harness-session-panel__*`) belong to non-B6 chat/shell panel
  components as the implementer flagged. Playwright e2e suites were not executed (no bundle in
  the accepted environment); the Jest e2e syntax/stale-hook guard passes 8/8.
- **Stale target regex in `saa-4061-workflow-canvas.e2e.ts:299,328`:** the axe canvas filter
  still tests `/harness-workflow/u.test(node.target.join(" "))`; after B6 the semantic
  `harness-workflow__*` classes are gone, so targets such as `span[data-slot="node-kind"]` no
  longer match (same axe probe output above). The regex predates the fix commit (from `78d173a`)
  and the file was only partially migrated; worth replacing with the B6 hooks or a canvas-root
  scope in the next fix.
- **`board-routing-chat-commands.e2e.ts` `REPAIRED_DRAWER_HOOKS`:** the route-chip hook is
  `"board-drawer-route-kind"`. Axe's selector builder picks the first unique attribute selector;
  the probe shows that when `data-route` precedes `data-testid` in the DOM, the target is
  `span[data-route="agent"]`, which does not include `board-drawer-route-kind`. Adding
  `"data-route"` (or matching the `routeTone` hooks) would make the guard order-independent.
- **New hooks/README/docs:** `data-slot`/`data-selected`/`data-state` hooks are documented in
  `harness-board-page/README.md` (new anatomy paragraph), `harness-workflow-canvas/README.md`
  (data-testid contract + new hook paragraph) and `harness-block-palette/README.md` (testid
  target corrected to the `ngx-decaf-button` host); `edgeBranchOptions` is documented as the
  plain readonly array it is (`component.ts:197`) and the four `*Options` are computeds
  (`component.ts:177-196`). No new ARIA attributes, no new fixed ids/shared ids added by the
  incremental diff; template additions are `data-*` hooks only. `b6-standards.test.ts` adds e2e
  syntax transpile and stale-hook guards (8/8 green).
- **Other contrast pairs recomputed:** `#6a7282/#ffffff` 4.84 PASS (fix-report muted pair),
  `#99a1af/#0b0e19` 7.4 PASS (dark muted), `#4a5565/#f3f4f6` 6.87 PASS, `#030712/#dddedf`
  14.95 PASS, `#ffffff/#1f1f1f` 16.48 PASS. All values resolve as documented.
- **Visual verification:** `not visually verified` (accepted environment: no bundle, no
  screenshots directory, dev server 4210 untouched).
- **Tokens:** implementer/fix and reviewer token counts: not available (harness exposes no token
  usage).
- **`REPORT.md`:** untouched by this review (orchestrator-owned); only the fix's B6
  accessibility row edit is in the diff.

VERDICT: CHANGES REQUESTED
STATUS: DONE
