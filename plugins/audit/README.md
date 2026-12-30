# @decaf-ts/harness-audit

Append-only activity trail for the decaf harness. The plugin records meaningful
core events as durable audit rows, then exposes them through an Audit page, a
rail badge, and a read-only REST controller.

## What it does

Every recorded row answers "who did what, to which object, and when". Rows are
written once by the projection service and are never updated or deleted by the
plugin, so the trail stays append-only. The plugin listens to the shared event
bus and derives entries from session turns, interactions, workflow runs, team
task changes, plugin catalog changes, workspace registry changes, AI fallbacks,
permission presets, skill changes, system-prompt changes, goal changes, and
project and budget changes (`change/recorded`, category `change`, action
`<subject>/<action>`, details with the field names of `before` and `after` and
never their values).

## What it contributes

- **Audit page** at `/audit` — a filterable view of the trail, newest first.
- **Rail status item** — an Audit badge whose count comes from
  `GET /audit/count` (`total`), with a per-category breakdown.
- **Persisted model** `AuditEntry` on the `harness_audit_entries` table, with
  category, action, summary, actor, session, reference, severity, and bounded
  detail fields.
- **REST surface** — `GET /audit` (list), `GET /audit/count` (badge source),
  and `GET /audit/:id` (one entry), mounted only while the plugin is enabled.
- **Event projection** `AuditProjectionService` — subscribes to the core
  channels and writes rows with a bounded error label, never raw error text.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

| Variable | Default | Meaning |
|:--|:--|:--|
| `HARNESS_AUDIT_MAX_ROWS` | `10000` | Retention cap for persisted audit rows. Older entries are pruned; the newest rows are kept. |

The plugin reads no other configuration.

## Enable and disable

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest. Build it, then allowlist it at boot:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-audit node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/audit` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the plugin
unwinds its page, badge, controller, and subscriptions; persisted audit rows
remain on disk for the next enable. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core event bus and a model-capable persistence adapter.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Audit page is missing** — the plugin is not enabled. Add its package name
  to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **`GET /audit` answers 404** — the plugin is disabled; the controller unmounts
  with it.
- **Older rows disappear** — the retention cap pruned them. Raise
  `HARNESS_AUDIT_MAX_ROWS` if you need a longer trail.
