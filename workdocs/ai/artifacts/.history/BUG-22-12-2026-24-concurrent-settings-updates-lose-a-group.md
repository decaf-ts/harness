---
author: claude-code/opus-5.6
session: reviewer of BUG-21-12-2026-16, round 2
date: 2026-12-22
---

# BUG: two settings updates at the same time lose one of them

## Found while

Reviewing `BUG-21-12-2026-16-settings-form-is-recreated-after-save.md`. Not caused by it. That fix
allows one save at a time per section, and two sections (`branding`, `workspace`) write the same
settings document.

## Symptom

Two `PUT /settings` requests that change different groups and overlap in the server both answer 200,
but only one group is stored.

## Evidence

Isolated API with the fs adapter, 2026-12-22. Each round sends one `branding` and one `workspace`
update and then reads `GET /settings`:

- one after the other: 0 of 20 rounds lost a group
- at the same time: 20 of 20 rounds lost a group, all 40 answers were 200

`SettingsService.update` (`src/server/services/SettingsService.ts`) reads the document, merges the
group and writes the whole document, and nothing orders two calls.

From the settings screen this needs the two requests to overlap inside the server, which is unlikely
on a fast one. It was not reproduced through the screen.

## Expected

Both groups are stored.

## Suggested fix

Run the read, merge and write of `update` and `updateBrandingAssetVersion` one at a time. Add a test
with two concurrent updates of different groups.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.

## Resolution (2026-12-22)

`SettingsService.update` and `updateBrandingAssetVersion` now run their read, merge and write one at a time (one process only). Test: `tests/integration/server/settings-workspace-branding.test.ts`, two concurrent updates.
