# B10 fix round 1 — implementer report

Task: `working/harness-ui-b10-fix1.md` (page id `01a28c6f-b96f-7a92-853b-245b50f29bf3`,
`truncated: false`, read with `memory_read_page`), following `working/harness-ui-b8-fix1.md` ->
`working/harness-ui-b7-fix1.md` -> `working/harness-ui-b3-fix1.md` and
`working/harness-ui-parallel-rules.md` with the B10 substitutions.

Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`, head when the run started `4077fd7`. Pre-batch reference
`63c742e` (and the parent of `a3e58c5` for `genui-map`). Reviewer report
`evidence/B10-REVIEWER-REPORT.md` (CHANGES REQUESTED, blocking findings F1–F6). All six fixed;
no "do not act" exception applied, and the B10 files swept into `a3e58c5` (`genui-map` component
files) were not touched beyond the spec helper path fix required by F6.

## Reference Map

- Targets: `src/ui/gen-ui/components/genui-gantt/{theme.ts,genui-gantt.component.html,genui-gantt.component.ts}`
  (`theme.ts:192,237,269,287,295`, `genui-gantt.component.html:82-90,221-275`,
  `genui-gantt.component.ts:117-142,602-606`), `genui-schedule/{theme.ts,genui-schedule.component.scss}`
  (`theme.ts:198-203`, scss `37-49`), `genui-social-post/genui-social-post.component.html:62-68,194-200`,
  `genui-map/genui-map.component.spec.ts:143-155`, `tests/unit/frontend/harness-ui/b10-standards.test.ts`.
- Analogs: `src/ui/agent/components/chat-tool-orders/chat-tool-orders.component.html:22-27`
  (`[theme]="{ imageBase: '' }"` override precedent); `src/ui/gen-ui/components/genui-schedule/theme.ts:128-129`
  (accent focus ring `focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400`);
  library `ngx-decaf-button` template (`node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs:16052`)
  and `ngx-decaf-image` theme (`imageBase: 'rounded-xl'`, `:44556`).
- Kit primitives: `ngx-decaf-button`, `ngx-decaf-image`, `NgStyle`.
- Inherited styles/tokens: palette utilities with `dark:` pairs; `_genui-palette.scss` dark
  mixin untouched; no hex/rgb literal added.
- Rules applied: parallel-lane rules; AGENTS.md frontend rules; `IMPLEMENTER-PROMPT.md` gates.

## F1 — gantt group toggle lost its full-width layout

`genui-gantt.component.html`: the group toggle `ngx-decaf-button` host now carries
`class="flex w-full [&>div]:w-full"` (host flex item fills the heading; the library wrapper
`<div>` and the inner `<button>` with `theme.groupToggle`'s `w-full` both fill the row).
`theme.groupToggle` keeps its inner `w-full`. Added static assertions in
`b10-standards.test.ts` (host tag carries `class` `w-full`, `[&>div]:w-full`, the
`theme.groupToggle` binding and the theme slot's `w-full`) and a component spec assertion in
`genui-gantt.component.spec.ts` (toggle host and inner button carry `w-full`).

Proof:

```
$ grep -n 'class="flex w-full' -A2 -B6 src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html
81-                    <div [class]="theme.groupHeading">
82-                      <ngx-decaf-button
83-                        type="button"
84:                        class="flex w-full [&>div]:w-full"
85-                        [unstyled]="true"
86-                        [className]="theme.groupToggle"
$ nl -ba src/ui/gen-ui/components/genui-gantt/theme.ts | sed -n '236,238p'
   236  groupToggle:
   237    'flex min-h-8 w-full cursor-pointer ...
