# DcfHarnessHooksAdvancedComponent (`ngx-decaf-harness-hooks-advanced`)

The second tab of Settings > Hooks, in a settings card: master switch, hook defaults and the
configured source files. A save or a trust reloads the list of the first tab, through `HooksSectionHandler`.

## Behavior contracts

- Both tabs stay mounted. "Turn hooks on" of the list calls `turnedOn()`, which moves the switch and keeps what was
  typed: without it, the next `Save` would turn the hooks off again.
- Plugin off: the deployment's configuration from `GET /plugins` over the
  defaults, no source fetch (`GET /hooks/sources` answers 404 then). The saved
  settings are read only while the plugin is on.
- An invalid field shows its message and disables `Save`.
- An untrusted project source shows its commands and `Trust this file`, which
  posts the shown sha256.
- Project directory and plugin root use the shared folder field (`ngx-decaf-harness-folder-field`);
  the hook file path of the add form uses it with `kind="file"` (chooser button, no tree). What
  the person types (`~`, `<workspace>`, a relative folder) stays as typed; a chosen path is
  absolute.
- `Save` turns the plugin on when it is off, then posts to `POST /hooks/settings`.
