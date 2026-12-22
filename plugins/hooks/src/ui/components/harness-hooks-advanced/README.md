# DcfHarnessHooksAdvancedComponent (`ngx-decaf-harness-hooks-advanced`)

The "Advanced" group of Settings > Hooks: master switch, hook defaults and the
configured source files. Emits `changed` after a save or a trust.

## Behavior contracts

- Plugin off: the saved configuration from `GET /plugins` over the defaults, no
  source fetch (`GET /hooks/sources` answers 404 then).
- An invalid field shows its message and disables `Save`.
- An untrusted project source shows its commands and `Trust this file`, which
  posts the shown sha256.
- `Save` posts to `POST /plugins/@decaf-ts%2Fharness-hooks/config` and enables
  the plugin when the switch is on.
