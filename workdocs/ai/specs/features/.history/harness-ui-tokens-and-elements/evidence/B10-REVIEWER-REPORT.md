# B10 reviewer report — genui-gantt, genui-map, genui-schedule, genui-social-post

Reviewer task: `working/harness-ui-b10-reviewer.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28c66-6dbf-7500-86fd-f76454200781`, `truncated: false`,
2,005 chars), read with `memory_read_page`; it substitutes B8 -> B10 in
`working/harness-ui-b8-reviewer.md` (`01a28c5b-86f7-7733-bf14-980a015a915d`,
`truncated: false`), which points at `working/harness-ui-b7-reviewer.md`
(`01a28c3c-b07a-73c1-b1fc-65cdc6d5a7ba`), `working/harness-ui-b6-reviewer.md`
(`01a28bf1-b2cb-78f0-bb40-03e475614cce`) and `working/harness-ui-b3-reviewer.md`
(`01a28bac-c566-77d0-b5f8-b6e0e89bc6ff`), plus
`working/harness-ui-parallel-rules.md` (`01a28c01-beab-7620-ac14-54e13bb337fb`). All
pages read untruncated.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head under review: `9cf2cf4` (`DECAF-895 refactor(ui-harness): batch B10 native elements and
  standards`) plus the four `genui-map` implementation files swept into `a3e58c5`
  (`genui-map.component.{html,scss,ts}`, `theme.ts`) — commit attribution is the known,
  accepted note and is not raised.
- Pre-batch reference: `63c742e` (last commit before B8).
- Scope diff `git show --name-status --format= 9cf2cf4`: 22 files, all B10 folders
  (gantt, map README/spec, schedule, social-post), `tests/unit/frontend/harness-ui/b10-standards.test.ts`
  and `evidence/B10-IMPLEMENTER-REPORT.md`. No other lane file, no `REPORT.md` edit.
- `git status --short --` on the four folders and the b10 test is empty; no B10 path changed after
  `9cf2cf4`. Reviewer doc-only commit: `4077fd7`.
- Cross-lane: the working tree holds other lanes' uncommitted `src/ui/agent/components/chat-*`
  files and untracked evidence; they were not touched, staged or reverted.

