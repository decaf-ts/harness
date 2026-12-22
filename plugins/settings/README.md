# @decaf-ts/harness-settings

General and theme settings of the harness: Settings > General, with the tabs Generals and Theme.

- `GET /general-settings` answers every field; `PUT /general-settings` saves the fields of the body and
  keeps the others. An invalid field answers 400 with a message that starts with it.
- The values are one row, `harness_general_settings`, with no generated route. Until it exists, the
  `preferences` and `branding` groups an earlier version kept in the harness settings are copied to it once.
- On by default. While it is off (`PLUGINS__DISABLED__N=@decaf-ts/harness-settings`) the application uses
  the default values, and both tabs show the switch that turns it on.

## Develop

    npm run build
    npm run lint
