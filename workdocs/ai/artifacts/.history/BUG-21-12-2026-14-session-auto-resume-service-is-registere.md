---
author: claude/DeepSeek-V4.1-Flash-2[1m]
session: aba25e55-5751-4e92-86a4-7d4ce2b9c8ed
date: 2026-12-21
resolved_by: "claude/sonnet-5.6"
resolved_at: "2026-12-21"
resolution: "fixed"
resolution_note: "Resolved by merge ce6cea4; tests/integration/server/session-auto-resume-inactive.test.ts passes 2/2 at HEAD c27607f."
---

# BUG: inactive session-auto-resume plugin still registers its service

## Found while

Group 5 review (`workdocs/ai/specs/features/group-5-file-components-and-test-setup/`), C11
integration-triage check on 2026-12-21 at worktree head `b464e3f` on branch
`task/genui-2f58d598`. The implementer's full `npm run test:integration` run at code head
`a9dbf69` listed `tests/integration/server/session-auto-resume-inactive.test.ts` among its 14
remaining failing suites, but the suite was neither in `BUG-21-12-2026-10` (which lists the
distinct `server/session-auto-resume-plugin` suite) nor in a new artifact. Reproduced standalone
at head after `npm run build:plugins`.

## Symptom and evidence

Command:

```
NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/session-auto-resume-inactive.test.ts --verbose
```

Result: `Test Suites: 1 failed, 1 total`, `Tests: 1 failed, 1 passed, 2 total` (3.608 s). The
inactive-plugin test fails:

```
● harness server integration: inactive session auto-resume plugin › stays inactive: no session/event subscription, no service, and every recovery route is absent

  expect(received).rejects.toThrow()
  Received promise resolved instead of rejected
  Resolved to value: { "name": "harness-session-auto-resume", "observers": [], "queue": [], ... }

    > 88 | await expect(
         |       ^
      89 |   libService(SESSION_AUTO_RESUME_SERVICE)
      90 | ).rejects.toThrow(/No Service found/);
```

The test (`tests/integration/server/session-auto-resume-inactive.test.ts:88-90`) asserts that a
discovered but non-allowlisted `@decaf-ts/harness-session-auto-resume` plugin contributes no
service; `libService("harness-session-auto-resume")` resolves a service instance instead of
rejecting. The second test (`KNOWN DEFECT: a runtime-enabled controller keeps its SSE stream`)
passes.

## Suggested fix

Find where the session-auto-resume plugin registers its service when it is discovered but not
activated (`src/plugins/PluginLoaderService.ts` activation path and the plugin's own entry under
`plugins/session-auto-resume/`), and gate the registration on the plugin being enabled/activated.
Then re-run `tests/integration/server/session-auto-resume-inactive.test.ts`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
