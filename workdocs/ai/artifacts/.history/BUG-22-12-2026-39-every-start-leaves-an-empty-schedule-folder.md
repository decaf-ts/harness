---
author: claude/opus-5.6
session: 495706334736
date: 2026-12-22
---

# BUG: every start leaves an empty schedule folder inside the checkout

- Severity: low (litter); to check: whether schedules survive a restart
- Found by: the orchestrator, while looking for the origin of an unknown folder

## What happens

`harness/.harness/data/` inside the checkout holds 10,475 empty folders `harness-schedule-<uuid>`, made between
2026-12-08 and 2026-12-22, and two files of a webhook test session. No schedule is stored in any of them.

## Cause, read in the code

`src/core/schedule/ScheduleService.ts:941`: with no `alias` in the configuration, the filesystem adapter gets
`harness-schedule-${randomUUID()}` as its name, so each start opens a new folder under `DEFAULT_SCHEDULE_ROOT`.

## Expected

- A fixed alias and the same root as the rest of the data (`PERSISTENCE__ROOT`), never a path relative to the checkout.
- Not proven: with a new folder at each start, a schedule saved before a restart would not be found after it. Check this
  first: if true, the severity is high.

## Test

Two services started one after the other over the same root: the second lists the schedule saved by the first, and only
one folder exists.

## Resolution (2026-12-22)

Proven, severity high: with the old code, a schedule saved before a restart was not listed after it
(`tests/integration/server/schedule-restart.test.ts` got `{"schedules":[]}`). The schedule file stayed on disk, in a
folder no later start opened.

Fixed: the booted harness gives `ScheduleService` the sessions adapter alias, so schedules live under
`PERSISTENCE__ROOT` in the configured adapter. Without configuration the alias is the fixed `harness-schedule` and the
root is the persistence root. `tests/jest.temp-roots.cjs` sends the attachment folder of booted tests to a temporary
folder. Schedules saved by the old code are not migrated.

Note: a `lib/` built before this fix still creates the folders; rebuild it. Tests that load the built package do so.
