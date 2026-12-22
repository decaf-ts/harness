# Harness settings UI (`src/ui/harness/settings`)

Consumer-side state and components for the settings pages.

## Layout of every settings page

| Component | Owns |
|:--|:--|
| [`harness-settings-card`](./harness-settings-card/README.md) | The card: title, edge-to-edge content, no clipping |
| [`harness-settings-item`](./harness-settings-item/README.md) | One row: label and helper left, control right |
| [`harness-settings-form`](./harness-settings-form/README.md) | The form of a decorated model |
| [`harness-settings-section`](./harness-settings-section/README.md) | One item per field; a titled group for a nested model |
| [`harness-settings-tabs`](./harness-settings-tabs/README.md) | Tabs inside the card |

A settings row is never laid out in `global.scss`, nor with own classes on a page: use the item.

## Files

- `harness-preferences-api.ts` — `HARNESS_PREFERENCES_API` injection token and the
  `HarnessPreferencesApi` contract (`settings`, `updateSettings`, `providerDefault`,
  `setProviderDefault`, `uploadBrandingAsset`, `deleteBrandingAsset`, optional
  `brandingAssetUrl`). The host app binds the token to its REST client (the harness app
  uses `useExisting: HarnessApiClient`).
- `harness-preferences.service.ts` — `HarnessPreferencesService` root singleton
  (`providedIn: "root"`, injected at app boot by `AppComponent`). Signals:
  `general`, `workspace`, `branding`, `defaultProvider`, `logoVersion`, `faviconVersion`, `logoUrl`.
  Methods: `refresh`, `saveGeneral`, `saveWorkspace`, `saveBranding`, `saveDefaultProvider`,
  `uploadBrandingAsset`, `removeBrandingAsset`, `assetUrl`.
  - `saveGeneral` merges fields into the `preferences` group (`GeneralPreferences`). The language is
    applied at once, and the language button of the sidebar writes the same preference; the browser
    keeps a copy only for the first paint of the next start.
  - `saveWorkspace` sends the whole `workspace` group through `PUT /settings`; an invalid
    value rejects from the server so the UI can show the validation message. The stored
    group is normalised with `normalizeWorkspacePreferences`. It includes `turnRailThreshold`
    (**Turn rail after**, default 5): the chat turn marks show once a session has more turns
    than this; 0 always shows them.
  - `saveBranding` sends the branding text fields; stored asset versions are kept by the
    server and the returned document updates the signals.
  - Angular effects drive `document.title` (`branding.appTitle` or `Decaf Harness`) and the
    `<link rel="icon">` (`/branding/favicon?v=<faviconVersion>` while set); a title guard
    re-applies the branding title after route-title writes. The favicon link is removed at
    version 0.
- `harness-branding-asset-row/` — `HarnessBrandingAssetRowComponent`
  (`ngx-decaf-harness-branding-asset-row`) renders the control of one logo/favicon row (the
  settings item draws its label and description): the library `ngx-decaf-file-input` (JSON base64 data URLs), the current
  asset preview (`ngx-decaf-image` at `/branding/<target>?v=<version>`) and a remove button
  shown only while the version is greater than 0. Server validation errors (400/413) render
  inline in the row.

## Gotchas

- The picker takes its size limit from `BRANDING_MAX_BYTES`, the cap the server enforces (512 KB for
  the logo, 256 KB for the favicon). Its `accept` stays a loose `image/*`, so the server checks the
  exact media types and the row shows its 400/413 message. The library field refuses a file without
  a message: the row shows the description of the asset as the error.
- The default provider/model row is a single select whose option values encode
  `[provider, model]` JSON; an unbound or missing default loads as the empty option.
- Do not bind this service's token to a client whose `GET /settings` throws on startup:
  `refresh()` keeps the defaults when the read fails.
