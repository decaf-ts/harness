# `@decaf-ts/harness-cli` — the `harness` command line

Decaf-native CLI for `@decaf-ts/harness`. The command tree is registered
through the `@decaf-ts/cli` module contract (`src/cli-module.ts` default-exports
a Commander `Command`) and the implementation lives in the harness package at
`src/cli/**` so it compiles with the rest of the harness and keeps decaf
decorator metadata.

## Build and run

```bash
npm run build            # harness build compiles src/cli and src/bin
node bin/harness.cjs --help
npx harness --help       # via the package `bin` once installed
```

## Commands

| Command | Purpose |
|:--|:--|
| `harness serve` | boot the backend API + SSE server (`base` profile) |
| `harness web` | boot the backend plus the web/SSE surface (`web` profile) |
| `harness run [prompt...]` | one headless agent turn, then exit; reads stdin when no prompt is given |
| `harness session list` | list persisted sessions, newest first |
| `harness session show <id>` | print one session's durable event log |
| `harness session resume <id> [prompt...]` | run another turn in an existing session |
| `harness model list` | list LLM providers and their models |
| `harness skills list` | list the merged skill catalog |
| `harness plugin list` | list discovered plugins and their state |
| `harness config show` / `harness config get <path>` | inspect resolved configuration with secrets redacted |

Common options:

- `--persistence fs|ram` and `--data-dir <path>` select the session-log store.
- `--provider <id>` / `--model <id>` select the LLM at runtime.
- `--json` emits machine-readable output for the inspection and run commands.
- `--no-stream` buffers assistant text for `run` / `session resume`.

## Headless smoke

```bash
HARNESS__LLM__PROVIDER=mock npx harness run "summarize the workspace" --json
npx harness session list --json
npx harness run --session <id> -p mock "follow up" --json
```

`run` uses the `base` profile: it boots a runtime, runs one turn through the
durable session log and the agent loop, prints the bounded result, and exits
without opening a port.

## Decaf CLI registration

`src/cli-module.ts` is the discoverable decaf CLI module; the `decaf` command
can mount it as `decaf harness ...`. The package `bin` (`bin/harness.cjs`)
launches the same tree as the standalone `harness` executable.
