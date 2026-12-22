# AGENTS.md - webhook

`@decaf-ts/harness-webhook`: signed GitHub webhook ingress for the decaf harness
(v2 plugin, id `webhook`, off by default).

## Boundaries

- `src/shared/` holds pure, isomorphic contracts, settings validation and the
  settings model `WebhookSettingsForm` (form of the page and stored row). It
  never imports `node:*` or Nest.
- `src/backend/` holds signature verification, the raw-body GitHub ingress
  controller, the always-served settings controller, `WebhookSettingsService`
  (`harness-webhook-settings`), and the fire-and-forget `WebhookRuntimeService`
  (`harness-webhooks`).
- Settings are one row (`harness_webhook_settings`), read with
  `GET /webhooks/settings` and saved with `POST /webhooks/settings`; a save
  applies at once. The plugin configuration is only the value while no row
  exists. The model is `@expose("never")`.
- `src/ui/` holds the settings HTTP client; the settings card draws the page
  from the shared model. It imports only `../shared` and never `../backend`.
- Do not import host internals. Use `@decaf-ts/integrations/plugins/sdk`,
  `@decaf-ts/ui-decorators/plugin`, and host `BundleContext` services.
- Every registration is disposable through the host context.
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
