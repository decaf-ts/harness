# B9 reviewer report — round 2 (incremental)

Reviewer task: `working/harness-ui-b9-reviewer-round2.md` (workspace `default`,
project `decaf-ts-harness`, page id `01a28c53-4b99-75d2-bc95-c3b5b67d9eaf`,
`truncated: false`, 1,220 chars), read with `memory_read_page`; it substitutes B6 -> B9 in
`working/harness-ui-b6-reviewer-round2.md` (page id `01a28c01-ecb5-70f3-b8aa-6ab3f566272d`,
`truncated: false`, 941 chars), which substitutes B6 -> B3 in
`working/harness-ui-b3-reviewer-round2.md` (page id `01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`,
`truncated: false`, 1,577 chars), plus `working/harness-ui-parallel-rules.md` (page id
`01a28c01-beab-7620-ac14-54e13bb337fb`, `truncated: false`, 3,813 chars).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `aebb932` (`DECAF-895 fix(ui-harness): batch B9 review round 1`), incremental
  diff `6903ace..aebb932`; round-1 report `evidence/B9-REVIEWER-REPORT.md`, fix report
  `evidence/B9-FIX1-IMPLEMENTER-REPORT.md`.
- Current head at review: `d9ef446` (B7 lane commit `DECAF-895 fix(ui-harness): batch B7 review
  round 1`, outside B9). `git diff --name-only aebb932..HEAD -- src/ui/gen-ui/components/genui-node
  tests/unit/frontend/harness-ui/b9-standards.test.ts` is empty; `git status --short --` on the
  same paths is empty. B9 files are untouched by other lanes.
- Scope diff `git show --name-status --format= aebb932`: 5 files — `genui-node.component.html`,
  `genui-node.component.spec.ts`, `theme.ts`, `tests/unit/frontend/harness-ui/b9-standards.test.ts`,
  `evidence/B9-FIX1-IMPLEMENTER-REPORT.md` (238 insertions, 8 deletions). No other B9 or
  cross-lane file, `REPORT.md` untouched.

## Gates re-run at this head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 74 `ERROR` lines (same accepted environment drift as round 1: `IDecafComponent.theme`, `Model<false>`, etc.); `grep -n genui-node` on the log returns 0 lines. No B9 file appears. |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | `Test Suites: 1 failed, 8 passed, 9 total`; `Tests: 2 failed, 92 passed, 94 total`; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css` |
| B9 standards suite | `... jest --testPathPatterns="tests/unit/frontend/harness-ui/b9-standards" --runInBand --verbose` | `Tests: 10 passed, 10 total` (3 new tests included) |
| Scoped eslint | `./node_modules/.bin/eslint` on the 6 B9 TS/spec/test files of `507e3c5` | `ESLINT_EXIT=0` |
| Whitespace | `git diff --check 713dc86..aebb932` / `git diff --check 6903ace..aebb932` | `0` (no output) |
| Compliance greps | Python parity of the §7 regexes over non-spec `genui-node` `.html`/`.ts`/`.scss` | no BEM/state/prefix/hex/inline-style/`styles:`/`template:` hits; only expected `genui-palette` mixin, `genui-i18n` import, `genui-node` selector/testid names |
| Native elements | `rg -n '<(button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend)\b' src/ui/gen-ui/components/genui-node -g '*.html'` | only `genui-node.component.html:264 <table [class]="theme.table" data-testid="genui-table">` (documented exception) |
| `data-testid` count | base `11ac144` vs head | `0 -> 42` (never decreases; test passes) |
| Removed hooks | `b9-standards.test.ts` stale-selector test (passes) + grep of old `.genui-*` selectors outside the B9 folder and fixtures | no stale selector left in `tests/`/`src/`/`plugins/` |
| Palette mixin | `git diff --name-only 6903ace..aebb932 -- src/ui/gen-ui/components/_genui-palette.scss` | empty |
| Accessibility scanner | `python3 .../a11y_scanner.py src/ui/gen-ui/components/genui-node --format text` | same 4 findings as round 1: 1 critical `media-no-captions` (`:867`), 3 serious fragment/page (`landmark-no-main`, `landmark-no-skip-link` `:1`, `heading-missing-h1` `:73`); triaged in round 1, no new finding |
| Contrast checker | `contrast_checker.py` on every resolved pair below, cross-checked with independent OKLCH/`color-mix`/sRGB-alpha script | F1-F4 pairs pass; F5 (new) fails; full matrix below |
| Visual | `evidence/screens/` absent; build emits no bundle | `not visually verified` |

