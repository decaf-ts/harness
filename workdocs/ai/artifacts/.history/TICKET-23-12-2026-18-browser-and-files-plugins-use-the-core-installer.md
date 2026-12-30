---
author: claude-code/claude-opus-5-6
session: voice-dsh-parity planner
date: 2026-12-23
priority: low
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "wontfix"
---

# The browser and files plugins should use the core installer

## Context

Found while planning `voice-1-installer-and-health`. That spec puts in the core one handler for what a plugin installs: fixed plans,
download with hash, `pkexec`, folder `<harness home>/externals`. The owner asked for one such handler.

## What is missing

- `plugins/browser/src/backend/install/privilege-runner.ts` (`PkexecRunner`) is a second way to run something as root.
- `plugins/files/src/backend/services/FilesExtrasService.ts` has its own download job, marker and folder rule (`defaultDirectory`).

## Where to start

After `voice-1-installer-and-health` is closed: `PkexecRunner` first, whose tests are in `tests/unit/plugins/browser/install.test.ts`
(line 404), then the job of the files plugin. The folders on disk do not change, so nothing is downloaded again.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