## Gates rerun at this head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | `Test Suites: 1 failed, 11 passed, 12 total`; `Tests: 2 failed, 119 passed, 121 total`; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b10-standards.test.ts` 11/11 passed |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 64 `ERROR` lines (same accepted environment drift as B8/B9 rounds); `grep -cE 'genui-(gantt\|map\|schedule\|social-post)'` on the log = **0** |
| Scoped eslint | `./node_modules/.bin/eslint` on all 12 changed/added B10 TS/spec/test files | `ESLINT_EXIT=0` |
| Whitespace | `git diff --check 9cf2cf4~1..9cf2cf4` | `CHECK=0` |
| Standards greps (§7) | BEM/state/prefix/inline-style/template/selector/hex greps over the four folders | zero hits (only pre-existing `const style = this.styleUrl()` identifier match; no `style=`, `[style.*]`, `styles:`, `template:`) |
| Native elements | `grep -rEn '<(button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend)\b'` on the four templates | no hits (exit 1); the only native `<button>` is the imperative MapLibre pin created in `renderMarkers` (documented exception) |
| `data-testid` counts | `b10-standards.test.ts` base `11ac144` vs head | never decreases; test passes |
| Removed hooks | `b10-standards.test.ts` stale-selector test + repo grep for `.genui-(gantt\|map\|schedule\|social)` outside B10 folders (excluding `tests/fixtures/**` library copies) | zero stale references in `src/`, `tests/`, `plugins/` |
| Palette mixin | `git diff --name-only 63c742e..HEAD -- src/ui/gen-ui/components/_genui-palette.scss` | empty; all four scss keep `@use` + `@include genui-palette.dark-palette` |
| Accessibility scanner | `a11y_scanner.py <folder> --format text` on each B10 folder | only the 3 fragment landmarks per folder (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`), same triage as B5/B6/B9 (reusable renderers inside the app shell); social `aria-live-missing` no longer reported |
| Contrast checker | `contrast_checker.py <fg> <bg> --json` on 40 resolved light/dark pairs (all slots below) | all text pairs >= 4.5:1, state/UI indicators >= 3:1; minimum light 4.63, minimum dark 5.29 |
| Visual | build emits no bundle; `evidence/screens/` absent | `not visually verified` |
| Angular specs | `*.spec.ts` beside `src/ui` not executable here (accepted environment) | reviewed statically; findings below are source/DOM-level proofs |

## Blocking findings

### F1 — gantt group toggle lost its full-width layout (host wrapper shrinks the control)

Pre-batch the toggle button filled the group heading (`inline-size: 100%`), which is what puts
the count badge at the right edge (`margin-inline-start: auto`) and gives the whole heading row
a click/hover target:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss | nl -ba | sed -n '340,345p'
   340  .genui-gantt__group-toggle {
   341    display: flex;
   342    align-items: center;
   343    gap: 6px;
   344    inline-size: 100%;
   345    min-block-size: 2rem;
```

At head the toggle is `<ngx-decaf-button [className]="theme.groupToggle">` inside
`theme.groupHeading` (`flex min-h-8 items-center bg-inherit`). `ngx-decaf-button` renders
`:host{display:inline-flex}` wrapping `<div><button [class]="elementClass">`, and `className`
(including `w-full`, `theme.ts:237`) is applied to the **inner** `<button>`, not the host:

```
$ nl -ba src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html | sed -n '81,86p'
    81  <div [class]="theme.groupHeading">
    82    <ngx-decaf-button
    ...
    85      [className]="theme.groupToggle"
$ grep -n "groupToggle:" -A1 src/ui/gen-ui/components/genui-gantt/theme.ts
   236  groupToggle:
   237    'flex min-h-8 w-full cursor-pointer ...'
$ grep -o ":host{display:inline-flex}" node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs
:host{display:inline-flex}
(fesm2022 bundle line 16052: template `<button [class]="elementClass">`; `elementClass` returns `className().trim()` when `unstyled`)
```

The host is a flex item with `width: auto` -> fit-content, so the inner `w-full` resolves
against the shrink-to-fit host: the toggle no longer spans the row, the count's `ms-auto` sits
right after the group name, and the hover/click area shrinks to the content width.

**Required output:** make the toggle host fill the heading (e.g. `class="w-full"` on the
`ngx-decaf-button`, keeping the inner `w-full`), and add a spec/static assertion that the
rendered toggle host carries the full-width hook (or the theme/template binding that guarantees
it) so the layout cannot silently regress.

### F2 — gantt bar/milestone focus-visible styling is unreachable or missing

The deleted stylesheet styled keyboard focus on the bar, its body and the milestone:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss | nl -ba | sed -n '771,794p'
   771  .genui-gantt__bar:hover .genui-gantt__bar-body,
   772  .genui-gantt__bar:focus-visible .genui-gantt__bar-body {
   773    filter: brightness(1.06);
   ...
   779  .genui-gantt__bar[data-partial-progress]:hover .genui-gantt__bar-body,
   780  .genui-gantt__bar[data-partial-progress]:focus-visible .genui-gantt__bar-body {
   781    filter: none;
   ...
   787  .genui-gantt__bar:focus-visible,
   788  .genui-gantt__milestone:focus-visible,
   789  .genui-gantt__jump-chip:focus-visible {
   790    outline: 2px solid
   791      var(--dcf-g-accent, ...);
   792    outline-offset: 2px;
   793    border-radius: var(--dcf-g-radius-sm, 0.4rem);
```

At head the body and diamond use `group-focus-visible:` against `class="group"` on the
`ngx-decaf-button` host (`genui-gantt.component.html:223,246`):

```
$ grep -n "group-focus-visible\|focus-visible\|class=\"group\"" \
    src/ui/gen-ui/components/genui-gantt/theme.ts \
    src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html
theme.ts:192: ... group-hover:brightness-110 group-focus-visible:brightness-110 ...
theme.ts:217: ... focus-visible:outline-2 ... (viewport only)
theme.ts:237: ... focus-visible:outline-2 ... (group toggle)
theme.ts:297: ... group-hover:scale-[1.15] group-focus-visible:scale-[1.15] ...
component.html:223: class="group"
component.html:246: class="group"
```

The focusable element is the inner `<button>` rendered by `ngx-decaf-button`; the host is not
focusable (`tabindex="0"` appears only on the viewport at line 31). `:focus-visible` does not
match ancestors, so `group-focus-visible:` never matches. `theme.bar` (line 269) and
`theme.milestone` (line 295) also carry no `focus-visible:outline-*` classes, so the old custom
2px accent outline on bar and milestone is gone, and the partial-bar focus/hover override
(`filter: none;` plus the 62%/18% ring/shadow) is dropped.

**Required output:** move the `group` hook onto the inner focusable button (e.g. include
`group` in `theme.bar` / `theme.milestone` class strings so `group-focus-visible:` matches the
focused inner button), restore the `focus-visible:outline-2 focus-visible:outline-offset-2`
accent ring (`outline-primary-500 dark:outline-primary-400`, matching the other B10 controls)
on bar and milestone, and restore the partial-bar hover/focus override (do not brighten partial
bars on hover/focus; keep the stronger ring). Add a spec assertion for the focus-visible slots
and the partial override.

### F3 — gantt model colours that are not hex lose the default bar ink

Pre-batch the bar supplied a default `--bar-ink` that applied to every safe model colour
(literal or token/function), and the inside label carried the white fallback:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss | nl -ba | sed -n '509,525p;806,816p'
   523    --bar-fill: var(--event-color, var(--tone-fill));
   524    --bar-ink: var(--decaf-on-accent-color, var(--dcf-color-contrast-white));
   ...
   815    color: var(--bar-ink, var(--dcf-color-contrast-white));
```

`readableOn()` only derives an ink for 3/6-digit hex; `safeScheduleColor` accepts
`rgb()/rgba()/hsl()/hsla()` and `var(--dcf-*)` too (`src/ui/gen-ui/schedule-data.ts:55-57`),
and the JSDoc explicitly says non-literal fills get no ink override and keep the stylesheet's
`--bar-ink` default. At head that default no longer exists:

```
$ nl -ba src/ui/gen-ui/components/genui-gantt/theme.ts | sed -n '286,288p'
   286  barBodyCustom:
   287    '[background:var(--event-color)] text-[color:var(--bar-ink)] group-data-[partial-progress]:...'
$ grep -n "Non-literal\|return undefined" src/ui/gen-ui/components/genui-gantt/genui-gantt.component.ts
   121: * threshold. Non-literal fills (tokens, functions) get no ink override and keep
   130:  if (match === null) return undefined;
```

For a valid model colour such as `rgb(0, 0, 0)` or `var(--dcf-color-secondary)`,
`taskStyle()` sets no `--bar-ink`; `text-[color:var(--bar-ink)]` is then invalid at
computed-value time and the label inherits the surrounding text colour (dark in light mode,
light in dark mode) instead of the contrasting white ink — dark-on-dark or light-on-light.

**Required output:** restore a default ink for custom bars, e.g.
`text-[color:var(--bar-ink,var(--dcf-color-contrast-white))]` (and/or set
`--bar-ink: var(--dcf-color-contrast-white)` when `eventColor` is set but `ink()` returns
undefined), and add a spec for a safe non-hex colour (`rgb(0, 0, 0)` or a `var(--dcf-*)`
token) asserting the bar body still resolves the fallback ink. Update `readableOn()`'s JSDoc
at the same time so it matches the restored default.

### F4 — social-post attachment images inherit the library `rounded-xl`

`ngx-decaf-image` prepends `imageBase` (`rounded-xl`) to `className`; B8 had to override it
for fixed thumbnails (`chat-tool-orders.component.html:24`). B10's four media images pass only
`theme.mediaImage` / `theme.mediaImageSingle`:

```
$ grep -n "imageBase" node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs | grep rounded-xl
44556:    imageBase: 'rounded-xl',
$ grep -n "ngx-decaf-image" -A5 src/ui/gen-ui/components/genui-social-post/genui-social-post.component.html
    62  <ngx-decaf-image class="block h-full w-full [&>div]:h-full" ... [className]="(images.length === 1 ? theme.mediaImageSingle : theme.mediaImage) + ' ' + theme.mediaPlaceholder" />
   194  <ngx-decaf-image class="block h-full w-full [&>div]:h-full" ... (same) />
$ nl -ba src/ui/gen-ui/components/genui-social-post/theme.ts | sed -n '176,180p'
   178  mediaImage: 'block h-full w-full min-h-0 object-cover',
   179  mediaImageSingle: 'block h-auto w-full max-h-[510px] min-h-0 object-cover',
```

Pre-batch the attachment `<img>` had no border radius at all; only the X frame was rounded and
clipped by `overflow: hidden`, while the LinkedIn frame had no radius:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss | nl -ba | sed -n '81,94p;193,196p;373,377p'
    87  .genui-social__media img { display:block; width:100%; height:100%; min-height:0; object-fit:cover; ... }  (no radius)
   193  .genui-social__x-media { margin-top:12px; border-radius:16px; }
   373  .genui-social__li-media { margin-top:8px; border-left:0; border-right:0; }
```

So every grid tile now gets its own 12px rounded corners (2/3/4 grids) and every LinkedIn
image is rounded instead of square, a visible regression from the pre-batch renderer.

**Required output:** clear the library radius on the four media-image instances, e.g.
`[theme]="{ imageBase: '' }"` as in `chat-tool-orders` (or add `rounded-none!` to
`mediaImage`/`mediaImageSingle`); keep the avatars' `rounded-full!` override; add a spec
assertion that a rendered media `<img>` does not carry `rounded-xl` / carries the square slot.

### F5 — schedule time-only events are now hidden at <=35px block height

Pre-batch the `max-height: 35px` container rule hid only the labelled time line; the
time-only line (standalone events without a label) stayed visible and was hidden only by the
`max-width: 6rem` rule:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss | nl -ba | sed -n '320,333p'
   320  @container genui-schedule-event (max-height: 35px) {
   321    .genui-schedule__event-time { display: none; }
   322  }
   326  @container genui-schedule-event (max-width: 6rem) {
   327    .genui-schedule__event-hint,
   328    .genui-schedule__event-time,
   329    .genui-schedule__event-time-only { display: none; }
```

At head `eventTimeOnly` reuses the same `dcf-genui-schedule-time` hook as `eventTime`
(`theme.ts:198-201`), and the 35px rule targets that hook:

```
$ nl -ba src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss | sed -n '37,49p'
    37  @container genui-schedule-event (max-height: 35px) {
    38    .dcf-genui-schedule-time { display: none; }
    39  }
    44  @container genui-schedule-event (max-width: 6rem) {
    45    .dcf-genui-schedule-hint,
    46    .dcf-genui-schedule-time { display: none; }
```

Thus a short standalone event (no label, <=35px tall) now renders a blank tonal block instead
of its time line.

**Required output:** keep the two rules distinct — e.g. give `eventTimeOnly` an extra
`dcf-genui-schedule-time-only` hook and scope the 35px rule to
`.dcf-genui-schedule-time:not(.dcf-genui-schedule-time-only)` while the 6rem rule keeps hiding
both — and update the schedule spec/b10-standards regex accordingly.

### F6 — new map spec helper reads a path that no longer exists

B10 added `themeText()` to the map spec using the old removed `src/gen-ui` tree (the pre-batch
`stylesheetText()` had the same stale path, and the updated test now calls both):

```
$ ls -d src/gen-ui
/usr/bin/ls: cannot access 'src/gen-ui': No such file or directory
$ grep -n "src/gen-ui" src/ui/gen-ui/components/genui-map/genui-map.component.spec.ts
145:    join(process.cwd(), 'src/gen-ui/components/genui-map/genui-map.component.scss'),
152:    join(process.cwd(), 'src/gen-ui/components/genui-map/theme.ts'),
$ node -e "const fs=require('fs'); try{fs.readFileSync('src/gen-ui/components/genui-map/theme.ts','utf8')}catch(e){console.log('READ_ERR', e.code)}"
READ_ERR ENOENT
$ ls src/ui/gen-ui/components/genui-map/theme.ts
src/ui/gen-ui/components/genui-map/theme.ts
```

The new helper therefore throws `ENOENT` whenever the Angular spec runs; the test
`keeps the stylesheet palette-only and compiles the visuals from the theme map` cannot execute.

**Required output:** point both helpers at
`src/ui/gen-ui/components/genui-map/genui-map.component.scss` and
`src/ui/gen-ui/components/genui-map/theme.ts`, and prove the path resolves
(`test -f` / Node read) at the fix head.

## Documentation-only findings fixed by the reviewer

- `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.ts:622-633` — `taskStyle()`
  JSDoc still said the custom-property map was bound through `[style]` (twice) after the
  batch moved every binding to `[ngStyle]`. Fixed to `[ngStyle]` in commit `4077fd7`
  (`DECAF-895 docs(ui-harness): batch B10 review doc fixes`, 1 file, 2 insertions / 2
  deletions, exact pathspec, `git show --stat HEAD` verified). No behaviour or markup change.
- `GenuiGanttComponent`'s `taskStyle()` documented symbols check: the rest of its JSDoc and the
  `boardStyle`, `dayColumnStyle`, `tickStyle`, `nowStyle`, `eventColorStyle`, `summaryStyle`
  docs match the current map-based signatures and returns.

## Selector mapping verification

All four deleted stylesheets (gantt 1,133 lines, map 187, schedule 461, social 445) were
enumerated selector by selector against `63c742e` and compared with the theme slots, template
and the remaining host/container scss. The implementer's mapping tables are accurate except
for the items raised above; everything else maps to a complete replacement slot or is a
justified drop:

- **gantt:** root vars (font-dependent clamp terms resolve to the fixed fallbacks); header,
  title, summary, summary-now/dot, empty, shell, viewport, board, axis/group/task grids,
  sticky cells + scrolled shadow (`group-data-[scrolled]` on the shell `group`), ruler/tick
  (`after:` mark), day labels + weekend, day-today, now dot/line, group rows/track/toggle/
  chevron/name/count, summary bracket (+ `before:`/`after:` caps), task rows/cells/swatches/
  meta/labels/hint/track, weekend/guide bars, all tone fills/inks, bar body/progress/inside/
  outside labels, milestone/diamond/label, tooltip pieces, all six `@container` rules (in scss
  under `dcf-genui-gantt-*` hooks) and the `gantt-cell` time rule are present. Accepted drops:
  `.genui-gantt__jump-chip` (dead; no template/spec renders it) and `__guide--edge`
  (byte-identical modifier). Minor non-blocking differences: partial-bar hover/focus override
  (covered in F2); diamond lost the outer 3px tone ring (only the 2px surface ring remains);
  group row lost the 1.8% surface tint; axis heading / group toggle horizontal padding is now
  6px (`px-1.5`) instead of 9.6px (`--dcf-g-gap-md`); bar body hover brightness is 1.10 vs
  1.06.
- **schedule:** root vars, title/empty, shell/viewport, board columns (template inline
  `grid-template-columns`; the timeline `minmax(24rem,1fr)` override duplicates `columns()` and
  was dropped), week/timeline axis, heading, ruler/track, edge-pinned ticks, guides, rows +
  timeline divider, event geometry/tones/custom colour, event content/label/time/hint and
  tooltip slots are present; the five `@container` rules are in scss. Non-blocking
  differences: tick `leading-5` (1.25rem) vs old unitless `line-height: 1.25`; event tint
  steps 10/15% vs 8/14%; `summary` bottom padding 8px vs 12px.
- **map:** all 187 lines' selectors are mapped (`root`, `title`, `empty`, `canvas`, `surface`,
  `route`, `marker`/`markerSelected`, `map`, imperative `pin`/`pinSelected`, `list`,
  `item`/`itemSelected`, `itemDesc`, `note`); `::ng-deep` removed by applying theme classes
  directly to the created pin element; selected circle radius via `[attr.r]`. No layout rule
  lost.
- **social-post:** root/variant slots, X cards/gutter/avatar/thread line/body/header/
  verified/meta/text/media/quote/footer/counter states, LinkedIn wrap/header/author/name/
  headline/meta/globe/text/inline/see-more/actions, media grid counts 1–4 (first image
  `row-span-2` at count 3), fold bar/note/device switch/options and entity slots are mapped;
  image base rounding issue is F4. Non-blocking differences: root uses `font-sans` instead of
  the old explicit system font stack; `summary` bottom padding 8px vs 12px; link ink moved
  from the info token to `secondary-light-700 dark:secondary-light-400` (flagged decision,
  contrast verified 11.41 light / 5.68 dark).

## Contrast rerun (light and dark, resolved palette)

`contrast_checker.py` (AA Normal Text 4.5 required; UI indicators >= 3:1) on the resolved
pairs used by the batch — all PASS:

- Gantt fills/inks: light `#ffffff` on `#2563eb` 5.17, `#075925` 8.52, `#6b2014` 11.40,
  `#9d0006` 8.62, `#4a5565` 7.56; dark `#030712` on `#6696f5` 6.95, `#4ade80` 11.55,
  `#f06445` 6.34, `#fb4934` 5.85, `#99a1af` 7.74; partial light `#101828` on `#d9e4fd` 13.92;
  partial dark `#ffffff` on `#2a364f` 12.08.
- Gantt muted/head surfaces: light `#4a5565` on `#ffffff` 7.56 / `#f9fafb` 7.23 / `#f3f4f6`
  6.87; `#6a7282` on `#f9fafb` 4.63 / `#fafafa` 4.63 / `#ffffff` 4.84; dark `#99a1af` on
  `#1f1f20` 6.33 / `#181819` 6.82 / `#1e2939` 5.64 / `#2d2d2e` 5.29; `#d1d5dc` on `#1f1f20`
  11.19 / `#262627` 10.27 / `#1e2939` 9.96 / `#343e4c` 7.35.
- Gantt summary-now: light `#103483` on `#d9e4fd` 8.94; dark `#91b5fa` on `#2a364f` 5.86.
- Gantt/other links & states: light `#103483` on `#ffffff` 11.41; `#6b2014` on `#ffffff`
  11.40; `#560002` on `#ffffff` 15.04 / `#fafafa` 14.41; dark `#6696f5` on `#1f1f20` 5.68 /
  `#181819` 6.12; `#fa967f` on `#1f1f20` 7.63; `#ff8975` on `#1f1f20` 7.13 / `#181819` 7.68;
  dark tooltip `#ffffff` on `#1e2939` 14.67; dark active chip `#030712` on `#6696f5` 6.95.
- Same-pair grep over the four folders: `text-gray-500 dark:text-gray-400` only on neutral
  surfaces (page/card/axis/group row/task row/tooltip/time-only); `text-gray-600
  dark:text-gray-300` on tinted event blocks/tooltip/link rows; `text-gray-600
  dark:text-gray-400` on head/hoverable surfaces; `text-gray-900 dark:text-white` on
  headings/labels; no `opacity-*` on text. No failing pair found.

## ARIA / data hooks check

- ARIA names and states are on the inner native button through `ngx-decaf-button` inputs:
  gantt bar/milestone (`[ariaLabel]`, `[ariaExpanded]`), group toggle (`[ariaExpanded]`,
  `[ariaLabel]`), schedule event (`[ariaLabel]`, `[ariaExpanded]`), map list option
  (`[ariaPressed]`), social see-more (`[ariaExpanded]`), device option (`[ariaPressed]`);
  specs query `button` inside the host for these (no ARIA on the host).
- `data-genui-*` selector hooks remain on the `<ngx-decaf-button>` host (documented in the
  READMEs; host clicks are delegated by the library and the repo's specs/e2e read ARIA on the
  inner button). No `tests/e2e/**` or other component depends on the removed classes.
- No hard-coded ids; no duplicate `aria-live`/`role` (social counter keeps one explicit
  `aria-live="polite"` with `role="status"`, scanner clean); map pins keep `title`,
  `aria-label`, `aria-pressed`; focusable controls have visible focus classes except F2;
  decorative icons/swatches are `aria-hidden`.

## Accessibility skill rerun summary

- `accessibility-audit` scanner: 3 landmark findings per folder (fragment/page probes on
  reusable renderers inside the app shell; triaged as in B5/B6/B9). No real Critical/Serious
  issue in the changed templates.
- `contrast_checker.py`: all checked pairs pass (matrix above); the social near/error and gantt
  summary-now flagged fixes were checked against the resolved palette.
- `fixing-accessibility` review: accessible names/labels present; keyboard/focus review found
  F2 (gantt bar/milestone focus-visible lost); dialogs/forms not present; target sizes are
  unchanged from pre-batch (bar 24px tall, map pin 18px, gantt milestone 22px — pre-existing).
- `baseline-ui` review: no motion added beyond existing transitions (compositor filter/
  transform); reduced-motion untouched (no new animation); no gradients/glow added; no
  `h-screen` change.

## Notes (non-blocking)

- **Pre-existing broken asset paths in the social-post spec:** `STYLESHEET_PATH`
  (`src/gen-ui/components/genui-social-post/...`) and `PALETTE_PATH`
  (`src/assets/theme/variables.scss`) already pointed at removed paths at `63c742e`; B10
  rewrote the spec's selectors but kept these helpers. Same class as F6, but pre-existing in
  base; the Angular spec environment cannot execute here, so it is recorded as follow-up
  rather than B10-introduced. The map `stylesheetText()` path is pre-existing too; F6 covers
  the newly added `themeText()` and updated test.
- `reports`/build drift: `ng build` emits 64 environment errors (for-angular dist contract/theme
  drift) with zero B10 file names; `tsc -p tsconfig.json --noEmit` is 0. Symlink untouched, no
  install. `not visually verified`; owner must verify the gantt toggle width, focus rings,
  custom-colour ink and social media tiles visually after the fixes.
- Gantt map class hook `dcf-genui-gantt` / `dcf-genui-map` / `dcf-genui-schedule` /
  `dcf-genui-social` are the only retained non-BEM hooks (allowed by the standards); the scss
  files contain only `:host` geometry plus documented container-query rules and the palette
  mixin.
- The `readableOn()` JSDoc (`genui-gantt.component.ts:121`) still references a stylesheet
  `--bar-ink` default; it is tied to F3's fix and must be updated with that fix (not edited
  separately here because the required behaviour restores that default).
- The map/schedule/social `theme.ts` module summaries state the muted/AA pairs correctly for
  the current slots; no stale README contract claims after the batch updates.

## Documented symbols check

Changed/added public signatures reviewed against their JSDoc/TSDoc (parameters, returns,
current behaviour): `GenuiGanttComponent` class JSDoc, public `theme`, `dayColumnStyle`,
`tickStyle`, `nowStyle`, `boardStyle`, `eventColorStyle`, `toneOf`, `fillClass`,
`partialProgress`, `longTag`, `barClass`, `barBodyClass`, `groupClass`, `taskStyle`,
`summaryStyle`; `GenuiMapComponent` class JSDoc, public `theme`; `GenuiScheduleComponent`
class JSDoc, public `theme`, `toneOf`, `eventClass`, `eventStyle`, `tickClass`;
`GenuiSocialPostComponent` class JSDoc, public `theme`, `counterClass`, `counterFillClass`;
`IGenuiGanttTheme`/`genuiGanttTheme`, `IGenuiMapTheme`/`genuiMapTheme`,
`IGenuiScheduleTheme`/`genuiScheduleTheme`, `IGenuiSocialPostTheme`/`genuiSocialPostTheme`
and their keyed type aliases. One stale JSDoc (`taskStyle` `[style]`) fixed by the reviewer in
`4077fd7`; `readableOn()` documentation is tied to F3. READMEs updated and accurate.

## Tokens

- implementer B10 report has `### Tokens`: `input: not available, output: not available`
  (harness exposes no token usage). Reviewer: `not available` (harness exposes no token usage).
  `REPORT.md` untouched per parallel-lane rule 2.

VERDICT: CHANGES REQUESTED
STATUS: DONE
