# B10 reviewer report — round 2 (incremental)

Reviewer task: `working/harness-ui-b10-reviewer-round2.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28c73-e674-7860-b047-8b8b1301c6dc`, `truncated: false`,
1,521 chars), read with `memory_read_page`; it points at
`working/harness-ui-b8-reviewer-round2.md` (`01a28c65-a895-72e3-99c8-b5fdeab92374`,
`truncated: false`, 1,292 chars), which points at
`working/harness-ui-b9-reviewer-round2.md` (`01a28c53-4b99-75d2-bc95-c3b5b67d9eaf`,
`truncated: false`, 1,220 chars), which points at
`working/harness-ui-b6-reviewer-round2.md` (`01a28c01-ecb5-70f3-b8aa-6ab3f566272d`,
`truncated: false`, 941 chars), which points at
`working/harness-ui-b3-reviewer-round2.md` (`01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`,
`truncated: false`, 1,577 chars), plus `working/harness-ui-parallel-rules.md`
(`01a28c01-beab-7620-ac14-54e13bb337fb`, `truncated: false`, 3,813 chars). All pages read
untruncated.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head at review: `52607e5` (`DECAF-895 docs(ui-harness): batch B15 review doc fixes`,
  outside B10). `git diff --name-only cc4bf10..HEAD --` on the four B10 folders and
  `tests/unit/frontend/harness-ui/b10-standards.test.ts` is empty; `git status --short --`
  on the same paths is empty before and after the review. Other lanes' uncommitted
  `src/ui/agent/components/chat-*` files were not touched.
- Judged commit: `cc4bf10beb34f607d4ef2fdda7bec8e8d9470d20`
  (`DECAF-895 fix(ui-harness): batch B10 review round 1`), incremental diff over `4077fd7`.
- Pre-batch reference: `63c742e`.
- Round-1 report: `evidence/B10-REVIEWER-REPORT.md` (F1–F6, CHANGES REQUESTED); fix
  report: `evidence/B10-FIX1-IMPLEMENTER-REPORT.md`.
- Scope diff `git show --name-status --format= cc4bf10`: 15 files, all B10 folders (gantt,
  map spec, schedule, social-post), `tests/unit/frontend/harness-ui/b10-standards.test.ts`
  and `evidence/B10-FIX1-IMPLEMENTER-REPORT.md` (430 insertions, 22 deletions). No palette
  mixin, no `REPORT.md`, no cross-lane file.
- The accepted `genui-map` commit-attribution note (B10 implementation files swept into
  `a3e58c5`) is not re-raised; the fix touched only `genui-map.component.spec.ts` for F6.

## Gates re-run at this head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B10 standards suite | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b10-standards.test.ts" --runInBand --verbose` | `Test Suites: 1 passed, 1 total; Tests: 13 passed, 13 total` (all 4 new/updated F1–F6 assertions included) |
| All harness-ui suites | `... jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 13 passed, 14 total; Tests: 2 failed, 135 passed, 137 total` — only accepted `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`) |
| Scoped eslint | `./node_modules/.bin/eslint` on the 7 changed TS/spec/test files | `ESLINT_EXIT=0` |
| Whitespace | `git diff --check cc4bf10^..cc4bf10` | `CHECK=0` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 50 `[ERROR]` blocks (accepted for-angular/environment drift: `IDecafComponent.theme`, `Model<false>`, etc.); `grep -cE 'genui-(gantt|map|schedule|social-post)'` on the log = **0** (no `genui-` line at all) |
| Visual | build emits no bundle; dev server 4210 untouched | `not visually verified` |
| Angular specs beside `src/ui` | not executable through the repo's jest config (accepted environment) | reviewed statically; assertions and helper/fixture signatures checked |

## Round-1 findings re-checked at `cc4bf10` — all FIXED

### F1 — gantt group toggle full-width layout: FIXED

Round-1 proof re-run (pre-batch rule and head):

