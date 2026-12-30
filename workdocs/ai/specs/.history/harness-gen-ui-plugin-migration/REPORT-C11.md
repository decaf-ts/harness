# Run C11: the last open finding of verification round 5 (Gantt scale)

Branch `tmp/genui-slots-core`, worktree `genui-slots`, `7222dcab..aa18a8c4`. Not pushed, not merged. Nothing under
`workdocs/ai` committed.

## Finding and fix

- Cause: `ganttRows` took the scale of a chart from the authored axis alone, but the chart draws every task of its format.
- Fix (`plugins/gen-ui/src/ui/helpers/gantt-rows.ts`): one `extent` over the authored axes and the tasks, for every
  chart. No new constant. An axis that holds its tasks keeps its scale.
- Commits: test `2d46ba66`, fix `aa18a8c4`.
- Files: `gantt-rows.ts`, `tests/unit/plugins/gen-ui/gantt-rows.test.ts`, `components/gantt/README.md`,
  `plugins/gen-ui/src/ui/README.md`.

Failing test before the fix (3 cases):

```
Expected: "month"  Received: "day"    (2026-11-01..08 + group in 1930)
Expected: "month"  Received: "hour"   (2026-01-01 08:00..18:00 + group one year later)
-     "month",  +     "day",          (chart that is not the main one)
Tests:       3 failed, 24 passed, 27 total
```

After: `Tests:       27 passed, 27 total`.

## Other inputs of the library Gantt

- `start`, `end`: set only on `hour` charts, from the tasks; an `hour` chart is now within one day. `null` otherwise, and
  the library then takes the view from the tasks, not from today (probe: 2016 and 2036 one-week charts give 14 day ticks).
  No unbounded path.
- `now` texts: plain text lines, not read by the library. No unbounded path.
- **One unbounded path is left, in the task dates (`items`), not fixed:** a date between late 1966 and 2001-09-09 is read
  by the library as seconds. `2001-09-01`..`02` gave the year 33634, 3003 ticks, about 47 s in jsdom; tasks on both sides
  of that day would span about 31 600 years (computed, not run). The finding's 1930 examples are older than that window.
  See `BUG-24-12-2026-07`.

## Gates at `aa18a8c4`

| Gate | Result |
| --- | --- |
| `gantt-rows.test.ts` | 27 of 27 |
| Gantt and fuzz specs (`gantt.component.spec.ts`, `malformed-spec.spec.ts`) | 99 of 99 |
| `eslint` of the changed `.ts` files | exit 0 |
| `tsc --noEmit`, three programs (`check_proofs.py` `Build:`) | pass |
| `ng build --configuration development` | exit 0; old `NG8113` warning in `social-post.component.ts` |
| Structure tests (in `Run genui`) | pass |
| `check_proofs.py` | second run: 63 pass, 0 fail, tree clean |

The first `check_proofs.py` run was 63 pass, 1 fail: `Run genuife` exit 1 from an unhandled
`ResizeObserver is not defined`. `Run genuife` alone then failed once and passed once. Intermittent:
`BUG-24-12-2026-08`. Not checked whether it happens before this run's commits.

Not verified: no browser or server.

## Tree

The two bug files are in the worktree `workdocs/ai/artifacts/`, untracked, written after the gates.

## Decisions

- DECISION FLAGGED FOR REVIEW: the 2001-09-09 freeze was reported and filed, not fixed (vs a guard in the harness that
  refuses or does not mount such dates). The run asked to report other paths, and a guard changes what the server accepts.

## Documented symbols

`ganttRows`, the two README files.

## Tokens

- implementer: not available

STATUS: DONE
