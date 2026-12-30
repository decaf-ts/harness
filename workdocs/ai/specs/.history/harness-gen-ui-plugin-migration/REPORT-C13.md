# Run C13: a Gantt date before the year 100

## Commits (branch `tmp/genui-slots-core`, not pushed)

| Commit | What |
|:--|:--|
| `51f0b09c` test | dates before year 100 refused (server, screen data, mounted component) |
| `b6894f85` fix | refuse them; axis sentence of the skill; margin comment |

## Changes

- Root cause: `utcDayNumber` used `Date.UTC`, which reads years 0-99 as 1900-1999. Hence `end must be after start` for
  `0099-12-20`..`0100-01-10`. Fixed with `setUTCFullYear`.
- `GENUI_LIMITS.ganttMinDay = '0100-01-01'`; `ganttMisreadDates` also returns days before it (server and screen).
- Diagnostic, i18n (en, pt), prompt, skill and gantt README name both cases.
- Skill: the range always comes from the tasks; `axis` only counts for the scale.
- `limits.ts`: the week is a safety margin that also covers time zones.
- Same `Date.UTC` flaw in `days()` of `gantt-rows.ts`: an axis starting before year 100 gave scale `day` over 90 years
  of tasks. Fixed, with a test.

## Red before the fix

- jest (`guard.test.ts`, `gantt-rows.test.ts`): `Tests: 8 failed, 70 passed, 78 total`.
- Component spec, only the `0050-01-01` case: `Tests 1 failed | 22 skipped (23)`. The `0099-*` cases were not run red:
  they freeze or exhaust the heap.

## Gates at `b6894f85`, clean tree

| Gate | Result |
|:--|:--|
| jest gen-ui, frontend/gen-ui, structure (without `usage-plugin-structure`, `BUG-23-12-2026-19`) | 52 suites, 619 tests pass |
| `gantt.component.spec.ts` + `malformed-spec.spec.ts` | 104 pass |
| eslint of changed `.ts` files | pass |
| three `tsc --noEmit` | pass |
| `ng build --configuration development` | exit 0; old `NG8113` warning |
| `check_proofs.py` | 63 pass, 0 fail (`proofs.md`; its title line reset to the feature name by hand) |

## Probe (mounted in jsdom, deleted afterwards)

59 cases, all mounted, none froze. Server acceptance checked apart with `validateGenuiSpec` (the guard does not compile
under the app tsconfig).

| Shape (years 0100, 0999, 1000, 1966-10-23, 2001-09-17, 9999) | Scale | Ticks | Time |
|:--|:--|:--|:--|
| one date-only day | day | 8-18 (text nodes) | 20-131 ms (first mount 131) |
| one timed day, incl. `24:00` | hour | 176 (351 for 1966-10-23 `24:00`) | 34-63 ms |
| two far tasks, 100 years | month | 1605-1609 | 0.7-1.3 s |
| one long task, 100 years | month | 1605-1609 | 0.27-0.8 s |
| 1966-10-23 to 2001-09-17, two / one | month | 561 | 254 / 84 ms |
| axis before the tasks (0001, 0099, 0100..0200) | month, day | 9 | 16-23 ms |
| clock | hour | 176 | 33-37 ms |

Nothing more to close. Browser time not measured (no browser).

## Found, not changed

- The server refuses a timed task on the very last day: `9999-12-31 08:00`..`24:00` and a task ending
  `9999-12-31 23:59` give `must fit within axis.start and axis.end`. No freeze (it mounts in 39 ms). `Date` math for
  year 9999 is untouched by this run; cause not investigated. No `BUG-*` file: this run may not add files under
  `workdocs/ai` of the worktree nor edit the main checkout outside this folder.

## Flagged

- DECISION FLAGGED FOR REVIEW: also fixed `days()` in `gantt-rows.ts` and `utcDayNumber` vs only widening
  `ganttMisreadDates` — the helper alone leaves the wrong server reason and the wrong scale for an early axis (axes are
  not checked by the helper).
- DECISION FLAGGED FOR REVIEW: one fix commit with the two text corrections vs a separate docs commit — both texts share
  files with the fix.
- The `0099-12-20`..`0100-01-10` diagnostic names `(0099-12-20 to 0099-12-20)`: the first and last refused days.

## Documented symbols

`GENUI_LIMITS.ganttMisreadDays`, `GENUI_LIMITS.ganttMinDay`, `ganttMisreadDates`, `utcDayNumber` (inline), `days` (inline).

## Tokens

not available

STATUS: DONE
