---
author: claude/claude-opus-5-6
session: b428aa16-6a14-42ea-acb3-7f8855c569de
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "fixed"
resolution_note: "fd555773 and 27c71bf4, reviewed"
---

# The plugin enable and disable routes answer 500 for the manifest id

## Context

Found on 2026-12-22 while moving the registration of the git screens into the git plugin (`DECAF-895`), in an isolated server on commit `c49420dd`.

## Symptom

```
POST /plugins/git/disable
500 {"status":500,"error":"[PluginLoadError][500] No installed harness plugin named \"git\"", ...}
```

`POST /plugins/git/enable` answers the same. With the package name (`/plugins/%40decaf-ts%2Fharness-git/disable`) both
answer 201. The skill `harness-plugin` (section 6) and the reading routes of the same controller accept the id or the
name; the settings page sends the name, so the screen works.

## Where to start

`src/backend/plugins/PluginLoaderService.ts:5132` looks the plugin up by package name only, and an unknown plugin is a
500 instead of a 404. Resolve the id to the name once, where the routes enter the loader
(`src/backend/server/controllers/plugins.controller.ts`), and answer 404 for a name that is not installed.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
