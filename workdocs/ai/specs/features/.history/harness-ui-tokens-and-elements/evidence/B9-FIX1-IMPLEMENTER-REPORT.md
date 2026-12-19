# B9 fix round 1 — implementer report

Task: `working/harness-ui-b9-fix1.md` (page id `01a28c4f-e5c6-7470-aff5-ca7d2f7c62d1`,
`truncated: false`, 1,522 chars), following `working/harness-ui-b3-fix1.md` with the B3 -> B9
substitutions and the parallel-lane rules (`working/harness-ui-parallel-rules.md`).
Reviewer report: `evidence/B9-REVIEWER-REPORT.md` (blocking F1-F4). Reviewer doc-only commit
`6903ace` not redone.

- Workdir: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Base head: `713dc86` (`git log --oneline -1`; B9 commit `507e3c5`)

## Findings fixed

### F1 — steps row layout restored

Added the `stepsItem` slot to `IGenuiNodeTheme`/`genuiNodeTheme`
(`'flex items-start gap-2'` = old `display:flex; gap:0.5rem; align-items:flex-start`) and bound
`[class]="theme.stepsItem"` on the `<li>` at `genui-node.component.html:368`. JSDoc updated.

Proof (after fix):

```
$ grep -n "stepsItem" src/ui/gen-ui/components/genui-node/theme.ts src/ui/gen-ui/components/genui-node/genui-node.component.html
src/ui/gen-ui/components/genui-node/theme.ts:160: * @property {string} stepsItem - One step row (flex row, top aligned, gap between dot and text).
src/ui/gen-ui/components/genui-node/theme.ts:324:  readonly stepsItem: string;
src/ui/gen-ui/components/genui-node/theme.ts:572:  stepsItem: 'flex items-start gap-2',
src/ui/gen-ui/components/genui-node/genui-node.component.html:368:              <li [class]="theme.stepsItem" [attr.data-state]="stepState($index, n().current)">
```

Tests: `b9-standards.test.ts` "keeps the steps row flex layout slot bound on every step item"
(fails without the slot/binding); `genui-node.component.spec.ts` "lays out each step row with
the stepsItem flex slot".

### F2 — single-date `n().value` fallback restored

`genui-node.component.html:778` now binds
`[value]="fieldValue(dateKey(node(), '')) || (n().value ?? '')"`, keeping `dateKey` for the field
key (same fallback as base `63c742e`). Range branch left unchanged (noted by the reviewer as
pre-existing).

Proof (after fix):

```
$ nl -ba src/ui/gen-ui/components/genui-node/genui-node.component.html | sed -n '774,784p'
   774	              <ngx-decaf-input
   775	                type="date"
   776	                [for]="fieldId('date')"
   777	                [name]="dateKey(node(), '')"
   778	                [value]="fieldValue(dateKey(node(), '')) || (n().value ?? '')"
   779	                [min]="n().min ?? ''"
   780	                [max]="n().max ?? ''"
   781	                data-testid="genui-date"
   782	                (inputEvent)="onText($event, dateKey(node(), ''))"
   783	                (changeEvent)="onText($event, dateKey(node(), ''))"
   784	              ></ngx-decaf-input>
```

Tests: `b9-standards.test.ts` "keeps the authored date-picker default as the single-date
fallback"; `genui-node.component.spec.ts` "renders the authored date-picker value when no field
value is stored" and "prefers the stored field value over the authored date-picker default".

### F3 — light hero subtitle AA contrast

`heroSubtitle` changed from `m-0 text-gray-500 dark:text-gray-400` to
`m-0 text-gray-600 dark:text-gray-400`. Resolved pairs proven with `contrast_checker.py`:

```
OLD hero subtitle gray-500 on light hero page: #6a7282 on #e4e4e4 ratio=3.8 AA=FAIL
OLD hero subtitle gray-500 on light hero card: #6a7282 on #e9e9e9 ratio=3.98 AA=FAIL
NEW hero subtitle gray-600 on light hero page: #4a5565 on #e4e4e4 ratio=5.94 AA=PASS
NEW hero subtitle gray-600 on light hero card: #4a5565 on #e9e9e9 ratio=6.23 AA=PASS
NEW dark hero subtitle gray-400 on dark hero page: #99a1af on #2d2e2f ratio=5.23 AA=PASS
NEW dark hero subtitle gray-400 on dark hero card: #99a1af on #363738 ratio=4.58 AA=PASS
```

Same-pair grep over the B9 theme file (`text-gray-500 dark:text-gray-400`):

