# Harness settings UI (`plugins/core/src/ui/preferences`)

Consumer-side state and components for the settings pages.

The card, item, form, section, tabs and page of the settings are in `plugins/core/src/ui/components/settings`
(`@decaf-ts/harness-core/ui`), and other plugins import them from there. The item is one row with
label and helper left and control right. A settings row is never laid out in `global.scss`, nor with own
classes on a page: use the item.

## Files

- `harness-preferences-api.ts` — `HARNESS_PREFERENCES_API` injection token and the
  `HarnessPreferencesApi` contract (`settings`, `generalSettings`, `saveGeneralSettings`, `workspaceSettings`, `saveWorkspaceSettings`, `providerDefault`,
  `setProviderDefault`, `uploadBrandingAsset`, `deleteBrandingAsset`, optional
  `brandingAssetUrl`). The host app binds the token to its REST client (the harness app
  uses `useExisting: HarnessApiClient`).
- `harness-preferences.service.ts` — `HarnessPreferencesService` root singleton
  (`providedIn: "root"`, injected at app boot by `AppComponent`). Signals:
  `general`, `workspace`, `branding`, `defaultProvider`, `logoVersion`, `faviconVersion`, `logoUrl`.
  Methods: `refresh`, `saveGeneral`, `saveWorkspace`, `saveDefaultProvider`,
  `uploadBrandingAsset`, `removeBrandingAsset`, `assetUrl`.
  - `general` holds the values of the core plugin the core screens read (`HarnessGeneralValues`), and
    the `generalDefaults` of the API until it answers. `saveGeneral` sends only the given fields. The language is
    applied at once, and the language button of the sidebar writes the same preference; the browser
    keeps a copy only for the first paint of the next start.
  - `workspace` holds the values of the workspaces plugin the core screens read (`HarnessWorkspaceValues`), and the
    `workspaceDefaults` of the API until it answers. `saveWorkspace` sends only the given fields; an invalid value
    rejects from the server so the UI can show the validation message.
  - `branding` joins the branding texts of `general` and the asset versions of `GET /settings`.
  - Angular effects drive `document.title` (`branding.appTitle` or `Decaf Harness`) and the
    `<link rel="icon">` (`/branding/favicon?v=<faviconVersion>` while set); a title guard
    re-applies the branding title after route-title writes. The favicon link is removed at
    version 0.

## Gotchas

- The default provider/model row is a single select whose option values encode
  `[provider, model]` JSON; an unbound or missing default loads as the empty option.
- Do not bind this service's token to a client whose `GET /settings` throws on startup:
  `refresh()` keeps the defaults when the read fails.
