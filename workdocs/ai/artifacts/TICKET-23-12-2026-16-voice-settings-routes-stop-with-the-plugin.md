---
author: claude-code
session: usage-cli-integration
date: 2026-12-23
priority: low
---

# The settings routes of the voice plugin stop with the plugin

## Found while

Checking the voice settings against the plugin contract that `refactoring` brought (DECAF-895).

## Symptom and evidence

`plugins/voice/src/backend/bundle.ts` registers `VoiceSettings` and `VoiceController` in `register` only, so
`GET`/`PUT /voice/settings` answer only while the plugin is on. A form that is open when the plugin is turned off
cannot be saved. The browser, git, files, terminal, gen-ui, memory, modlens, webhook and workflow plugins register
theirs in `registerAlways` with `{ always: true }`. The reference plugin has the same gap
(`BUG-23-12-2026-14-dummy-settings-routes-stop-with-the-plugin.md`).

## Suggested fix

Take the two settings routes out of `VoiceController`, which also has the recording routes, into a
`VoiceSettingsController`, and register it with the model in `registerAlways`, as
`plugins/webhook/src/backend/bundle.ts` does. The recording routes stay in `register`: they must stop with the plugin.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change.