## Round-1 findings re-checked at `aebb932`

### F1 — steps row layout: FIXED, matches pre-B9

Pre-B9 rule and current implementation:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-node/genui-node.component.scss | nl -ba | sed -n '637,641p'
   637  .genui-steps li {
   638    display: flex;
   639    gap: 0.5rem;
   640    align-items: flex-start;
   641  }
$ grep -n "stepsItem" src/ui/gen-ui/components/genui-node/theme.ts src/ui/gen-ui/components/genui-node/genui-node.component.html
src/ui/gen-ui/components/genui-node/theme.ts:160: * @property {string} stepsItem - One step row (flex row, top aligned, gap between dot and text).
src/ui/gen-ui/components/genui-node/theme.ts:324:  readonly stepsItem: string;
src/ui/gen-ui/components/genui-node/theme.ts:572:  stepsItem: 'flex items-start gap-2',
src/ui/gen-ui/components/genui-node/genui-node.component.html:368:              <li [class]="theme.stepsItem" [attr.data-state]="stepState($index, n().current)">
$ nl -ba src/ui/gen-ui/components/genui-node/genui-node.component.html | sed -n '366,374p'
   366            <ol [class]="theme.steps" data-testid="genui-steps">
   367              @for (step of n().steps; track $index) {
   368                <li [class]="theme.stepsItem" [attr.data-state]="stepState($index, n().current)">
   369                  <span [class]="stepDotClass(stepState($index, n().current))" aria-hidden="true"></span>
   370                  <div>
   371                    <span [class]="theme.stepsTitle" data-testid="genui-steps-title">{{ step.title }}</span>
   372                    @if (step.desc) { <p [class]="theme.stepsDesc">{{ step.desc }}</p> }
   373                  </div>
   374                </li>
```

`flex items-start gap-2` = `display:flex; align-items:flex-start; gap:0.5rem`. Behaviour matches
pre-B9. Spec failure without fix (temporary 6903ace content of `theme.ts` +
`genui-node.component.html`, restored afterwards with matching sha256): `b9-standards.test.ts`
`✕ keeps the steps row flex layout slot bound on every step item` (along with the F2 and F3/F4
guards: `Tests: 3 failed, 7 passed, 10 total`, `JEST_NOFIX_EXIT=1`). Angular spec addition
"lays out each step row with the stepsItem flex slot" reviewed statically (Angular specs not
executable in this environment).

### F2 — single-date `n().value` fallback: FIXED, matches pre-B9

```
$ git show 63c742e:src/ui/gen-ui/components/genui-node/genui-node.component.html | nl -ba | sed -n '615,616p'
   615              <input type="date" [attr.aria-label]="n().label ?? 'date'" [value]="fieldValue(n().id) || (n().value ?? '')" [min]="n().min ?? ''" [max]="n().max ?? ''"
   616                (change)="onText($event, n().id)" />
$ nl -ba src/ui/gen-ui/components/genui-node/genui-node.component.html | sed -n '774,784p'
   774              <ngx-decaf-input
   775                type="date"
   776                [for]="fieldId('date')"
   777                [name]="dateKey(node(), '')"
   778                [value]="fieldValue(dateKey(node(), '')) || (n().value ?? '')"
   779                [min]="n().min ?? ''"
   780                [max]="n().max ?? ''"
   781                data-testid="genui-date"
   782                (inputEvent)="onText($event, dateKey(node(), ''))"
   783                (changeEvent)="onText($event, dateKey(node(), ''))"
   784              ></ngx-decaf-input>
```

The `n().value` fallback is back (`|| (n().value ?? '')`), field key stays `dateKey(node(), '')`
as round 1 required (`types.ts:344` documents `value?: string`). Range branch unchanged
(pre-existing note). Spec failure without fix: `b9-standards.test.ts` `✕ keeps the authored
date-picker default as the single-date fallback` (in the same no-fix run above). Angular spec
additions "renders the authored date-picker value..." / "prefers the stored field value..."
reviewed statically; imports and `mountNode(node, state)` signature are valid.

### F3 — light hero subtitle contrast: FIXED; sibling fixed; dark edge FAILS (F5)

```
$ nl -ba src/ui/gen-ui/components/genui-node/theme.ts | sed -n '478,485p'
   478  hero:
   479    'flex flex-col gap-[0.2rem] rounded-[14px] border border-primary-500/35 bg-linear-to-br from-primary-500/10 to-transparent p-4 dark:border-primary-400/35 dark:from-primary-400/10',
...
   484  heroSubtitle: 'm-0 text-gray-600 dark:text-gray-400',
```

Resolved palette (independent OKLCH + `color-mix(in oklch)` + sRGB alpha compositing over
`tokens.css`/`variables.css`; cross-checked with `contrast_checker.py`, all ratios agree):
gray-400 `#99a1af`, gray-500 `#6a7282`, gray-600 `#4a5565`, gray-100 `#f3f4f6`,
gray-50 `#f9fafb`, page light `#fafafa`, white `#ffffff`, light primary-500
(`--dcf-harness-color-primary: oklch(0.24 0 0)`) `#1f1f1f`, page dark `#181819`,
dark primary-400 (`color-mix(in oklch, oklch(0.9 0.002 250) 70%, white)`) `#e7e8e9`,
inherited ink light `#121212` (`oklch(0.18 0 0)`), inherited ink dark `#f4f5f6`
(`oklch(0.97 0.002 250)`).

Round-1 proof re-run (old pair):

```
$ python3 .../contrast_checker.py '#6a7282' '#e4e4e4' --json
ratio=3.8 level=AA Normal Text required=4.5 pass=False
$ python3 .../contrast_checker.py '#6a7282' '#e9e9e9' --json
ratio=3.98 level=AA Normal Text required=4.5 pass=False
```

New light pairs (`contrast_checker.py`):

- gray-600 `#4a5565` on hero-over-page `#e4e4e4`: **5.94 PASS**
- gray-600 `#4a5565` on hero-over-card `#e9e9e9`: **6.23 PASS**
- gray-600 `#4a5565` on hero-over-cardFlat `#e3e4e5`: **5.94 PASS**

Same-pair grep over B9's theme file (`text-gray-500 dark:text-gray-400` / `opacity-70`):
remaining `text-gray-500 dark:text-gray-400` slots are `gate`, `fieldOutput`, `textMuted`,
`statLabel`, `arrow`, `blocksTitle`, `blocksLabel`, `stepsDesc`, `keyvalueTerm`, `timelineTime`,
`timelineDesc`, `choicesHint`, `submitProgress`, `imageCaption`, `entityDesc` (plus module JSDoc
mentions); each renders on neutral page/card/cardFlat surfaces where gray-500 passes
light `#fafafa` 4.63 / `#ffffff` 4.84 / `#f9fafb` 4.63 and dark gray-400 `#99a1af` passes
`#181819` 6.82 / `#1f1f20` 6.33 / `#262627` 5.81. The only tinted `gray-100` surface was
`iconTile`, whose `iconTones.muted` was changed to `text-gray-600 dark:text-gray-400`:
light `#4a5565` on `#f3f4f6` **6.87 PASS** (old gray-500 `#6a7282` on `#f3f4f6` **4.39 FAIL**);
dark `#99a1af` on `#262627` **5.81 PASS** (and on a 6%-white tile inside a card `#2c2c2d`
**5.36 PASS**). Other `iconTones` all pass on the tile: light danger 13.66, success 7.74,
warning 10.36, info 17.77; dark danger 6.54, success 10.34, warning 7.01, info 13.04 (page tile).
`textTones` all pass on page/card/cardFlat in both themes (light min 7.23, dark min 5.81).
See F5 for the dark hero failure.

### F4 — dark blocks `accent` cell subtext: FIXED

```
$ nl -ba src/ui/gen-ui/components/genui-node/theme.ts | sed -n '527,540p'
   527  blocksCell:
   528    'flex min-h-[1.6rem] flex-1 flex-col items-center justify-center rounded px-1 py-[0.1rem] text-[0.72rem]',
   529  blocksCellBg: {
   530    fill: 'bg-primary-500/10 dark:bg-primary-400/10',
   531    outline:
   532      'border border-primary-500/35 bg-transparent dark:border-primary-400/35',
   533    plain: 'bg-transparent',
   534    accent: 'bg-primary-500/35 dark:bg-primary-400/35',
   535    success: 'bg-success-500/20 dark:bg-success-500/20',
   536    warning: 'bg-warning-500/20 dark:bg-warning-500/20',
   537    danger: 'bg-error-500/20 dark:bg-error-500/20',
   538  },
   539  blocksCellSub: 'text-[0.6rem]',
```

Round-1 proof re-run (old `opacity-70` pair quoted in round 1):

```
$ python3 .../contrast_checker.py '#cacbcc' '#69696a' --json
"ratio": 3.38, "level": "AA Normal Text", "required": 4.5, "pass": false
```

Recomputed with the actual resolved surfaces and inks (`blocksCellSub` no longer has
`opacity-70`, inherits full ink): OLD dark accent subtext (70% ink over accent) `#c9cacb` on
`#656566` 3.55 FAIL card / `#c8c9ca` on `#606162` 3.74 FAIL page. NEW full ink fails nowhere:
light page/card: fill 14.73/15.43, outline 17.95/18.73, plain 17.95/18.73, accent 8.35/8.74,
success 14.46/15.00, warning 13.48/14.00, danger 12.05/12.53; dark page/card: fill 12.60/11.56,
outline 16.26/15.09, plain 16.26/15.09, accent **5.69/5.33**, success 10.45/9.67, warning
12.40/11.40, danger 12.82/11.91. Dark accent card is the minimum and passes 4.5. (On a flat-card
base dark, accent remains >4.5: `#f4f5f6` on `#6a6a6b` 5.07 PASS.)

Spec guard re-run confirmed: `b9-standards.test.ts` "keeps the tinted-surface slots on AA-safe
full-contrast ink" passes at head and fails on the no-fix content.

## Blocking finding

### F5 (new, from F3 recomputation) — dark hero subtitle fails AA on a flat card surface

`heroSubtitle` keeps `dark:text-gray-400` (`#99a1af`). `theme.hero` dark paints
`dark:from-primary-400/10` over the parent surface, and `cardFlat` dark is
`dark:bg-white/[0.06]` over the dark page (`#181819` -> `#262627`; a flat card nested in a card
`dark:bg-white/[0.03]` -> `#1f1f20`, inner flat `#2c2d2d`). A `GenuiHero` (`types.ts:627`) may
be a child of `GenuiCard` (`types.ts:861`, `items: GenuiNode[]`, `flat?: boolean`), and the card
template recurses into children (`genui-node.component.html:75-77`). On the flat-card surface the
hero tint start composites to `#39393a` (10% `#e7e8e9` over `#262627`); nested flat-in-card gives
`#3f3f40`:

```
$ nl -ba src/ui/gen-ui/components/genui-node/theme.ts | sed -n '394,395p;478,479p;484p'
   394  const CARD_SURFACE = 'border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]';
   395  const CARD_FLAT_SURFACE = 'border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-white/[0.06]';
   478  hero:
   479    'flex flex-col gap-[0.2rem] rounded-[14px] border border-primary-500/35 bg-linear-to-br from-primary-500/10 to-transparent p-4 dark:border-primary-400/35 dark:from-primary-400/10',
   484  heroSubtitle: 'm-0 text-gray-600 dark:text-gray-400',
$ nl -ba src/ui/gen-ui/components/genui-node/genui-node.component.html | sed -n '65,77p;103,108p'
    65          @case ("card") {
    66            <section
    67              [class]="cardClass(node())"
    68              data-testid="genui-card"
    69              [attr.data-tone]="n().tone ?? null"
    70              [ngStyle]="{ 'border-color': n().accent ?? null }"
    71            >
    74              <div [class]="theme.cardBody" data-testid="genui-card-body">
    75                @for (child of children(node()); track $index) {
    76                  <ngx-decaf-genui-node [node]="child" [state]="state()" [depth]="depth() + 1" />
    77                }
   103          @case ("hero") {
   104            <section [class]="theme.hero" [attr.data-tone]="n().tone ?? 'accent'">
   108              @if (n().subtitle) { <p [class]="theme.heroSubtitle">{{ n().subtitle }}</p> }
$ python3 .../contrast_checker.py '#99a1af' '#39393a' --json
"ratio": 4.43, "level": "AA Normal Text", "required": 4.5, "pass": false
$ python3 .../contrast_checker.py '#99a1af' '#3f3f40' --json
"ratio": 4.04, "level": "AA Normal Text", "required": 4.5, "pass": false
```

(With the implementer's quoted `#eeeff0` dark primary-400 the flat-card tint is `#3a3a3b`, ratio
4.37, still FAIL; the page 5.29 and non-flat card `#333334` 4.85 pass.) The fix report's claim
"NEW dark hero subtitle gray-400 on dark hero card: #99a1af on #363738 ratio=4.58 AA=PASS" is
therefore not true for the flat-card surface, the third surface context of the B9 theme.

**Required output:** make `heroSubtitle` dark foreground reach >=4.5:1 on the flat-card hero tint
and nested flat-in-card tint, e.g. `heroSubtitle: 'm-0 text-gray-600 dark:text-gray-300'`
(gray-300 `#d1d5dc`: 9.34 on `#2d2d2e` page, 8.57 on `#333334` card, 7.84 on `#39393a` flat
card, 7.14 on `#3f3f40` nested flat-in-card); update the `b9-standards.test.ts` regex for
`heroSubtitle` and the `theme.ts` module summary to state the resolved pairs, and record the
recomputed dark pairs in the fix report.

## Documentation-only findings

None. `stepsItem` and the changed slots have current `theme.ts` JSDoc (`stepsItem` @property
line 160, interface line 324, `blocksCellSub` line 133, module summary lines 7-11); the README
helper list fixed in `6903ace` still matches the component's public methods. No reviewer commit
in this round. The module-summary wording about the hero panel is tied to F5 and will be
updated by the implementer with that fix.

## Notes (non-blocking)

- **Resolved palette vs fix-report hexes:** the fix report/round 1 quoted dark `primary-400`
  `#eeeff0`, dark card `#333334`/`#363738`-style values and ink `#ffffff`/`#101828`. The resolved
  CSS chain gives dark primary-400 `#e7e8e9` (`color-mix(in oklch, oklch(0.9 0.002 250) 70%,
  white)`), dark page `#181819`, dark card `#1f1f20` (`bg-white/[0.03]` over page), dark flat
  card `#262627` (`bg-white/[0.06]`), inherited ink `#f4f5f6` dark and `#121212` light. F1-F4
  conclusions still hold with the resolved values (F4 min 5.33); F5 fails under both. Reports
  should quote the resolved hexes.
- **Flagged decision `textTones.muted`:** `iconTones.muted` change is a real sibling fix
  (iconTile 4.39 -> 6.87). `textTones.muted` is inert: `textClass()` (component `.ts:255-259`)
  pushes `theme.textMuted` when `tone === 'muted'`, so muted text still renders `text-gray-500`
  (passes on its neutral page/card/cardFlat surfaces: 4.63/4.84/4.63 light, 6.82/6.33/5.81 dark).
  Not blocking; the `b9-standards` guard checks `iconTones.muted`, not `textTones.muted`.
- **Steps dot dark palette note** from round 1 (`dark:bg-success-400`/`dark:bg-secondary-light-400`
  vs old 500 accents) is unchanged; still a visual-intent check for the owner.
- **Disabled quiz/choice opacity** and **date-picker range `n().value`** notes from round 1
  remain pre-existing/out of scope.
- **Build environment drift:** `ng build` 74 errors outside B9, `tsc -p tsconfig.json --noEmit`
  0; symlink untouched, no install. `not visually verified`.

## Documented symbols check

Changed/added in `aebb932`: `IGenuiNodeTheme.stepsItem` / `genuiNodeTheme.stepsItem` (JSDoc
`theme.ts:160`, interface `:324`, value `:572`), `heroSubtitle` (`:484`), `blocksCellSub` (`:539`),
`iconTones.muted` (`:516`), `textTones.muted` (`:437`); module summary `:7-11`. All accurate
except the hero dark AA claim covered by F5. No method signatures changed in this fix.

## Tokens

- implementer B9 fix1: `input/output: not available` (harness exposes no token usage).
- reviewer round 2: `not available`. `REPORT.md` untouched per parallel-lane rule 2.

VERDICT: CHANGES REQUESTED
STATUS: DONE
