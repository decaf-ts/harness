---
author: claude/sonnet-5.6
session: subagent
date: 2026-12-23
---

# The reference plugin's settings routes stop with the plugin

## Found while

Teaching the creator scaffold the structure of `plugins/dummy` (DECAF-895).

## Symptom and evidence

`plugins/dummy/src/backend/bundle.ts` registers `DummySettings` and `DummySettingsController` in `register` only, so
`GET`/`PUT /dummy/settings` answer only while the plugin is on. The browser and terminal plugins register them in
`registerAlways` with `{ always: true }`. A copy of the dummy inherits the gap. `defineBundle` has no `registerAlways`.

## Suggested fix

Register the settings model and controller in `registerAlways`, as `plugins/browser/src/backend/bundle.ts` does.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change.
