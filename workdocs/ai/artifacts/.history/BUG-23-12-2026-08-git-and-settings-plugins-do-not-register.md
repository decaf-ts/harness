---
author: claude/sonnet-5.6
session: subagent
date: 2026-12-23
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "obsolete"
resolution_note: "Checked on 25-12-2026: a boot from the sources with persistence ram and the git and core plugins in harness.patch.json registers both; /general-settings and /git/settings answer 200 and no registration error is logged."
---

# The git and settings plugins do not register under RAM persistence

## Found while

Finding why the command line suites failed (DECAF-895, review of the providers screen), 2026-12-23.

## Symptom and evidence

`Failed to register plugin "@decaf-ts/harness-git": No Adapter registered under fs`. Stack:
`bootstrap.ts` `registerModel` -> for-nest `buildModelController` -> `FromModelController.create` ->
`ModelService.repo` -> `Repository.forModel` without an alias, so it asks for the `fs` adapter, which a
`--persistence ram` boot does not register. The settings plugin fails the same way.

`PluginLoaderService.activateAll` only logs it. `applyPatchOverlay`, reached when the user's
`harness.patch.json` enables the plugin, lets it through and the whole boot fails.

Reproduce (from the sources under jest; the built ESM CLI registers git and does not fail): point `HARNESS__HOME` at a folder whose `harness.patch.json` enables
`@decaf-ts/harness-git`, then run `tests/unit/cli/exit-codes.test.ts` with that variable set.

## Suggested fix

Build the model controller with the alias of the boot adapter, and make the overlay tolerate a failed
activation as `activateAll` does.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change
that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
