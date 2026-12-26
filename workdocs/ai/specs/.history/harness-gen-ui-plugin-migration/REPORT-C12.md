# Run C12: misread Gantt dates, flaky spec, stale text

Branch `tmp/genui-slots-core`, worktree `genui-slots`, `aa18a8c4..330356ab`. Not pushed, not merged. Nothing under
`workdocs/ai` of the worktree committed or left there.

| Commit | What |
| --- | --- |
| `8bda78e4` docs | skill `gantt` entry and UI README describe the chart that is drawn |
| `2dfc1433` test | misread dates refused, failing first (17 failed, 50 passed) |
| `3a84486d` fix | guard and screen refuse them |
| `330356ab` test | gantt spec destroys its fixtures before the observer stubs leave |

## 1. Dates the library misreads

- `GENUI_LIMITS.ganttMisreadDays = ['1966-10-24', '2001-09-16']` (library window 1966-10-31..2001-09-09, widened one
  week), with the comment that names `BUG-24-12-2026-01-gantt-misreads-instants-before-september-2001` and says the
  limit goes with the fix.
- `ganttMisreadDates`, beside `ganttSpanExcess`, is used by the server guard (diagnostic with the dates, suggests a
  `table`) and by `ganttRows` (new `misread` flag). The screen shows `block.gantt.misread` (en, pt) and mounts no
  library Gantt. Only task dates are checked: clock charts use a fixed day in 2024.
- Skill, prompt and component README say it. One GU40 closed-list entry, which the scan asked for.
- Proved: 1930, 1965, 1966-10-23, 2001-09-17, 2002 accepted; 1966-10-24, 1967, 2000, 2001-09-12, 2001-09-16 refused.
- Probe of the real library at the accepted edges (deleted afterwards), `day span ticks viewStart viewEnd`:

```
1965-01-01 1   7  1964-12-28 1965-01-03
1966-10-23 1   14 1966-10-17 1966-10-30
2001-09-17 1   14 2001-09-10 2001-09-23
2002-01-01 1   7  2001-12-31 2002-01-06
1966-10-23 40  8  1966-09-12 1966-10-30
1966-10-23 200 9  1966-04-01 1966-12-31
2001-09-17 40  8  2001-09-10 2001-10-28
2001-09-17 200 12 2001-07-01 2002-06-30
1965-01-01 40  8  1964-12-28 1965-02-14
```

(1966-10-23 spans end on that day.)

## 2. Flaky spec

- Cause confirmed by a forced case: a deferred chart drawn after the stubs leave makes `@worktile/gantt`
  (`worktile-gantt.mjs:532`, from `afterNextRender`) throw `ReferenceError: ResizeObserver is not defined`. With
  `TestBed.resetTestingModule()` before `vi.unstubAllGlobals()` the same case mounts nothing and throws nothing.
- Fixed in `gantt.component.spec.ts`. `malformed-spec.spec.ts` already did this and destroys each fixture: unchanged.
- The error did not occur in any of the 11 suite runs made before the fix, so the exact spec that raised it in C11 was
  not observed.
- `Run genuife` after the fix, 9 runs: 1-3 green, 4 red (`buffers.spec.ts` only, `BUG-23-12-2026-21`), **5-9 green**.
  No `ResizeObserver` error in any.

## Gates at `330356ab`, clean tree

| Gate | Result |
| --- | --- |
| `check_proofs.py` | 1st run 63 pass, 1 fail (`Run genuife`, `buffers.spec.ts`, `BUG-23-12-2026-21`); 2nd run **63 pass, 0 fail** |
| `ng build --configuration development` | exit 0; old `NG8113` warning in `social-post.component.ts` |
| `npm run test:frontend` (whole) | exit 1: 337 files pass, 3 fail, 3 unhandled errors, all old (below) |
| jest `structure/\|unit/` | 4330 pass, 4 fail, 11 skipped, all old (below) |
| `npm run lint` | exit 1: errors only in the generated `angular-lib/` (47 files) |
| `eslint . --ignore-pattern 'angular-lib/**'` and three `tsc --noEmit` | pass |

Old failures seen:

- `BUG-23-12-2026-02`: `chat-message-editor.component.spec.ts`, `harness-path-input.component.spec.ts`.
- `BUG-23-12-2026-17`: unhandled errors of `section.component.spec.ts`.
- `BUG-24-12-2026-03`: `plugin-settings.registry.spec.ts`, "keeps each plugin section in its place".
- `BUG-23-12-2026-19`: `usage-plugin-structure.test.ts`.
- `BUG-23-12-2026-20`: the three `creator-scaffold.test.ts` cases.
- `BUG-23-12-2026-21`: `buffers.spec.ts`.
- `angular-lib/` lint errors: not among the registered ids; no file of this run is there.

Not verified: no browser, server or story.

## Decisions

- DECISION FLAGGED FOR REVIEW: the refused window has a one-week margin, so 2001-09-12 is refused as the run asked,
  although a one-day chart of 2001-09-12 mounts normally in the probe (7 ticks, view from 2001-09-10). vs the
  library's one-day margin (refuse up to about 2001-09-10). The wider one covers a view that starts on the week.
- DECISION FLAGGED FOR REVIEW: `social-post.component.spec.ts` ("dispatches all four additive kinds") mounts a gantt
  with no `ResizeObserver` stub at all, and throws the same error when the test is made to wait. In its normal form
  the fixture is destroyed before the chart arrives, so it was not changed. vs adding the stub there too.

## Documented symbols

`GENUI_LIMITS.ganttMisreadDays`, `ganttMisreadDates`, `calendarDays`, `ganttRows`,
`DcfHarnessGenUiGanttComponent.charts`, the gantt and UI README files.

## Tokens

- implementer: not available

STATUS: DONE
