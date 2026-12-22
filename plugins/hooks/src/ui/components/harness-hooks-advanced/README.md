# DcfHarnessHooksAdvancedComponent (`ngx-decaf-harness-hooks-advanced`)

The "Advanced" group of Settings > Hooks: master switch, hook defaults and the
configured source files. Emits `changed` after a save or a trust.

## Behavior contracts

- Plugin off: the deployment's configuration from `GET /plugins` over the
  defaults, no source fetch (`GET /hooks/sources` answers 404 then). The saved
  settings are read only while the plugin is on.
- An invalid field shows its message and disables `Save`.
- An untrusted project source shows its commands and `Trust this file`, which
  posts the shown sha256.
- `Save` turns the plugin on when it is off, then posts to `POST /hooks/settings`.
