# AGENTS.md — `harness/apps/cli`

The decaf-native CLI app for `@decaf-ts/harness`, mirroring the upstream
`apps/cli` surface. It is a thin app: the command implementation lives in the
harness package at `src/cli/**`, and this app owns the decaf CLI module contract
and the user-facing app docs.

- `src/cli-module.ts` — default export returning the `harness` Commander tree;
  auto-discoverable by the `decaf` CLI (`@decaf-ts/cli` `CLI_FILE_NAME`).
- `src/index.ts` — re-exports the harness CLI API (`createHarnessCli`,
  `runCli`, command factories, `executeRun`).
- `bin/harness.cjs` — standalone launcher for the built harness CLI.

Rules:

- Never parse argv outside Commander; register commands as Commander
  `Command` objects.
- Keep the command surface decaf: `serve`, `web`, `run`, `session`, `model`,
  `skills`, `plugin`, `config`.
- Secrets stay redacted in `config`; never print API keys or tokens.
- `run`/`session`/`skills`/`plugin`/`model`/`config` must not open a port; only
  `serve`/`web` listen.
