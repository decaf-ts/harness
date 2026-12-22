---
resolved_by: "claude/claude-sonnet-5-6"
resolved_session: "commands-lane-implementer"
resolved_at: "2026-12-22"
resolution: "fixed"
---

# BUG: two agent command transport specs fail with NG0201 HARNESS_WORKSPACE_API

Date: 2026-12-22. Found by: reviewer of the hooks lane (outside its scope).

## Symptom

`ng test harness-client --watch=false` on a clean copy of the committed tree:
235 test files pass, 1 fails, 2 tests of 3393 fail.

`src/frontend/src/app/transport/harness-agent-command.transport.spec.ts`:

- `C41 a new conversation lists commands and creates the session on dispatch`
- `lists the global catalogue directly when no session id is known`

```
NG0201: No provider found for `InjectionToken HARNESS_WORKSPACE_API`.
Path: _WorkspaceService -> InjectionToken HARNESS_WORKSPACE_API
```

## Expected

Both tests pass.

## Where to look

The spec's TestBed does not provide `HARNESS_WORKSPACE_API`, and the code under test now
injects `WorkspaceService`. Which commit added the dependency was not confirmed.
