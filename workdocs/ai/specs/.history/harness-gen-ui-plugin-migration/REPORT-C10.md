# Run C10: the five open findings of verification round 4 (Gantt)

Branch `tmp/genui-slots-core`, worktree `genui-slots`, `14717466..7222dcab`. Not pushed, not merged. Tree clean.
`check_proofs.py` at `7222dcab`: **63 pass, 0 fail**.

## Findings

### 1. Invalid dates (criterion 27)

- Cause: `ganttRows` `parse` checked the shape only; `new Date` rolls parts over. Formats of `start` and `end` were not compared.
- Fix: `parse` reuses `detectTimeScale` (calendar and clock checks, `24:00` kept) and returns the format; a task whose
  `start` and `end` differ in format is left out.
- Commits: test `6b982e6f`, fix `27db2895`.

### 2. A group in another time format

- Cause: one chart for every row; clock times were placed on 1 Jan 2024 beside the real dates.
- Fix: one `ngx-decaf-gantt` per time format (`ganttRows().charts`), split by the format of each task, so a group with or
  without `axis` is covered. Main chart: format of the root axis, else of the first task outside a group with its own axis.
  Ids are unique across charts; a chart past the first is named `<title>: <groups>`.
- Commits: test `9c7af354`, fix `483cd7b5`.

### 3. `now` / `nowLabel`

- Cause: never read; the today marks followed the browser clock.
- Fix: `<nowLabel or Now>: <now>` as a text line under the charts (group name first for a group `now`); today line and
  marker off in every chart when any `now` is given. Skill and prompt corrected.
- Commits: test `0398e958`, fix `2800b29e`.

### 4. Absurd span

- Cause: no bound. The new spec case took 67 s in jsdom before the fix.
- Fix: `GENUI_LIMITS.maxGanttSpanYears = 100`, inclusive, read by `ganttSpanExcess`. The server guard reports
  `items[0] spans more than 100 years (FIRST to LAST); check the years`; the component shows a localized message and
  mounts no library Gantt. Skill and prompt say the limit.
- Commits: test `08d38ce7`, fix `325897ed`.

### 5. `tone`

- Cause: `ganttRows` read `color` only.
- Fix: `tone` gives the palette colour the `schedule` tone map uses; `color` wins; other values give no colour.
- Commits: test `13ee33b4` (GU22), fixes `e00cf0f4`, `7222dcab` (no lookup through the object prototype).

## Server acceptance

The only new refusal is the 100-year span. No other server rule changed.

## Gates at `7222dcab`

| Gate | Result |
| --- | --- |
| `ng build --configuration development` | exit 0; one `NG8113` warning in `social-post.component.ts`, a file this run did not touch |
| `npm run test:frontend` (whole) | 338 of 340 files, 4409 of 4413 tests, 3 errors: all registered, below |
| jest `structure/\|unit/` | 4305 passed, 4 failed, 11 skipped: all registered, below |
| `eslint . --ignore-pattern 'angular-lib/**'` | exit 0 |
| `tsc --noEmit`: root, `tsconfig.app.json`, `tsconfig.browser-app.json` | exit 0 |
| `build` of `plugins/core` and `plugins/gen-ui` | exit 0 |
| `check_proofs.py` | 63 pass, 0 fail |

Old failures seen, all registered:

- `BUG-23-12-2026-02`: 3 cases of `harness-path-input`, 1 of `chat-message-editor`.
- `BUG-23-12-2026-17`: 3 unhandled errors of `section.component.spec.ts`.
- `BUG-23-12-2026-19`: `usage plugin structure` C48.
- `BUG-23-12-2026-20`: 3 cases of `creator-scaffold`.
- `BUG-23-12-2026-21`: not seen.

Not verified: no browser or server, so the stacked charts, the text lines and the tone colours were not seen on a screen
(the five `--color-*` variables are in the built CSS).

## Decisions

- DECISION FLAGGED FOR REVIEW: GU40 closed list gained one spec (a span past 100 years: server refuses, screen shows the
  message) vs building that fixture with named constants, which the scan does not read.
- DECISION FLAGGED FOR REVIEW: "time format" is the validator's three (`HH:mm`, date, date and time), so date and date-time
  tasks are two charts vs one chart for both, which share a calendar.
- DECISION FLAGGED FOR REVIEW: the span covers task and axis dates of the whole node on the server, and task dates on the
  screen (the library draws from tasks only) vs one bound per chart.
- DECISION FLAGGED FOR REVIEW: a tone bar uses the light-mode shade in dark mode too, the library takes one colour per
  task vs a library change.
- DECISION FLAGGED FOR REVIEW: the `now` instant is written as authored, not formatted by locale.

## Noted, not changed

- `SKILL.md` `gantt` entry still describes parts of the deleted renderer (collapsible groups, summary span bar, weekend
  shading, time range and note in the left column): not one of the five findings.
- Dates before 2001-09-09 are still drawn wrong by the library (`BUG-24-12-2026-05` of C9); the 100-year bound does not
  cover that.

## Documented symbols

`parse`, `toneColor`, `TONE_COLORS`, `extent`, `ganttRows`, `IGanttTaskRow.format`, `IGanttChart`, `IGanttNow`,
`ganttSpanExcess`, `GENUI_LIMITS.maxGanttSpanYears`, `DcfHarnessGenUiGanttComponent` (`data`, `charts`),
`IDcfHarnessGenUiGanttTheme.chart`, the component README.

## Tokens

- implementer: not available

STATUS: DONE
