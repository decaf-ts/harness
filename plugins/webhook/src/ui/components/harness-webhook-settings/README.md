# DcfHarnessWebhookSettingsComponent (`ngx-decaf-harness-webhook-settings`)

Webhooks settings section of the settings page: configures the GitHub webhook
plugin and lists the registered rule ids read-only.

## Consumer API

```html
<ngx-decaf-harness-webhook-settings
  [apiBaseUrl]="apiBaseUrl"
  [apiToken]="apiToken"
/>
```

Inputs: `apiBaseUrl` (Harness API base URL), `apiToken` (optional bearer
token), plus the `IDecafComponent` inputs (`className`, `uid`, `locale`,
`refreshing`, `enableDarkMode`).

The component talks to the server through `WebhookSettingsTransport`. Provide
a replacement with `provideWebhookSettingsTransport(MyTransport)` (token
`WEBHOOK_SETTINGS_TRANSPORT`); otherwise it builds a `WebhookSettingsClient`
from `apiBaseUrl`/`apiToken`.

## Behavior contracts

- On start it reads `GET /plugins` for the webhook plugin status. When the
  plugin is off it shows the saved configuration over the defaults, no
  `/webhooks/settings` fetch, and a note that the route answers only once the
  plugin is on. When enabled it loads `GET /webhooks/settings`.
- Fields: `Enable GitHub webhook` (default off), `Source id` (`primary`),
  `Path` (`/webhooks/github/primary`), `Secret environment variable`
  (`HARNESS_GITHUB_WEBHOOK_SECRET`) and `Max body (bytes)` (`1048576`,
  range `1024`-`26214400`), plus the registered rule ids read-only.
- The secret value itself is never shown, stored or sent: only the name of the
  environment variable is configured.
- Validation uses the shared `validateWebhookSettings` table; an invalid path
  or max body shows its inline message and disables `Save`.
- `Save` posts the full configuration to
  `POST /plugins/@decaf-ts%2Fharness-webhook/config`, enables the plugin when
  it is off and the toggle is on, then reloads the settings.

## Tests

`harness-webhook-settings.component.spec.ts` (fields, validation, off state)
and `../../transport/webhook-settings.client.spec.ts` (HTTP client).
