---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# Interceptor test expects harness port 3080, environment says 3480

## Context

Found on 2026-12-21 while running the frontend jest suites for BUG-21-12-2026-25. It fails with
and without that fix.

## Symptom

`tests/integration/frontend/harness-api-base.interceptor.test.ts`, "falls back to the default
harness API base when unset":

```
Expected: "http://127.0.0.1:3080/files/settings"
Received: "http://127.0.0.1:3480/files/settings"
```

Reproduce: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/integration/frontend/harness-api-base.interceptor.test.ts`

## Where to start

`src/frontend/src/environments/environment.ts:15` has `host: '127.0.0.1:3480'`; the file was
regenerated in `7ea0c674`. `DEFAULT_API_BASE` (`harness-api.client.ts:899`) and the server default
(`src/server/bootstrap.ts:1200`) are 3080. Decide which port is the default, then align the
environment or the test.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
