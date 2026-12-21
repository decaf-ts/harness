---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# BUG: settings pages show raw i18n keys and hang on Loading for unknown sections

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## Symptom

1. `/settings/workflow` shows raw keys: `harness.workflow.preferences.restrictSubagentModels.label`,
   `...checkpointContextPercent.label`, `...checkpointTriggerTurns.label`,
   `...checkpointRepeatTurns.label` *(live)*.
2. `/settings/providers` and any unknown `/settings/<x>` show "Loading..." forever with no error
   *(live)*.
3. The settings menu shows only Home *(live)*.

## Evidence

1. `plugins/workflow/src/shared/models/WorkflowPreferences.ts:76,84,92,100` declare those labels;
   `src/frontend/src/assets/i18n/en.json` and `pt.json` `harness.workflow.preferences` hold only
   `id`, `potetoDefault`, `budget`, `updatedAt`. Also the registry load
   (`src/frontend/src/app/pages/settings/plugin-settings.registry.ts:130-135`) maps only `id`,
   `potetoDefault`, `budget`, `updatedAt`, so the four fields never get their values.
2. `src/frontend/src/app/components/settings-menu/settings-menu.component.ts:131-155` -
   `loadMain` returns silently when `findPluginSettings(key)` is undefined (`:134-135`) and clears
   the page on any load error (`:152-153`); no error or not-found state is published. There is no
   `providers` entry in `PLUGIN_SETTINGS` (`plugin-settings.registry.ts:56-140`).
3. `settings-menu.component.ts:105-111` sets `[backToMenu, ...items]`; why only Home shows was
   not reproduced statically (could be the sidebar consumer, a timing clear by another owner, or
   the template comment at `settings-menu.component.html:1` "plugin menu items are built from
   `plugins()` in the next step"). Not verified.

## Suggested fix

Frontend. Add the four keys to `en.json`/`pt.json` and map the four fields in the registry load and
save; publish a not-found state for unknown sections and an error state for load failures (library
components, i18n keys); add a `providers` section or route it to the providers plugin page; trace
the menu with a browser run.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
