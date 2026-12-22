# DcfHarnessHooksSettingsComponent (`ngx-decaf-harness-hooks-settings`)

Hooks settings section of the settings page: configures the hooks plugin
defaults and sources, trusts project hook files and edits the source list.

## Consumer API

```html
<ngx-decaf-harness-hooks-settings
  [apiBaseUrl]="apiBaseUrl"
  [apiToken]="apiToken"
/>
```

Inputs: `apiBaseUrl` (Harness API base URL), `apiToken` (optional bearer
token), plus the `IDecafComponent` inputs (`className`, `uid`, `locale`,
`refreshing`, `enableDarkMode`).

The component talks to the server through `HooksSettingsTransport`. Provide a
replacement with `provideHooksSettingsTransport(MyTransport)` (token
`HOOKS_SETTINGS_TRANSPORT`); otherwise it builds a `HooksSettingsClient` from
`apiBaseUrl`/`apiToken`.

## Behavior contracts

- On start it reads `GET /plugins` for the hooks plugin status. When the plugin
  is off it shows the saved configuration over the defaults, no source fetch,
  and a note that hook files are checked once hooks are enabled. When enabled it
  loads `GET /hooks/sources` with loading, retry-on-error and empty states.
- Fields: `Enable hooks`, `Default timeout (seconds)`, `Stderr summary
  (characters)`, `Max stop continuations`, `Environment passthrough`, `Project
  directory` and `Plugin root`, plus the sources list.
- Validation uses the shared `validateHooksSettings` table; an invalid field
  shows its inline message and disables `Save`.
- `Add source` opens a scope/dialect/path form and appends the row. `Remove`
  asks `Remove this hook source?` inline before removing the row.
- An untrusted project source shows its command list read only and `Trust this
  file`; trusting posts `POST /hooks/trust` with the shown sha256 and reloads
  the listing (a stale sha256 returns 400 and reloads the row).
- `Save` posts the full configuration to `POST /plugins/@decaf-ts%2Fharness-hooks/config`,
  enables the plugin when it is off and the toggle is on, then reloads the
  sources.

## Gotchas

- Do not regress the plugin-off path: calling `GET /hooks/sources` while the
  plugin is disabled answers 404, so the saved config must come from
  `GET /plugins`.
- Every status badge carries translated text; colour alone is never the status.
- Focus moves after add (path input), removal (Add source) and trust (row
  Remove button).

## Tests

`harness-hooks-settings.component.spec.ts` (component states and flows) and
`../../transport/hooks-settings.client.spec.ts` (HTTP client).
