# @decaf-ts/harness-board-jira

Jira intake for the decaf harness board. The plugin adds a Jira board source and
registers the server-side provider that pulls Jira issues into board tasks.

## What it does

With the board enabled, this plugin contributes a **Jira** source chip. Pulling
from it searches Jira through `@decaf-ts/integrations/io/jira` and normalizes each
issue into a board task (external id, title, description, status, priority,
assignee). Jira description fields are flattened from Atlassian Document Format
to plain text. Disabling the plugin removes only the Jira intake; the local board
and the GitHub source are untouched.

## What it contributes

- **Board source** `jira` — a catalog entry for the board toolbar.
- **Server provider** `JiraBoardSourceProvider` — registered with the core
  board-source registry and disposed with the plugin.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

An unscoped pull uses the `io.jira` environment slice (the same settings as the
Jira integration). A project- or workspace-scoped pull uses the effective
integration binding instead:

| Scoped field | Meaning |
|:--|:--|
| `baseUrl` / `siteUrl` | Jira site. Must be `https` and must not target loopback, private, link-local, or cloud-metadata hosts. |
| `username` | Jira account for the token. |
| `jql` | Explicit JQL query. |
| `projectKey` / `projectKeys` | Project keys used to derive a `project = …` clause. Keys are validated and escaped. |
| `maxResults` | Maximum issues; capped at 100. |
| `timeout` | Request timeout. |

The token comes from `scope.credential.binding.secretRef` (`secretRef:NAME` or
`${credential:NAME}`) and is resolved from the environment. Only
provider-namespaced names are accepted: `JIRA_*`, `ATLASSIAN_*`, or
`HARNESS_JIRA_*`. The secret is never returned or logged.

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
PLUGINS__ENABLED__0=@decaf-ts/harness-board-jira node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/board-jira` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- The `@decaf-ts/harness-board` plugin enabled so the board and its source
  registry exist.
- A Jira token in the environment, under an accepted prefix, referenced by the
  integration binding for a scoped pull.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **No Jira chip on the board** — this plugin is not enabled, or the board plugin
  itself is disabled.
- **A pull fails** — the integration binding is missing/disabled, the base URL is
  rejected by the SSRF policy, or the secret reference is outside the permitted
  namespace.
- **No issues returned** — check the JQL/project keys and the token account's
  visibility.
