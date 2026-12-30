---
author: claude/claude-opus-5-6
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# The spec of the topbar host leaves a fake `fetch` in the worker

## Context

Found while fixing the front-end specs that fail only in some full runs (`DECAF-895`,
`workdocs/ai/reports/REPORT-test-only-bugs.md`). Not fixed there: `src/ui/harness/workspaces` belonged to another session.

## Symptom

`src/ui/harness/workspaces/harness-workspace-topbar-host/harness-workspace-topbar-host.component.spec.ts` replaces
`globalThis.fetch` with `Object.defineProperty` and never puts it back. Front-end specs share a worker, so every later
file of that worker gets the fake one.

Five other specs did the same (fixed in `61612edf`). After one of them, `src/frontend/src/stories.spec.ts` fails in the
stories `StartRun` and `Streamed` of `harness-agentic-run-page.stories.ts`, with `expected 'running' to be 'done'`.
The failure after this file was not run; the leak itself was seen in five full runs.

## Suggested fix

`vi.stubGlobal('fetch', fetchMock)` in place of the `Object.defineProperty`, and `vi.unstubAllGlobals()` in the `afterEach`.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
