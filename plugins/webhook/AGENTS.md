# AGENTS.md - webhook

`@decaf-ts/harness-webhook`: signed GitHub webhook ingress for the decaf harness
(v2 plugin, id `webhook`, off by default).

## Boundaries

- `src/shared/` holds pure, isomorphic contracts, settings validation and the
  settings model `WebhookSettingsForm` (form of the page and stored row). It
  never imports `node:*` or Nest.
- `src/backend/` holds signature verification, the raw-body GitHub ingress
  controller, the always-served settings controller, `WebhookSettingsService`
  (`harness-webhook-settings`), the fire-and-forget `WebhookRuntimeService`
  (`harness-webhooks`), and `workflowRule.ts`: the rule `workflow-triggers`
  that turns a delivery into one workflow event (`github:<source>:<deliveryId>`,
  no `ping`) and hands it to `harness-workflow-triggers` through `fire`, plus
  the note "The GitHub entry is turned off" while the entry is off. The rule
  answers `null` and waits for no run. The bundle registers both only when the
  host has the workflow trigger owner; an older host gets one warning and no
  rule.
- Settings are one row (`harness_webhook_settings`), read with
  `GET /webhooks/settings` and saved with `POST /webhooks/settings`; a save
  applies at once. The plugin configuration is only the value while no row
  exists. The model is `@expose("never")`. The model and the route are
  registered in `registerAlways`, so they answer while the plugin is off.
- `src/ui/` holds `WebhookPlugin` (texts only: no section of its own),
  `WEBHOOK_SECTION` (the "GitHub webhooks" tab of the Git settings page, joined
  there by the registry of the application) and the settings HTTP client; the
  settings card draws the form from the shared model. It imports only `../shared` and never `../backend`.
- Do not import host internals. Use `@decaf-ts/integrations/plugins/sdk`,
  `@decaf-ts/ui-decorators/plugin`, and host `BundleContext` services.
- Every registration is disposable through the host context.
- A rule ends when its session is published. The turn is not awaited: it may wait for
  a person, and turning the plugin off or closing the server must not wait for that.
- Failures are `BaseError` subclasses; never raw `Error`, never `console.*`.

## Security

- `POST /webhooks/github/<segment>` is the only plugin route without a bearer;
  its HMAC-SHA256 signature authenticates it and is checked before JSON parse.
- The secret is read from the configured environment variable at request time
  and is never logged, stored, or returned.
- Logs carry the delivery id and status only, never the secret, signature, or
  body.
- `/webhooks/settings` answers 403 to non-local peers.

## Tests

Non-UI tests live in the repository root `tests/unit/plugins/webhook/**/*.test.ts`
and `tests/integration/plugins/webhook/**/*.test.ts`. Angular specs stay beside
their source in `src/ui/**/*.spec.ts`.
