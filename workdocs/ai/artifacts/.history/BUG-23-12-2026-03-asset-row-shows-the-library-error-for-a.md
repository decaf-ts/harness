---
author: claude/claude-opus-5-6
session: b428aa16-6a14-42ea-acb3-7f8855c569de
date: 2026-12-22
---

# The branding asset row shows the library error text instead of its own

## Context

Found on 2026-12-22 while moving the registration of the git screens into the git plugin (`DECAF-895`), in the full front-end run before any edit.

## Symptom

`plugins/settings/src/ui/components/asset-row/asset-row.component.spec.ts:54`, the logo and the favicon case:

```
Expected: "settings.branding.logo.description"
Received: " * component.file_upload.errors.max_size "
```

Reproduce: `npm run test:frontend -- '../../../plugins/settings/src/ui/components/asset-row/*.spec.ts'`.

## Where to start

The alert found is the one the library file field draws for a file over its limit. Check in the browser what a person
sees with a logo over the cap: the text of the row, the one of the library, or both. Then correct the row or the case.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

## Resolution (2026-12-23)

The row no longer adds its own error for a refused file: the library field draws the alert. The spec
now expects that one alert (`component.file_upload.errors.max_size`, translated by the library catalogue
in the application).