```
$ grep -n "text-gray-500 dark:text-gray-400\|opacity-70" src/ui/gen-ui/components/genui-node/theme.ts
8: * `text-gray-500 dark:text-gray-400` pairing on neutral surfaces, `text-gray-600 dark:text-gray-400`
415:  gate: 'm-0 mb-1 text-[0.72rem] text-gray-500 dark:text-gray-400',
424:  fieldOutput: 'text-xs text-gray-500 dark:text-gray-400',
435:  textMuted: 'text-gray-500 dark:text-gray-400',
490:  statLabel: 'text-xs text-gray-500 dark:text-gray-400',
509:  arrow: 'inline-flex flex-col items-center gap-[0.15rem] text-gray-500 dark:text-gray-400',
523:  blocksTitle: 'text-xs text-gray-500 dark:text-gray-400',
525:  blocksLabel: 'min-w-16 text-[0.72rem] text-gray-500 dark:text-gray-400',
578:  stepsDesc: 'm-0 text-[0.78rem] text-gray-500 dark:text-gray-400',
581:  keyvalueTerm: 'text-[0.8rem] text-gray-500 dark:text-gray-400',
585:  timelineTime: 'block text-[0.7rem] text-gray-500 dark:text-gray-400',
587:  timelineDesc: 'm-0 text-[0.78rem] text-gray-500 dark:text-gray-400',
607:  choicesHint: 'basis-full text-xs text-gray-500 dark:text-gray-400',
611:  submitProgress: 'text-xs text-gray-500 dark:text-gray-400',
631:  imageCaption: 'text-[0.72rem] text-gray-500 dark:text-gray-400',
646:  entityDesc: 'm-0 text-[0.8rem] text-gray-500 dark:text-gray-400',
```

All remaining `text-gray-500 dark:text-gray-400` slots sit on neutral surfaces (page `#fafafa`,
white, `gray-50`): reconciled via the resolved backgrounds; the only tinted `gray-100` surface was
`iconTile` with `iconTones.muted` (`#6a7282` on `#f3f4f6` = 4.39 FAIL), fixed as a sibling by
changing `iconTones.muted` (and `textTones.muted` for consistency) to
`text-gray-600 dark:text-gray-400` (`#4a5565` on `#f3f4f6` = 6.87 PASS). The module JSDoc was
updated to state which muted pair applies on which surface.

### F4 — dark blocks `accent` cell subtext AA contrast

`blocksCellSub` dropped `opacity-70` (`'text-[0.6rem]'`), so the subtext inherits the
full-contrast text ink. Every `blocksCellBg` tone rechecked in both themes, page and card
surfaces, with the resolved palette (light page `#fafafa`, card `#ffffff`, primary-500 `#1f1f1f`,
success-500 `#16a34a`, warning-500 `#c2412d`, error-500 `#9d0006`, inherited ink `#101828`;
dark page `#181819`, card `#212223`, primary-400 `#eeeff0`, success-500 `#4ade80`,
warning-500 `#f06445`, error-500 `#fb4934`, inherited ink `#ffffff`), all AA Normal Text PASS:
light fill 13.96/14.62, outline 17.00/17.75, plain 17.00/17.75, accent 7.91/8.28, success
13.69/14.21, warning 12.77/13.27, danger 11.41/11.87; dark fill 13.61/11.93, outline
17.74/15.94, plain 17.74/15.94, accent 6.00/5.42, success 11.41/10.12, warning 13.53/12.13,
danger 13.99/12.54 (page/card).

```
OLD dark blocks accent subtext (opacity-70): #cacbcc on #69696a ratio=3.38 AA=FAIL
NEW dark blocks accent subtext full ink (card): #ffffff on #69696a ratio=5.48 AA=PASS
NEW dark blocks accent subtext full ink (page): #ffffff on #636364 ratio=6.0 AA=PASS
NEW light blocks accent subtext full ink (card): #101828 on #b1b1b1 ratio=8.28 AA=PASS
```

`b9-standards.test.ts` "keeps the tinted-surface slots on AA-safe full-contrast ink" guards F3/F4
and the muted icon pair.

## Gates and proofs after fix

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="b9-standards" --runInBand --verbose` -> 10/10 passed.
- Full `tests/unit/frontend/harness-ui` group -> 1 failed suite / 8 passed, 2 failed / 92 passed /
  94 total; only `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`,
  expected baseline).
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD_EXIT=1`, 74 `ERROR` blocks (same accepted environment drift as the reviewer); `grep -n genui-node /tmp/b9fix1-ng.log` returns no line (0 hits).
- Scoped eslint on changed TS/spec/test files -> `ESLINT=0`.
- `git diff --check` on changed files -> `CHECK=0`.
- `a11y_scanner.py src/ui/gen-ui/components/genui-node --format text` -> same 4 findings as the
  review (`media-no-captions` video schema gap; `landmark-no-main`, `landmark-no-skip-link`,
  `heading-missing-h1` fragment/page-level triage); no new finding.
- Representative contrast pairs quoted with resolved hex values above; `not visually verified`
  (build emits no bundle, accepted environment).

## Files changed

- `src/ui/gen-ui/components/genui-node/theme.ts`
- `src/ui/gen-ui/components/genui-node/genui-node.component.html`
- `src/ui/gen-ui/components/genui-node/genui-node.component.spec.ts`
- `tests/unit/frontend/harness-ui/b9-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B9-FIX1-IMPLEMENTER-REPORT.md`

Documented symbols updated: `IGenuiNodeTheme.stepsItem` / `genuiNodeTheme.stepsItem`,
`blocksCellSub`, `heroSubtitle`, module summary of `theme.ts`.

Flagged decisions:

`DECISION FLAGGED FOR REVIEW: also changed textTones.muted and iconTones.muted to text-gray-600 dark:text-gray-400 (sibling of the F3 pair found by the same-pair grep; iconTones.muted on iconTile gray-100 was 4.39 FAIL) vs leaving them at text-gray-500 — gray-600 passes on every neutral and tinted surface in light while keeping the same dark pair.`

## Tokens

- implementer B9 fix1: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
