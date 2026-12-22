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

## Missing API (fix round 1, REVIEW-26-27-04)

The only settings form rendered on `/settings/providers` comes from the built-in `openai`
`@llmProvider` descriptor exposed by `GET /ai/providers`. No existing API can persist those
built-in provider settings:

- `PUT /providers/:id/settings` (`plugins/providers/src/http/ProvidersController.ts:122`) goes
  through `ProvidersService.saveSettings` -> `update` -> `requireRow`, which reads only a
  persisted user-managed provider row; built-in ids are in `RESERVED_PROVIDER_IDS` and `POST
  /providers` rejects them (`"openai" is a built-in provider and cannot be user-managed`), so the
  request answers `404 NotFoundError Unknown user-managed LLM provider "openai"`. Custom rows
  created through `POST /providers` carry no `settings.fields` and render no form.
- `PUT /settings` stores arbitrary document values, but no server/core/plugin code applies an
  `llm` or provider-settings group from that document to the built-in providers (the LLM
  configuration is env-driven); storing provider values there would not configure the provider
  and would put secret fields in the settings document.
- `GET /ai/providers` is a read model; its `settings.fields` are descriptor metadata only.

Required API (not added here: `src/server`, `src/core` and the `plugins/providers` backend are
out of this task's scope): a route that persists overrides/settings for a built-in provider (for
example `PUT /ai/providers/:id/settings` backed by `LlmSelector.setProviderOverride` with secret
resolution through the credential store, or the providers plugin accepting built-in ids). Until
it exists, the settings page renders non-custom provider settings read-only with the translated
`harness.ai.providers.settingsReadOnly` note and offers no Save action; user-managed ids returned
by `GET /providers` remain editable and save through `PUT /providers/:id/settings` with the
one-save-at-a-time pending state.

Plainly: **the page has no saveable provider today.** `GET /ai/providers` sends no
`settings.fields` for user-managed providers and built-in provider settings have no persistence
API, so the read-only page is the honest current state. The required API is tracked in
`workdocs/ai/artifacts/TICKET-22-12-2026-07-settings-fields-and-built-in-provider-save-api.md`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
