# Settings2PageComponent (`app-settings2-page`)

## What it is

Second settings page of the harness client, hosted by `Settings2PageModel` under the routes
`settings2` and `settings2/:plugin`. It reads the contribution catalog
(`GET /plugins/ui-contributions`), selects the settings panels of the `:plugin` route param
(`panel.id === '<pluginId>.settings'`), resolves each panel's class from the plugin UI module
(`/plugins/:id/ui/index.js`) or the static fallback registry, instantiates it as a decaf model and
renders it with `ngx-decaf-renderer` inside a card titled by the panel title.

## State

- `loading` while the catalog or a panel module is loading.
- `failed` shows the error text and a retry button (`handleRetry`).
- Bare `settings2` shows the select-plugin empty state.
- An installed plugin without a settings panel shows "no settings"; an unknown id shows
  "plugin not found".

## Persistence

The files plugin values are fetched through `GET /files/settings` and passed to the model
constructor. The app has no decaf db adapter, so the crud form cannot load or persist through a
repository; rendering the loaded values works, saving does not.

## Shell position

The page model fills the shell `main` position (`Settings2PageModel.main`).
