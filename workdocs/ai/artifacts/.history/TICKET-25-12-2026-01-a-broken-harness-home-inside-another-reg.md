---
author: claude/claude-code
date: 2026-12-25
status: open
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# A broken harness home inside another registered workspace only warns at boot

`src/backend/plugins/builtin/base.bundle.ts` compares the harness home only with the
primary `workspaceRoot` (`isPathInside(workspaceRoot, harnessHome)` and the `realTarget`
pair) before deciding whether an uncreatable home stops the boot. The tools also allow
the extra roots of `workspaceRootsFromEnv()` (`HARNESS__TOOLS__WORKSPACE_ROOTS`). A
broken home that sits inside one of those other registered roots still takes the
`log.warn` path and boot continues, so a confined command can create the missing home
and plant `harness.patch.json` there.

Wanted: check the home against every registered workspace root as well, both as written
and by real path, and stop the boot when it falls inside any of them.
