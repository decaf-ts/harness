---
author: claude/claude-opus-5-6
session: cb063c12-582b-4d62-ae5f-020f42692857
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---
# Browser install test C54 fails under machine load

**Symptom.** `tests/unit/plugins/browser/install.test.ts`, "install job > [C54] reports why it failed and removes the partial files": `TypeError: Cannot read properties of undefined (reading 'reject')` at `FakeInstaller.fail` (line 69), then `Hook timed out in 30000ms` in the `afterEach` of line 114.

**When.** Once in three full runs of the Vitest unit suite, the one that shared the machine with a type check, the Storybook types and a Jest run. It passed in the other two and in 6 of 6 runs of the file alone.

**Probable cause (not proven).** `begin()` returns before the service has called the installer, so `fail()` finds no pending promise when the process is slow. The hook timeout follows from it: the install is never settled, and `dispose()` waits for it.

**Fix direction.** Make `begin()` of the test wait until the fake installer was called, not for a fixed time. Do not raise the timeouts.

**Check.** The file passes while the machine is loaded, repeated.