```
$ git show 63c742e:src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss | nl -ba | sed -n '340,345p'
   340  .genui-gantt__group-toggle {
   341    display: flex;
   342    align-items: center;
   343    gap: 6px;
   344    inline-size: 100%;
   345    min-block-size: 2rem;
$ nl -ba src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html | sed -n '81,88p'
    81                    <div [class]="theme.groupHeading">
    82                      <ngx-decaf-button
    83                        type="button"
    84                        class="flex w-full [&>div]:w-full"
    85                        [unstyled]="true"
    86                        [className]="theme.groupToggle"
    87                        data-genui-gantt-group-toggle
    88                        [ariaExpanded]="!row.group.collapsed"
$ grep -n "groupToggle:" -A1 src/ui/gen-ui/components/genui-gantt/theme.ts
241:  groupToggle:
242:    'flex min-h-8 w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent px-1.5 py-1 text-start [font:inherit] text-[0.78rem] font-semibold text-gray-900 hover:bg-gray-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500 dark:text-white dark:hover:bg-white/10 dark:focus-visible:outline-primary-400',
$ grep -o ":host{display:inline-flex}" node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs | head -1
:host{display:inline-flex}
```

The host is now a full-width flex item (`w-full`), its direct wrapper `<div>` gets
`[&>div]:w-full`, and the inner `<button>` keeps `theme.groupToggle`'s `w-full`; the
count badge (`ms-auto` inside the projected content) returns to the right edge and the
whole heading row is the click/hover target, matching pre-batch `inline-size: 100%`.
Library `:host{display:inline-flex}` still lets `width:100%` apply, and the host is a
flex item of the `flex` heading (`groupHeading: STICKY_CELL flex min-h-8 items-center
bg-inherit`). Spec guards: `b10-standards.test.ts` new test "keeps the gantt group toggle
full-width and the bar/milestone focus-visible styling reachable" (host `class` has
`w-full` + `[&>div]:w-full`, `[className]="theme.groupToggle"`, theme slot `w-full`) and
`genui-gantt.component.spec.ts` ("keeps the group toggle host full-width...": host and
inner button carry `w-full`).

### F2 — gantt bar/milestone focus-visible styling: FIXED

