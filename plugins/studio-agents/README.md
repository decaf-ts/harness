# @decaf-ts/harness-studio-agents

Studio agent surfaces for the decaf harness. The plugin adds the agent library,
the agent editor tab, the orchestrator-to-child hierarchy builder, and the live
team-run page.

## What it does

Studio agents are authored personas that sessions and workflows can run. This
plugin contributes the screens used to author and inspect them, including the
visual hierarchy a person builds to show how an orchestrator delegates to child
agents. Agent profiles and their persistence live in harness core.

## What it contributes

- **Agents page** at `/studio/agents` — the agent library and editor for
  studio-authored personas.
- **Agent inspector tab** — inspect and edit the selected agent definition from
  a session or studio context (`scope: ["agent"]`).
- **Hierarchy page** at `/studio/hierarchy` — create and edit the
  orchestrator-to-child agent tree, its instructions, and its depth.
- **Team run page** at `/studio/team-run` — run the orchestrator and watch live
  delegations and streamed conversations.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. Agent profiles, hierarchy links, and
depth limits are stored and enforced by the core agent/studio services. A team
run needs a configured LLM provider.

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
PLUGINS__ENABLED__0=@decaf-ts/harness-studio-agents node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/studio-agents` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the plugin
removes its pages and inspector tab; authored agent profiles stay in core. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core agent-profile and agent-loop services.
- A configured LLM provider for a live team run.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Studio Agents page is missing** — the plugin is not enabled. Add its
  package name to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **A team run does not start** — no provider is configured, or the selected
  orchestrator has no runnable child tree.
- **The hierarchy looks flat** — depth is read from the persisted agent links;
  re-save the hierarchy after changing parent/child relations.
