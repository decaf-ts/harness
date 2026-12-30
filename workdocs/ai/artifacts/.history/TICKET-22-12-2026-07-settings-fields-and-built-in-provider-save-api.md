---
author: claude/claude-sonnet-5-6
session: 495706334736
date: 2026-12-22
resolved_by: "claude/claude-opus-5-6"
resolved_session: "307bf505-b673-4657-93b4-86598a0fe139"
resolved_at: "2026-12-22"
resolution: "obsolete"
---

# `GET /ai/providers` sends no `settings.fields` for user-managed providers, and built-in provider settings cannot be saved

## Context

Found while reviewing BUG-22-12-2026-27 (`workdocs/ai/tasks/REVIEW-14-27-R1.md`, fix round 1).
The `/settings/providers` page renders a provider settings form only when the descriptor carries
`settings.fields`. Live `GET /ai/providers` after `POST /providers` (`acme`) returned
`[(deepseek,false),(mock,false),(custom,false),(openai,true),(acme,false)]` (provider, has
`settings.fields`): only the built-in `openai` has a form, while `acme` renders a card with 0
forms and 0 save buttons. The page therefore has **no saveable provider today**: `openai` is
rendered read-only with `harness.ai.providers.settingsReadOnly` and no Save action, and no
user-managed provider renders a settings form at all.

## Missing (API)

1. `GET /ai/providers` must include `settings.fields` (the `LlmProviderSettings` descriptor) for
   user-managed providers listed by the providers plugin, so the page can render their settings
   form and offer Save. Today `LlmSelector.providerDescriptors`/`publicDescriptor` copies
   `settings` only from the `@llmProvider` contribution metadata, and `ProvidersService.register`
   builds user-managed contributions without any `settings` descriptor.
2. A way to persist the settings of a built-in provider. Today the only settings-save route is
   `PUT /providers/:id/settings` (`plugins/providers/src/http/ProvidersController.ts:122`), whose
   `ProvidersService.saveSettings -> update -> requireRow` accepts only a persisted user-managed
   row; built-in ids are rejected by `POST /providers` (`RESERVED_PROVIDER_IDS`) and answer `404
   Unknown user-managed LLM provider "openai"`. Saving built-in overrides needs a route backed by
   `LlmSelector.setProviderOverride` (or the providers plugin accepting built-in ids), with secret
   fields resolved through the credential store and never stored in the `PUT /settings`
   document (no server/core/plugin consumer applies provider settings from that document; LLM
   config is env-driven).

## Client code ready and unreachable until then

- `HarnessApiClient.saveProviderSettings(providerId, values)` —
  `src/frontend/src/app/services/harness-api.client.ts` (`PUT /providers/:id/settings`).
- `ProvidersSettingsComponent` (`editableProviderIds`, `saving`, `handleSettingsSave`, host
  `aria-busy`, one-save guard, pending state release on success, failure and the 30 s
  `withinLimit` bound) and its template binding `(settingsSave)` —
  `src/frontend/src/app/pages/settings/providers-settings.component.{ts,html}`.
- `HarnessProvidersPage` (`settingsEditableIds`, `settingsSaving`,
  `providerSettingsEditable`, `saveSettings`) — `src/ui/harness/providers/harness-providers.page.ts`
  and `.html` (editable form + Save button with loader, read-only note when not editable).
- `plugin-settings.registry.ts` `providers` load publishes `editableProviderIds` from
  `api.listCustomProviders()` (`GET /providers`), so a user-managed provider id becomes editable
  — but only once item 1 supplies its `settings.fields`.

## Tests that fabricate that case

- `src/frontend/src/app/components/main/main.component.spec.ts` —
  `providers settings › saves a user-managed provider once at a time and releases the pending
  state` fakes `GET /providers` row `custom-openai` and an `aiProviders` descriptor carrying
  `settings.fields`.
- `src/frontend/src/app/pages/settings/providers-settings.component.spec.ts` — the `provider`
  fixture always attaches `settings.fields` and passes `editableProviderIds`; covers success,
  failure and 30 s release.
- `src/ui/harness/providers/harness-providers.page.spec.ts` — `SETTINGS_PROVIDER` declares
  `settings.fields` and drives the editable, read-only and pending Save tests.

## Starting point

Expose provider settings fields for user-managed providers in `GET /ai/providers` (the
presentational page and host need no change once the descriptor carries them), and add the
built-in provider settings persistence route; then re-enable the built-in form Save by letting
the host pass provider ids that the API supports (or switch the page's read-only flag off).
See `workdocs/ai/tasks/BUG-22-12-2026-27-provider-settings-save-sends-no-request/REPORT.md`
(fix round 1) and `workdocs/ai/artifacts/BUG-22-12-2026-27-provider-settings-save-sends-no-request.md`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
