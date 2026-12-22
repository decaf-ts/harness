---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# A projects or workspaces UI folder has fewer data-testid hooks than its baseline

## Context

Found on 2026-12-21 while running the frontend jest suites for BUG-21-12-2026-25. It fails with
and without that fix. The cause was not investigated.

## Symptom

`tests/unit/frontend/harness-ui/b2-standards.test.ts:124`, "keeps every base 11ac144 data-testid
hook (count never decreases per folder)":

```
Expected: >= 56
Received:    41
```

Reproduce: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/frontend/harness-ui/b2-standards.test.ts`

## Where to start

The test stops at the first folder of `B2_FOLDERS` (lines 8-16) that is below its count at
`11ac144` and does not name it. Find that folder, then use `git log -S data-testid -- <folder>` to
see whether the hooks were lost or moved out on purpose.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
