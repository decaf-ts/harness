# @decaf-ts/harness-runners

Agent-runner surface for the decaf harness. The plugin adds the Runners page and
the runner descriptors that let a person see and select how agent turns are
executed.

## What it does

A runner is an execution backend for a turn. The harness always has the
in-process native runner; external CLI runners delegate a turn to a local tool.
This plugin contributes the screen and the runner catalog entries. Selecting and
using a runner is handled by the core agent loop and runner service.

## What it contributes

- **Runners page** at `/runners` — select and configure an agent execution
  runner.
- **Agent-runner descriptors**:
  - `native` — executes turns in-process through the harness LLM seam; supports
    LLM, tools, and streaming.
  - `opencode` — delegates turns to a local `opencode` CLI session; supports
    CLI, tools, streaming, and resume.
  - `claude-code` — delegates turns to a local Claude Code CLI session.
  - `codex` — delegates turns to a local Codex CLI session.

A runner listed here is still reported unhealthy by the host when its CLI is not
installed. The live `GET /plugins/:id/detail` catalogue lists the exact
contribution ids this package registers at runtime; this README covers intent
and usage.

## Configuration

The plugin reads no environment variables. A runner is selectable when its
underlying CLI is installed and on `PATH`; the native runner needs no external
tool.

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
PLUGINS__ENABLED__0=@decaf-ts/harness-runners node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/runners` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the plugin
removes the page and runner descriptors; sessions keep running on the runner
already selected in core. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core agent loop and runner service.
- For an external runner, its CLI installed and authenticated on the host.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Runners page is missing** — the plugin is not enabled. Add its package
  name to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **A runner is listed but unusable** — its CLI is not installed or not on
  `PATH`. Install it, or select the native runner.
