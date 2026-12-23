---
author: claude/claude-sonnet-5-6
session: a179e07b-c7ea-4459-93fb-20f6166bcdac
date: 2026-12-23
---

# The git settings panel has no description

## Context

Found on 2026-12-23 while moving the files and browser screens into their plugins (`DECAF-895`).

## Symptom

`tests/integration/server/p9m-catalogue-live.test.ts` fails with
`@decaf-ts/harness-git panel:git.settings still has the placeholder description`.

## Cause

`@panel` of `plugins/git/src/shared/models/GitSettings.ts` and `decaf.plugin.settings` of `plugins/git/package.json`
declare no `description`.

## Fix

Add one `description` to both, then `npm run build:plugins` and run the test again. The test stops at the first
failure: other plugins were not checked past this one.
