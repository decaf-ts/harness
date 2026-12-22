# BUG-22-12-2026-15-reload-with-collapsed-sidebar-opens-an-e

**Base commit:** `f5aefce` (task commits: `b785482` test, `a1e2efe` fix, plus the report/evidence commit)

## Playbook: small-fix

## Root cause

`WorkspaceService.init()` (the idempotent page-data load: workspaces, sessions, models, route
selection) had a single caller: `HarnessWorkspaceSidebarComponent.ngOnInit` at
`harness-workspace-sidebar.component.ts:63`. The shell does not mount the page left part while
the sidebar is collapsed, so after a reload with a persisted collapsed state the URL kept the
session id but the chat never loaded sessions/models and rendered the empty state. Narrow
viewports also collapse the sidebar, leading to the same result.

## Decision

Fix at the always-mounted consumer of the page data: `HarnessWorkspaceChatComponent.ngOnInit`
(`src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts`) calls
`void this.page.init()`. The chat is the `main` slot of `WorkspacePageModel` and is mounted
whether the sidebar is expanded or collapsed; `init()` is idempotent (memoized `initPromise`), so
the sidebar call remains harmless. The sidebar host stays untouched.

## Files to change

- `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts`
- `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts`
- `workdocs/ai/tasks/BUG-22-12-2026-15-reload-with-collapsed-sidebar-opens-an-e/`
  (`REPORT.md`, `REVIEWER-PROMPT.md`, `evidence/`)

## Regression test

required: `harness-workspace-chat.component.spec.ts` gains
`starts the workspace page data load even when the sidebar host is not mounted`, which calls
`ngOnInit()` on the component (the only page part guaranteed to mount with a collapsed sidebar)
and asserts `WorkspaceService.init` was called once. Fails at `b785482` with
`expected "vi.fn()" to be called 1 times, but got 0 times`, passes at `a1e2efe`.

## Complexity

2/10: one lifecycle call in one component plus one spec case; idempotent existing entry point;
no API or template change.

## Resolution

### Commits

- `b785482` `DECAF-895 test(ui): reproduce the empty workspace on reload with a collapsed sidebar`
- `a1e2efe` `DECAF-895 fix(ui): load the workspace page data even with the sidebar collapsed`
- Report, `REVIEWER-PROMPT.md` and `evidence/` in the closing docs commit.

### What changed at which layer and why

`HarnessWorkspaceChatComponent.ngOnInit` now runs:

```ts
    // The sidebar host is not mounted while collapsed; the chat always is, so it starts the
    // page data load. `init()` is idempotent and shared with the sidebar host.
    void this.page.init();
    void this.loadAtFileAvailability();
```

The chat owns the page main slot and is the narrowest part that always mounts with the
workspace route; calling the service entry point from it meets the `Decision` and leaves the
sidebar host and route model unchanged.

### Proofs (verbatim)

Failing test at `b785482` (scratch copy of the tree, `npm run test:frontend -- '../../ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec.ts'`):

```
× starts the workspace page data load even when the sidebar host is not mounted
AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times
```

At the fix head (`a1e2efe`):

```
✓ HarnessWorkspaceChatComponent message ids > starts the workspace page data load even when the sidebar host is not mounted 2ms
```

Live proof (`evidence/before-measurements.json` vs `evidence/after-measurements.json`):

```
before bug15-wide-light:
  {"url":"http://127.0.0.1:4642/workspace/workspace-37a7e2a7-d5b7-45fa-9dc2-da170c39d60d?sessionId=56338d73-1df5-46bc-a898-84dbeda48173",
   "collapsed":true,"hasReply":false,"hasEmptyPrompt":true,"tabs":0,
   "textSample":"What do you want to work on?\nMessage\nAttach\nAttach a file\nSelect model\n..."}

before bug15-wide-dark:
  {"collapsed":true,"hasReply":false,"hasEmptyPrompt":true,"textSample":"What do you want to work on?..."}

after bug15-wide-light / wide-dark / narrow390-light / narrow390-dark:
  {"hasReply":true,"hasEmptyPrompt":false,"url":"http://127.0.0.1:4642/workspace/workspace-...?sessionId=56338d73-..."}
```

### Evidence

`evidence/`: `before-bug15-*` and `after-bug15-*` screenshots at 1440 (`wide`) and 390 px
(`narrow390`), light and dark; `before-measurements.json`, `after-measurements.json`;
`probe.cjs`; `REPRO.md`.

### Deviations and difficulties

- `narrow390` already showed the reply before the fix in this probe (the narrow layout keeps the
  page mounted differently), while `wide` reproduced the bug deterministically; the fix covers
  both.
- The test file's second describe block has unrelated pre-existing failures in the isolated
  scratch baseline used for the spec run (stale scratch copy vs newer committed fixes); the new
  case itself fails at `b785482` and passes at `a1e2efe`.
- Documented symbols: none (inline comment added in `ngOnInit`; no public JSDoc changed).

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE
