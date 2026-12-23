# @decaf-ts/harness-evals

Evaluation surfaces for the decaf harness. The plugin adds the eval management
page and the prompt-evaluation page used to run suites, inspect results, and
compare prompt variants.

## What it does

An eval runs a frozen dataset through a model or prompt and grades each case. A
prompt evaluation compares variants against the same dataset. This plugin
contributes the screens; the eval engine, dataset storage, grading, and run
limits live in `src/backend/core/eval` and the server eval controller.

## What it contributes

- **Evals page** at `/evals` — run and inspect prompt and dataset evaluations.
- **Prompt evaluation page** at `/evals/prompt` — compare prompt variants against
  a dataset.
- **Nested run views** under `/evals/runs/:runId` — per-run results, gated by the
  same plugin.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. Run caps, time budgets, and grading
limits are enforced by the core eval engine.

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
PLUGINS__ENABLED__0=@decaf-ts/harness-evals node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/evals` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the plugin
removes both pages and their routes; stored suites, datasets, and runs stay in
core. See [plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core eval engine and eval controller.
- A configured LLM provider for a live run.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Evals page is missing** — the plugin is not enabled. Add its package
  name to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **A run is rejected** — the core engine hit an invocation cap or time budget;
  reduce the dataset or split the run.
- **No results appear** — confirm the run actually started and the provider is
  configured.
