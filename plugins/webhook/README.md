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

## Workflow rule

While the plugin is on and the server owns `harness-workflow-triggers`, the
plugin registers the rule `workflow-triggers` (kind `github`). Each signed
delivery except `ping` becomes one workflow event, id
`github:<source>:<deliveryId>`, with `data.event`, `data.action`,
`data.repository`, `data.branch` and the bounded facts under `data.github`
(`event`, `action`, `repository`, `branch`, `sender`, `title`, `body` up to
4,000 characters, `url`, `number`; other texts up to 300 characters; a field
that is not a text or a number is left out). The rule awaits the trigger owner
and answers `null`: it creates no session and waits for no run.

The plugin registers a note for the `github` triggers: while its entry is off
the trigger says "The GitHub entry is turned off". With the plugin off, the
trigger owner says "The webhook plugin is turned off".

## Tunnel warning

A tunnel (ngrok, Cloudflare Tunnel, ...) makes every forwarded request look
local, which defeats the 403 local-only rules and - with no auth token
configured - opens the whole API. Forward only `/webhooks/github/<segment>`,
set `HARNESS__AUTH__TOKEN`, and send a `Host` header the server accepts.

## Settings

Configure them in **Settings > Git**, tab **GitHub webhooks** (pt "Webhooks do
GitHub"; the old address `/settings/webhooks` opens it): `Enable GitHub
webhook`, `Source id`, `Path` (`/webhooks/github/<segment>`), `Secret
environment variable` (the secret value itself is never shown or stored) and
`Max body (bytes)` (1 024-26 214 400). Registered rule ids are listed read
only.

With the webhook plugin off the tab shows only its switch; the route itself
still reads and saves.

A save goes to `POST /webhooks/settings`, applies without a restart and is kept
in the harness persistence (`harness_webhook_settings`, one row, no generated
route). The plugin configuration is only the initial value while no row exists.

## Model tools and the local-user boundary

The manifest marks this plugin `localUserOnly: true`. The model-facing
`harness_plugins` tool refuses `enable`, `disable`, `install`, `update`,
`remove` and `update_config` for it with a 403 `PluginLocalOnlyError`, and
non-local peers get 403 from its settings and config routes. The configured
secret is read from the named environment variable at request time and is never
stored or returned; the environment variable name itself is not a secret.

Because the model may still have an unsandboxed shell as the same OS user, the
following stay open and are not closable by this plugin:

- direct file writes by that shell to the harness plugin config store under
  `HARNESS__HOME` or to the settings row under the persistence root (file
  adapter); `fs_write` is workspace-confined, an unsandboxed shell is not;
- loopback HTTP calls from that shell to the plugin config, enable/disable and
  settings routes when the server has no `HARNESS__AUTH__TOKEN` configured,
  because the peer-address check cannot distinguish the model's shell from the
  owner's browser.

Set `HARNESS__AUTH__TOKEN` and run the model shell inside a sandbox to close
those paths.

## Develop

    npm run build
    npm run lint
