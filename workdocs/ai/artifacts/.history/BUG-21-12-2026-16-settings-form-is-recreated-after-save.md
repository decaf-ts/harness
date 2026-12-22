---
author: claude-code/sonnet-5.5
session: f49ca29c-f26c-4080-8141-c6cd0e6c8bd4
date: 2026-12-21
---

# BUG: saving a settings form unmounts and recreates it

## Found while

Owner browsing `/settings/workspace` on 2026-12-21: the screen appears to reload on every save.

## Symptom

After **Update**, the form is replaced by the loading spinner and then mounted again. It is not a
browser page reload.

## Evidence

- `MainComponent` (`src/frontend/src/app/components/main/main.component.ts:322-324`) awaits `save()`
  and then calls the published `reload()`.
- That `reload` is `SettingsMenuComponent.loadMain(key)`
  (`src/frontend/src/app/components/settings-menu/settings-menu.component.ts:163-164`), which clears
  every `main` property and publishes `state: 'loading'`, so the form is destroyed and rebuilt.
- Read from the code on 2026-12-21 and reported by the owner; no automated test reproduces it yet.

## Expected

Saving keeps the form mounted, with no spinner; only the values are refreshed. The loading state
stays for switching between settings sections.

## Suggested fix

Make the post-save reload refresh the published `model` (or `componentInputs`) without clearing the
slot or setting `state: 'loading'`. Add a regression test asserting the form element survives a save.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
