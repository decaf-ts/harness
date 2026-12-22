# AGENTS.md - webhook

`@decaf-ts/harness-webhook`: signed GitHub webhook ingress for the decaf harness
(v2 plugin, id `webhook`, off by default).

## Boundaries

- `src/shared/` holds pure, isomorphic contracts and settings validation. It
  never imports `node:*` or Nest.
- `src/backend/` holds signature verification, the raw-body GitHub ingress
  controller, the always-served settings controller, and the fire-and-forget
  `WebhookRuntimeService` (`harness-webhooks`).
- `src/ui/` holds the Angular Webhooks settings section and its transport. It
  imports only `../shared` and never `../backend`.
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
