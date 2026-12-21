# Harness settings UI (`src/ui/harness/settings`)

Consumer-side state and components for the Workspace and Branding settings pages.

## Files

- `harness-preferences-api.ts` — `HARNESS_PREFERENCES_API` injection token and the
  `HarnessPreferencesApi` contract (`settings`, `updateSettings`, `providerDefault`,
  `setProviderDefault`, `uploadBrandingAsset`, `deleteBrandingAsset`, optional
  `brandingAssetUrl`). The host app binds the token to its REST client (the harness app
  uses `useExisting: HarnessApiClient`).
- `harness-preferences.service.ts` — `HarnessPreferencesService` root singleton
  (`providedIn: "root"`, injected at app boot by `AppComponent`). Signals:
  `workspace`, `branding`, `defaultProvider`, `logoVersion`, `faviconVersion`, `logoUrl`.
  Methods: `refresh`, `saveWorkspace`, `saveBranding`, `saveDefaultProvider`,
  `uploadBrandingAsset`, `removeBrandingAsset`, `assetUrl`.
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
  (`ngx-decaf-harness-branding-asset-row`) renders one logo/favicon upload row: label,
  description, the library `ngx-decaf-file-upload` (JSON base64 data URLs), the current
  asset preview (`ngx-decaf-image` at `/branding/<target>?v=<version>`) and a remove button
  shown only while the version is greater than 0. Server validation errors (400/413) render
  inline in the row.

## Gotchas

- The library upload picker uses a loose `image/*` accept and a 2 MB picker cap so the
  server enforces the exact 512 KB / 256 KB caps and media types and the row can display the
  server's 400/413 message.
- The default provider/model row is a single select whose option values encode
  `[provider, model]` JSON; an unbound or missing default loads as the empty option.
- Do not bind this service's token to a client whose `GET /settings` throws on startup:
  `refresh()` keeps the defaults when the read fails.