```

## F2 — gantt bar/milestone focus-visible styling unreachable or missing

- `theme.bar` and `theme.milestone` now include the `group` hook (applied to the focusable
  inner `<button>` via `[className]`), so `group-focus-visible:` on the bar body and diamond
  matches the focused button; the hosts keep `class="group"` so `group-data-[partial-progress]`
  still matches the host carrying `data-partial-progress`.
- Both controls carry `focus-visible:rounded-[0.4rem] focus-visible:outline-2
  focus-visible:outline-offset-2 focus-visible:outline-primary-500
  dark:focus-visible:outline-primary-400` (the pre-batch custom 2px accent outline offset 2px
  and radius restored).
- New `theme.barBodyPartial: 'group-hover:brightness-100! group-focus-visible:brightness-100!'`
  (interface slot + JSDoc) appended by `barBodyClass()` only for partial-progress bars, so
  partial bars keep their ring and do not brighten on hover/focus while complete bars keep the
  `group-hover`/`group-focus-visible` brightness.
- Static assertions in `b10-standards.test.ts` and component spec assertions in
  `genui-gantt.component.spec.ts` (bar/milestone buttons carry `group` and the outline classes;
  partial body carries `barBodyPartial`, complete body does not).

Proof:

```
$ grep -n "bar:\|barBodyPartial:\|milestone:\|group-focus-visible\|focus-visible:outline" src/ui/gen-ui/components/genui-gantt/theme.ts | head -20
197:  '... group-hover:brightness-110 group-focus-visible:brightness-110 group-data-[partial-progress]:ring-1 group-data-[partial-progress]:ring-inset';
274:  bar: 'dcf-genui-gantt-bar group absolute ... focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
279:  barBodyPartial: 'group-hover:brightness-100! group-focus-visible:brightness-100!',
300:  milestone:
301:    'group absolute ... focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
303:    '... group-hover:scale-[1.15] group-focus-visible:scale-[1.15] ...',
$ grep -n "barBodyPartial" src/ui/gen-ui/components/genui-gantt/genui-gantt.component.ts
608:    const partial = this.partialProgress(event) ? ` ${this.theme.barBodyPartial}` : '';
```

## F3 — gantt model colours that are not hex lose the default bar ink

`barBodyCustom` now uses `text-[color:var(--bar-ink,var(--dcf-color-contrast-white))]`, so a
safe non-literal model fill (`rgb()`, `hsl()`, `var(--dcf-*)`) without a derived `--bar-ink`
keeps the white ink fallback instead of inheriting surrounding text. `readableOn()` JSDoc and
the `barBodyCustom`/module JSDoc updated to match. Added a component spec for `rgb(0, 0, 0)`
and `var(--dcf-color-secondary)` asserting `--event-color` is set, `--bar-ink` is empty and
the body uses `barBodyCustom` with the fallback; added the static theme assertion in
`b10-standards.test.ts`. README updated.

Proof:

```
$ grep -n "barBodyCustom:" -A1 src/ui/gen-ui/components/genui-gantt/theme.ts
292:  barBodyCustom:
293:    '[background:var(--event-color)] text-[color:var(--bar-ink,var(--dcf-color-contrast-white))] group-data-[partial-progress]:...',
$ sed -n '121,122p' src/ui/gen-ui/components/genui-gantt/genui-gantt.component.ts
 * threshold. Non-literal fills (tokens, functions) get no `--bar-ink` override and
 * keep the `barBodyCustom` slot's `var(--dcf-color-contrast-white)` ink fallback.
