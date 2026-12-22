# @decaf-ts/harness-webhook

Signed GitHub webhook ingress for the decaf harness. A verified delivery can
start a root session through a trusted rule registered on the
`harness-webhooks` service.

## Route

`POST /webhooks/github/<path>` accepts the raw JSON body and requires one
`X-Hub-Signature-256` header matching the HMAC-SHA256 of the exact request
bytes using the secret from the configured environment variable. The signature
is verified before the body is parsed. Statuses: `202` accepted, `400` missing
`X-GitHub-Delivery`/`X-GitHub-Event` or a non-object body, `401` missing or
wrong signature, `404` webhook disabled or another path, `413` over
`maxBodyBytes`, `415` not `application/json`, `503` secret environment variable
unset. The delivery id and status are logged; the secret, signature and body
are never logged.

## Tunnel warning

A tunnel (ngrok, Cloudflare Tunnel, ...) makes every forwarded request look
local, which defeats the 403 local-only rules and - with no auth token
configured - opens the whole API. Forward only `/webhooks/github/<segment>`,
set `HARNESS__AUTH__TOKEN`, and send a `Host` header the server accepts.

## Settings

Configure **Settings > Webhooks** (or the plugin config route): `Enable GitHub
webhook`, `Source id`, `Path` (`/webhooks/github/<segment>`), `Secret
environment variable` (the secret value itself is never shown or stored) and
`Max body (bytes)` (1 024-26 214 400). Registered rule ids are listed read
only.

## Develop

    npm run build
    npm run lint
