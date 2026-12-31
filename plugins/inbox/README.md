# @decaf-ts/harness-inbox

Attention inbox for the decaf harness. The plugin collects the things a person
needs to notice — questions, approvals, finished or failed runs, and team task
changes — into one durable list, then exposes it through an Inbox page, a rail
badge, and a read/mark-read controller.

## What it does

The inbox is projected from core events rather than written by callers. Each
item starts `unread` with a severity, category, and optional session or
reference id. A person can mark one item read or unread, or mark everything
read; resolving the underlying interaction also marks the matching item read.
Items are retained up to a configurable cap.

## What it contributes

- **Inbox page** at `/inbox` — the unified list with read/unread state.
- **Rail status item** — an Inbox badge whose unread count comes from
  `GET /inbox/badge`.
- **Persisted model** `InboxItem` on the `harness_inbox_items` table.
- **REST surface** — `GET /inbox` (list), `GET /inbox/badge` (badge source),
  `GET /inbox/:id` (one item), `POST /inbox/read-all`,
  `POST /inbox/:id/read`, and `POST /inbox/:id/unread`.
- **Event projection** `InboxProjectionService` — subscribes to
  `session/event` (questions, approvals, cancelled, token-limited or step-limited turns),
  `workflow/run` (run ends and late workflow gates: `workflow/gate-late` becomes a warning
  "Workflow gate waiting" with the block label as body and the run as `refId`, and
  `workflow/run-end` marks that run's open warnings read), and
  `team/task/change`; a conversation deleted for good removes its
  items on `workspace/session-deleted`.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Categories and severity

- Categories: `session`, `interaction`, `workflow`, `task`, `ai`, `plugin`,
  `workspace`, `other`.
- Severity: `info`, `success`, `warning`, `error`.
- Status: `unread`, `read`.

## Configuration

| Variable | Default | Meaning |
|:--|:--|:--|
| `HARNESS_INBOX_MAX_ROWS` | `10000` | Retention cap for persisted inbox rows. Older items are pruned. |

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
PLUGINS__ENABLED__0=@decaf-ts/harness-inbox node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/inbox` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the plugin
unwinds its page, badge, controller, and subscriptions; persisted items remain
on disk for the next enable. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core event bus and a model-capable persistence adapter.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Inbox page is missing** — the plugin is not enabled. Add its package name
  to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **Items never appear** — confirm the core event bus is active and the events
  that feed the inbox (interactions, workflow runs, team tasks) are being
  emitted.
- **Old items disappear** — the retention cap pruned them. Raise
  `HARNESS_INBOX_MAX_ROWS` for a longer history.