```

## F4 — social-post attachment images inherit the library `rounded-xl`

Both attachment media `ngx-decaf-image` instances (X media at line 62 region and LinkedIn
media at line 194 region) now pass `[theme]="{ imageBase: '' }"` (same override precedent as
`chat-tool-orders`), so the library `imageBase: 'rounded-xl'` is empty on the four rendered
attachment images (2 grid/single variants in each renderer) while the avatars keep their
`rounded-full!` override. Added a static assertion in `b10-standards.test.ts` (both media
image tags carry the override and no `rounded-full!`) and a rendered component spec in
`genui-social-post.component.spec.ts` (X and LinkedIn media `<img>` lack `rounded-xl`; avatar
`<img>` carries `rounded-full!`). README updated.

Proof:

```
$ grep -n "imageBase" src/ui/gen-ui/components/genui-social-post/genui-social-post.component.html
65:                      [theme]="{ imageBase: '' }"
198:                  [theme]="{ imageBase: '' }"
$ grep -n "imageBase" node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs | head -1
44556:    imageBase: 'rounded-xl',
```

## F5 — schedule time-only events hidden at <=35px block height

`theme.eventTimeOnly` now carries the `dcf-genui-schedule-time-only` hook in addition to
`dcf-genui-schedule-time`; the `max-height: 35px` container rule targets
`.dcf-genui-schedule-time:not(.dcf-genui-schedule-time-only)`, so only the labelled time line
hides on short blocks while standalone time-only lines stay visible; the `max-width: 6rem`
rule keeps hiding both through `.dcf-genui-schedule-time`. Updated the `b10-standards.test.ts`
regex/assertions (both container rules) and added component spec assertions in
`genui-schedule.component.spec.ts` (standalone event time carries the time-only hook; the
labelled event time does not). README updated.

Proof:

```
$ grep -n "eventTimeOnly:" -A1 src/ui/gen-ui/components/genui-schedule/theme.ts
201:  eventTimeOnly:
202:    'dcf-genui-schedule-time dcf-genui-schedule-time-only truncate text-xs tabular-nums text-gray-600 dark:text-gray-300',
$ sed -n '37,49p' src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss
@container genui-schedule-event (max-height: 35px) {
  .dcf-genui-schedule-time:not(.dcf-genui-schedule-time-only) {
    display: none;
  }
}
@container genui-schedule-event (max-width: 6rem) {
  .dcf-genui-schedule-hint,
  .dcf-genui-schedule-time {
    display: none;
  }
}
```

## F6 — map spec helper reads a path that no longer exists

`stylesheetText()` and `themeText()` in `genui-map.component.spec.ts` now read
`src/ui/gen-ui/components/genui-map/genui-map.component.scss` and
`src/ui/gen-ui/components/genui-map/theme.ts`. Added a static assertion in
`b10-standards.test.ts` that the spec points at the existing `src/ui` tree and no longer
contains `src/gen-ui/`.

Proof:

```
$ test -f src/ui/gen-ui/components/genui-map/genui-map.component.scss && echo SCSS_OK; test -f src/ui/gen-ui/components/genui-map/theme.ts && echo THEME_OK
SCSS_OK
THEME_OK
$ node -e "const fs=require('fs'); console.log('READ_OK', fs.readFileSync('src/ui/gen-ui/components/genui-map/theme.ts','utf8').length)"
READ_OK 5795
$ grep -n "src/gen-ui\|src/ui/gen-ui" src/ui/gen-ui/components/genui-map/genui-map.component.spec.ts
145:    join(process.cwd(), 'src/ui/gen-ui/components/genui-map/genui-map.component.scss'),
152:    join(process.cwd(), 'src/ui/gen-ui/components/genui-map/theme.ts'),
```

## Specs fail without the fix

Ran a node check comparing the new assertion predicates against `git show HEAD:<file>` (the
pre-fix head) and the working tree: every fixed token is absent at `HEAD` and present now.

```
F1 gantt html w-full toggle host HEAD=false NOW=true
F2 theme bar group+focus ring HEAD=false NOW=true
F2 theme barBodyPartial HEAD=false NOW=true
F3 barBodyCustom ink fallback HEAD=false NOW=true
F4 social social imageBase clear HEAD=false NOW=true
F5 schedule time-only hook HEAD=false NOW=true
F5 schedule 35px not(time-only) HEAD=false NOW=true
F6 map spec src/ui path HEAD=false NOW=true
```

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 13 passed, 14 total; Tests: 2 failed, 135 passed, 137 total`; only the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b10-standards.test.ts` **13/13 passed**.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD_EXIT=1`, 50 `ERROR` lines (accepted environment drift), `B10_HITS=0` (`grep -cE "genui-(gantt|map|schedule|social-post)"` = 0).
- Scoped `./node_modules/.bin/eslint` on the changed TS/spec/test files -> `ESLINT_EXIT=0`.
- `git diff --check` -> `CHECK=0`.
- Angular component specs under `src/ui` are not executable through the repo's jest config
  (same accepted environment note as B9/B10); assertions updated statically and typechecked via
  `tsc -p tsconfig.json`.
- Visual verification: `not visually verified` (shared build environment unchanged; dev
  server 4210 untouched). Owner should verify gantt toggle width, bar/milestone focus rings,
  custom non-hex colour ink and social media tiles in the running app, light and dark.

## Documented symbols updated

`GenuiGanttComponent.barBodyClass`, `readableOn()` JSDoc, `IGenuiGanttTheme.bar`,
`IGenuiGanttTheme.barBodyPartial` (new), `IGenuiGanttTheme.barBodyCustom`,
`IGenuiGanttTheme.milestone`, `genuiGanttTheme`, `IGenuiScheduleTheme.eventTimeOnly`,
`genuiScheduleTheme` module summary, and the three affected READMEs.

## Files changed

- `src/ui/gen-ui/components/genui-gantt/README.md`
- `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html`
- `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.spec.ts`
- `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.ts`
- `src/ui/gen-ui/components/genui-gantt/theme.ts`
- `src/ui/gen-ui/components/genui-map/genui-map.component.spec.ts`
- `src/ui/gen-ui/components/genui-schedule/README.md`
- `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss`
- `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.spec.ts`
- `src/ui/gen-ui/components/genui-schedule/theme.ts`
- `src/ui/gen-ui/components/genui-social-post/README.md`
- `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.html`
- `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.spec.ts`
- `tests/unit/frontend/harness-ui/b10-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B10-FIX1-IMPLEMENTER-REPORT.md` (new)

Commit: exact-pathspec method (`git add --pathspec-from-file`, then
`git commit -m "DECAF-895 fix(ui-harness): batch B10 review round 1" --only --pathspec-from-file`),
only the paths above.

### Tokens

- implementer B10 fix round 1: input: not available, output: not available (harness exposes no
  token usage).

STATUS: DONE