Round-1 proof re-run:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss | nl -ba | sed -n '771,794p'
   771  .genui-gantt__bar:hover .genui-gantt__bar-body,
   772  .genui-gantt__bar:focus-visible .genui-gantt__bar-body {
   773    filter: brightness(1.06);
   ...
   779  .genui-gantt__bar[data-partial-progress]:hover .genui-gantt__bar-body,
   780  .genui-gantt__bar[data-partial-progress]:focus-visible .genui-gantt__bar-body {
   781    filter: none;
   782    box-shadow:
   783      inset 0 0 0 1px color-mix(in srgb, var(--bar-fill) 62%, transparent),
   784      0 2px 8px color-mix(in srgb, var(--bar-fill) 18%, transparent);
   785  }
   786
   787  .genui-gantt__bar:focus-visible,
   788  .genui-gantt__milestone:focus-visible,
   789  .genui-gantt__jump-chip:focus-visible {
   790    outline: 2px solid
   791      var(--dcf-g-accent, var(--decaf-accent-color, var(--dcf-color-secondary)));
   792    outline-offset: 2px;
   793    border-radius: var(--dcf-g-radius-sm, 0.4rem);
   794  }
$ grep -n "group-focus-visible\|focus-visible\|class=\"group\"" src/ui/gen-ui/components/genui-gantt/theme.ts src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html
theme.ts:197:  'relative box-border flex h-full w-full items-center overflow-hidden rounded-[0.4rem] px-2 shadow-[...] transition-[filter,box-shadow] duration-[120ms] ease-out group-hover:brightness-110 group-focus-visible:brightness-110 group-data-[partial-progress]:ring-1 group-data-[partial-progress]:ring-inset';
theme.ts:274:  bar: 'dcf-genui-gantt-bar group absolute ... p-0 focus-visible:rounded-[0.4rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
theme.ts:279:  barBodyPartial: 'group-hover:brightness-100! group-focus-visible:brightness-100!',
theme.ts:301:    'group absolute ... p-0 focus-visible:rounded-[0.4rem] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
theme.ts:303:    'inline-block h-[11px] w-[11px] rotate-45 rounded-[2px] shadow-[0_0_0_2px_var(--dcf-color-contrast-white)] transition-transform duration-[120ms] ease-out group-hover:scale-[1.15] group-focus-visible:scale-[1.15] dark:shadow-[0_0_0_2px_var(--dcf-color-contrast-black)]',
component.html:224:              class="group"
component.html:247:              class="group"
$ grep -n "barBodyPartial\|partialProgress(event) ?" src/ui/gen-ui/components/genui-gantt/theme.ts src/ui/gen-ui/components/genui-gantt/genui-gantt.component.ts
theme.ts:279:  barBodyPartial: 'group-hover:brightness-100! group-focus-visible:brightness-100!',
genui-gantt.component.ts:608:    const partial = this.partialProgress(event) ? ` ${this.theme.barBodyPartial}` : '';
```

The `group` hook now rides on the focusable inner `<button>` via `theme.bar` /
`theme.milestone` (`[unstyled]="true"` puts `className` on the inner button), so
`group-focus-visible:brightness-110` on the bar body and `group-focus-visible:scale-[1.15]`
on the diamond match the keyboard-focused control; the hosts keep `class="group"` so
`group-data-[partial-progress]:` still resolves to the host carrying
`data-partial-progress`. Both controls restore the 2px accent outline, 2px offset and
0.4rem radius using the B10 standard `outline-primary-500 dark:outline-primary-400`.
Partial bars append `barBodyPartial` (`brightness-100!` on hover/focus, Tailwind v4
important suffix already used elsewhere in the repo) so they do not brighten while
retaining the partial ring (`group-data-[partial-progress]:ring-1 ring-inset` with the
tone ring colour). Spec guards: `b10-standards.test.ts` F2 assertions (bar/milestone
`group` + outline light/dark/offset, `group-focus-visible` brightness/scale,
`barBodyPartial`, `partialProgress(event) ?` binding) and `genui-gantt.component.spec.ts`
(inner bar/milestone buttons carry `group` and `focus-visible:outline-2`; partial body
carries `barBodyPartial`, complete body does not). Non-blocking approximation: the old
62%/18% hover ring/shadow on partial bars is represented by the constant 40% inset ring
plus the no-brighten override; the ring is never dropped on hover/focus.

### F3 — gantt non-hex model colours keep default bar ink: FIXED

Round-1 proof re-run:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss | nl -ba | sed -n '523,524p;815p'
   523    --bar-fill: var(--event-color, var(--tone-fill));
   524    --bar-ink: var(--decaf-on-accent-color, var(--dcf-color-contrast-white));
   815    color: var(--bar-ink, var(--dcf-color-contrast-white));
$ grep -n "barBodyCustom:" -A1 src/ui/gen-ui/components/genui-gantt/theme.ts
292:  barBodyCustom:
293:    '[background:var(--event-color)] text-[color:var(--bar-ink,var(--dcf-color-contrast-white))] group-data-[partial-progress]:[background:color-mix(in_srgb,var(--event-color)_20%,transparent)] group-data-[partial-progress]:text-gray-900 group-data-[partial-progress]:shadow-[inset_0_0_0_1px_var(--event-color)] dark:group-data-[partial-progress]:text-white',
$ grep -n "Non-literal\|return undefined" src/ui/gen-ui/components/genui-gantt/genui-gantt.component.ts
98:  if (now === undefined) return undefined;
100:  if (scale !== axis.scale) return undefined;
103:  if (value < axis.start || value > endBound) return undefined;
121: * threshold. Non-literal fills (tokens, functions) get no `--bar-ink` override and
130:  if (match === null) return undefined;
```

`barBodyCustom` restores the white ink fallback when `readableOn()` returns `undefined`
for a safe non-hex colour (`rgb()`/`hsl()`/`var(--dcf-*)`), equal to pre-batch's default
`--bar-ink` white. `readableOn()` JSDoc, the `barBodyCustom` interface JSDoc, the module
summary and the README now describe that fallback (stale `--bar-ink` stylesheet wording
gone). Spec guards: `b10-standards.test.ts` tone-ink test asserts
`text-[color:var(--bar-ink,var(--dcf-color-contrast-white))]`; `genui-gantt.component.spec.ts`
new test "keeps the default white ink fallback for safe non-hex model colours" mounts
`rgb(0, 0, 0)` and `var(--dcf-color-secondary)`, asserts `--event-color` set, `--bar-ink`
empty, body uses `barBodyCustom` with the fallback token (raw mount bypasses
`repairSchedule`, `safeScheduleColor` accepts both forms).

### F4 — social-post attachment images square: FIXED

Round-1 proof re-run:

```
$ grep -n "imageBase" node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs | grep rounded-xl
44556:    imageBase: 'rounded-xl',
$ grep -n "ngx-decaf-image" -A7 src/ui/gen-ui/components/genui-social-post/genui-social-post.component.html
62:                    <ngx-decaf-image
63:                      class="block h-full w-full [&>div]:h-full"
64:                      [class.row-span-2]="$first && images.length === 3"
65:                      [theme]="{ imageBase: '' }"
66:                      [src]="src"
67:                      alt=""
68:                      [className]="(images.length === 1 ? theme.mediaImageSingle : theme.mediaImage) + ' ' + theme.mediaPlaceholder"
195:                <ngx-decaf-image
196:                  class="block h-full w-full [&>div]:h-full"
197:                  [class.row-span-2]="$first && images.length === 3"
198:                  [theme]="{ imageBase: '' }"
199:                  [src]="src"
200:                  alt=""
201:                  [className]="(images.length === 1 ? theme.mediaImageSingle : theme.mediaImage) + ' ' + theme.mediaPlaceholder"
$ grep -n "mediaImage" src/ui/gen-ui/components/genui-social-post/theme.ts
178:  mediaImage: 'block h-full w-full min-h-0 object-cover',
179:  mediaImageSingle: 'block h-auto w-full max-h-[510px] min-h-0 object-cover',
$ git show 63c742e:src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss | nl -ba | sed -n '87,94p;193,196p;373,377p'
    87  .genui-social__media img {
    88    display: block;
    ... (no border radius)
   193  .genui-social__x-media { margin-top: 12px; border-radius: 16px; }
   373  .genui-social__li-media { margin-top: 8px; border-left: 0; border-right: 0; }
```

Both attachment `ngx-decaf-image` tags (X and LinkedIn; per-image loop covers single and
grid variants) pass `[theme]="{ imageBase: '' }"`. Verified against the installed
for-angular build: `DcfImageComponent.resolvedTheme = mergeTheme(imageTheme, this.theme())`
and `mergeTheme` keeps an empty string override (`value === undefined` skipped), so the
rendered `<img>` receives `(!width ? imageFluid : '') + ' ' + '' + ' ' + className` — no
`rounded-xl`; the X frame keeps its rounded clipping container, LinkedIn media stays
square as pre-batch. Avatar images (width 40/48) keep `theme.avatar`'s `rounded-full!`.
Spec guards: `b10-standards.test.ts` finds both `theme.mediaImage` tags and requires
`[theme]="{ imageBase: '' }"` with no `rounded-full!`; `genui-social-post.component.spec.ts`
new "media rounding" test asserts X and LinkedIn media `<img>` lack `rounded-xl` and the
X avatar `<img>` keeps `rounded-full!` (both fixtures carry images).

### F5 — schedule time-only events visible at <=35px: FIXED

Round-1 proof re-run:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss | nl -ba | sed -n '320,333p'
   320  @container genui-schedule-event (max-height: 35px) {
   321    .genui-schedule__event-time {
   322      display: none;
   323    }
   324  }
   326  @container genui-schedule-event (max-width: 6rem) {
   327    .genui-schedule__event-hint,
   328    .genui-schedule__event-time,
   329    .genui-schedule__event-time-only {
   330      display: none;
   331    }
   332  }
$ nl -ba src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss | sed -n '37,49p'
    37  @container genui-schedule-event (max-height: 35px) {
    38    .dcf-genui-schedule-time:not(.dcf-genui-schedule-time-only) {
    39      display: none;
    40    }
    41  }
    44  @container genui-schedule-event (max-width: 6rem) {
    45    .dcf-genui-schedule-hint,
    46    .dcf-genui-schedule-time {
    47      display: none;
    48    }
    49  }
$ grep -n "eventTimeOnly:" -A2 src/ui/gen-ui/components/genui-schedule/theme.ts
201:  eventTimeOnly:
202:    'dcf-genui-schedule-time dcf-genui-schedule-time-only truncate text-xs tabular-nums text-gray-600 dark:text-gray-300',
```

Behaviour matches pre-batch: the 35px rule hides only the labelled `eventTime` because
`:not(.dcf-genui-schedule-time-only)` excludes the standalone line; `eventTimeOnly`
carries both hooks so the 6rem rule still hides it in narrow blocks. Template binds
`theme.eventTime` inside `@if (showLabel(row))` and `theme.eventTimeOnly` in the `@else`.
Spec guards: `b10-standards.test.ts` asserts the `eventTimeOnly` slot string and both
container-rule bodies; `genui-schedule.component.spec.ts` asserts the standalone event
carries `.dcf-genui-schedule-time-only` while the labelled event carries
`.dcf-genui-schedule-time` and no time-only hook.

### F6 — map spec helpers read existing paths: FIXED

Round-1 proof re-run:

```
$ ls -d src/gen-ui
/usr/bin/ls: cannot access 'src/gen-ui': No such file or directory
$ grep -n "src/gen-ui\|src/ui/gen-ui" src/ui/gen-ui/components/genui-map/genui-map.component.spec.ts
145:    join(process.cwd(), 'src/ui/gen-ui/components/genui-map/genui-map.component.scss'),
152:    join(process.cwd(), 'src/ui/gen-ui/components/genui-map/theme.ts'),
$ node -e "const fs=require('fs'); for (const p of ['src/ui/gen-ui/components/genui-map/genui-map.component.scss','src/ui/gen-ui/components/genui-map/theme.ts']) console.log('READ_OK', p, fs.readFileSync(p,'utf8').length)"
READ_OK src/ui/gen-ui/components/genui-map/genui-map.component.scss 337
READ_OK src/ui/gen-ui/components/genui-map/theme.ts 5795
$ test -f src/ui/gen-ui/components/genui-map/genui-map.component.scss && echo SCSS_OK; test -f src/ui/gen-ui/components/genui-map/theme.ts && echo THEME_OK
SCSS_OK
THEME_OK
```

Both helpers now point at the existing `src/ui/gen-ui/components/genui-map` files; the
palette-only test's assertions match their contents (map scss has only `@use`,
`dark-palette` include and `:host`). `b10-standards.test.ts` new test "points the map
stylesheet helpers at the existing src/ui tree" requires both `src/ui` paths, rejects
`src/gen-ui/`, and asserts both files exist.

## Spec-fails-without-fix proof

The reviewer temporarily restored the seven fixed non-test files to `cc4bf10^`
(keeping the new `b10-standards.test.ts` assertions), ran the suite, and restored the
working tree from `HEAD` afterwards (`git diff --quiet HEAD -- <B10 paths>` = 0;
`git status --short --` on the B10 paths empty; suite passes 13/13 again):

```
$ NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b10-standards.test.ts" --runInBand --verbose
    ✕ keeps the gantt grid rows, bar body layout and container hooks bound
    ✕ keeps the gantt group toggle full-width and the bar/milestone focus-visible styling reachable
    ✕ keeps the gantt tone inks AA-safe and the model colour scoped to --event-color
    ✕ keeps the schedule view slots, event content layout and container hooks bound
    ✕ keeps the map list option slots and the social state ink pairs AA-safe
    ✕ points the map stylesheet helpers at the existing src/ui tree
Tests:       6 failed, 7 passed, 13 total
NOFIX_JEST_EXIT=1
```

Mapping: F1 — group-toggle test + bar regex in gantt-grid test; F2 — same group-toggle
test (inner button `group`/outline, `barBodyPartial`); F3 — tone-inks test; F4 — social
state test (image overrides); F5 — schedule test (hook + container rules); F6 — map path
test. Angular component spec additions reviewed statically (not executable here):
helpers `mountRaw`, `hasSlot`, `barHost`, `toggleHost`, `cssVar` exist with matching
signatures; `DATE_SPEC` has the group, full bar (`API freeze`, progress 100), partial bar
(`QA pass`, progress 55) and milestone; `LINKEDIN` fixture carries one image; `avatar`
slot has `rounded-full!`.

## Known defect classes — no new defect introduced by `cc4bf10`

- **AA contrast:** the commit adds no text colour pair; the only new colour utilities are
  the focus outline `focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400`
  (same pattern as the other B10 controls). `contrast_checker.py`: light primary-500
  `#1f1f1f` on `#ffffff` **16.48**, on `#fafafa` **15.79**; dark primary-400 `#e7e8e9` on
  `#181819` **14.46**, on `#1f1f20` **13.42** — all far above the 3:1 UI-component
  requirement. The restored `barBodyCustom` white ink fallback equals the pre-batch
  fallback (round-1 contrast matrix still applies to tone bars).
- **ARIA on the host:** `git show cc4bf10` adds zero `aria-*`/`role=` lines; ARIA still
  lands on the inner button via `[ariaLabel]`/`[ariaExpanded]`; no duplicate
  `aria-live`/`role`; specs query the inner `button`.
- **Stale selectors:** the fix adds only the `dcf-genui-schedule-time-only` hook and
  Tailwind utilities (`group`, `w-full`, focus classes, brightness overrides). No
  `tests/e2e/**` or other test references the removed pre-batch classes; grep for
  `dcf-genui-schedule-time` shows only the component scss/theme/spec and the B10 guard.
  `b10-standards.test.ts` stale-hook guard passes.
- **Dropped rules:** no rule or attribute removed; the schedule scss only narrows the
  35px selector; the gantt host class adds rules; `data-slot`, `data-genui-*`,
  `[className]`, `[ngStyle]`, ARIA inputs and click/hover handlers unchanged.
- **Stale docs:** updated READMEs (gantt, schedule, social-post), `theme.ts` module and
  interface JSDoc (`barBodyPartial`, `barBody`, `barBodyCustom`, `milestone`,
  `eventTimeOnly`), `readableOn()` JSDoc and `barBodyClass()` JSDoc match the code.
  Pre-existing, not introduced by the fix (recorded as notes): the four B10 READMEs'
  line 8 still says `src/gen-ui` (shared wording across 14 genui READMEs since `5ed3f60`)
  and the social-post spec's `STYLESHEET_PATH`/`PALETTE_PATH` still point at old paths
  (already noted in round 1). No documentation-only finding in the fix, so no reviewer
  doc-fix commit this round.

## Documented symbols check

Changed/added in `cc4bf10`: `IGenuiGanttTheme.barBodyPartial` (new slot, `@property`
JSDoc, interface, value `theme.ts:279`), `IGenuiGanttTheme.bar` / `milestone` property
docs (`theme.ts:81,96`), `barBodyCustom` doc (`theme.ts:92`), module summary
(`theme.ts:8-17`), `barBodyClass()` JSDoc (`genui-gantt.component.ts:598-605`),
`readableOn()` JSDoc (`:117-129`), `IGenuiScheduleTheme.eventTimeOnly` doc
(`theme.ts:68-69`). All accurate; no public signature changed.

## Notes (non-blocking)

- **F2 partial ring approximation:** pre-batch partial bars strengthened to a 62% ring
  plus 18% shadow on hover/focus; head keeps the constant 40% inset ring
  (`group-data-[partial-progress]:ring-1 ring-inset` + tone `/40`) and the no-brighten
  override. Focus outline and no-brighten behaviour are restored; the ring is never
  dropped. Visual-intent check for the owner.
- **Pre-existing stale spec paths:** `genui-social-post.component.spec.ts`
  `STYLESHEET_PATH` (`src/gen-ui/...`) and `PALETTE_PATH`
  (`src/assets/theme/variables.scss`) remain as noted in round 1 (base `63c742e`).
- **Pre-existing README entry path:** line 8 of the gen-ui READMEs says `src/gen-ui`
  (repo-wide from `5ed3f60`), out of B10 fix scope.
- **Build drift:** 50 `[ERROR]` blocks are the accepted environment/for-angular drift
  with zero `genui-` hits; `tsc -p tsconfig.json --noEmit` is 0; symlink untouched, no
  install. `not visually verified`; owner should verify the gantt toggle width, bar/
  milestone focus rings, non-hex custom bar ink and social media tiles visually after
  the fixes.
- **Gates baseline:** Jest `[C1]`/`[C10]` in `tokens-css.test.ts` fail for the missing
  compiled `styles.css` (accepted); every other harness-ui suite passes (13/13 suites,
  b10 13/13 tests).

## Tokens

- implementer B10 fix1: `input: not available, output: not available` (harness exposes
  no token usage).
- reviewer round 2: `not available`. `REPORT.md` untouched per parallel-lane rule 2.

VERDICT: APPROVED
STATUS: DONE
