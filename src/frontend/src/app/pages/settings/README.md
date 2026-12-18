# SettingsPageComponent (`app-settings-page`)

## What it is

Settings page of the harness client, hosted by `SettingsPageModel` under the routes `settings`
and `settings/:plugin`. It loads the installed plugins from `GET /plugins` through
`HarnessApiClient.plugins()` and shows the plugin selected by the `:plugin` route param as a
placeholder detail card (name, id, version, enabled). The plugin list itself lives in the
shared root-shell sidebar: on the settings routes the menu build handler
(`app/services/settings-menu.ts`) swaps the sidebar items to the installed plugins.

## Behavior

- Route key per plugin is `id` when present, otherwise `name`; sidebar links go to
  `/settings/<key>` and the active entry follows `:plugin`.
- Disabled plugins and plugins with an `error` are marked in the sidebar by icon; both stay
  navigable.
- Bare `settings` shows the select-plugin empty state (no redirect).
- An unknown `:plugin` shows the not-found empty state.
- Loading uses `ngx-decaf-spinner`; load failure shows a `role="alert"` box with a retry button.

## Gotchas

- Library components are imported by class in `imports`; the component itself carries
  `@Dynamic()` and is listed in `SettingsPageModel.ngxProviders` so the engine can render it by
  tag.
- The `:plugin` param is read reactively from `ActivatedRoute.paramMap`, so cached Ionic page
  instances update when the param changes.

## Styling

Every visual rule is a Tailwind utility slot in `theme.ts` (`settingsPageTheme`); no stylesheet
rules, no BEM hooks. Colours come from the library palette with `dark:` counterparts.
