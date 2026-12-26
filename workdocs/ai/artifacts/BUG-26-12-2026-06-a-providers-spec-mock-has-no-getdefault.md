---
author: claude-code/claude-sonnet-5-6
date: 2026-12-26
status: open
---

# Bug: a providers transport mock of the settings specs has no getDefault

`src/frontend/src/app/components/main/main.component.spec.ts`, block "providers settings": the run passes but writes
`TypeError: this.transport.getDefault is not a function` to stderr, from
`plugins/providers/src/ui/components/models/models.component.ts` (`readDefault`). A mock of `PROVIDERS_TRANSPORT`
in that block gives no `getDefault`, so the read of the default model is not exercised there.

## Wanted

Every transport mock of the block gives `getDefault`, and the run writes no such error.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
