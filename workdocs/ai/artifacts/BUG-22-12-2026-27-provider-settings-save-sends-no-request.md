---
author: claude/claude-sonnet-5-6
session: 495706334736
date: 2026-12-21
---

# Saving provider settings on /settings/providers sends no request

## Context

Found while reviewing BUG-22-12-2026-11 in the running app.

## Symptom

On `/settings/providers`, opening a provider's settings and pressing Save submits the form (one
`submit` event) and sends no request to the API.

## Likely cause (not confirmed)

Confirmed: `plugin-settings.registry.ts` mounts `HarnessProvidersPage` through `NgComponentOutlet`
with inputs only (`modelProviders`, `providerManagement: false`), so nothing listens to its
`settingsSave` output and the emitted values are dropped. The `HarnessApiClient` also had no
method for the existing `PUT /providers/:id/settings` backend route
(`plugins/providers/src/http/ProvidersController.ts:122`). The same structural gap applies to the
page's other outputs (`addProvider`, `importConfig`); those remain without a host flow because
the settings page mounts the read-only catalogue with `providerManagement=false`.

Fixed by routing the `providers` entry through a `ProvidersSettingsComponent` host
(`src/frontend/src/app/pages/settings/providers-settings.component.ts`) that handles
`(settingsSave)` through the new `HarnessApiClient.saveProviderSettings`; see
`workdocs/ai/tasks/BUG-22-12-2026-27-provider-settings-save-sends-no-request/`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
