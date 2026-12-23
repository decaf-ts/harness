# Report of track E: the base of the CLIs

In progress. State at each commit; the next agent starts from "Next step".

## Closed

- C36: `LlmRoutingService.executeWithFallback` throws an error marked `noFallback` at once; `LLM_STREAM_CHANNEL` is
  exported by `src/backend/core/llm/public.ts`. Failing test seen first, then `✓ C36 stops the chain at a marked error`.

## Half done

- `plugins/providers/src/cli/shared/**`: the three models, `CliMcpServer`, `CliVariable`, tables and contracts. Written, type checked, not tested.
- `plugins/providers/src/cli/backend/executable.ts`, `environment.ts`, `processes.ts`: written, type checked, not tested.

## Next step

1. `backend/CliDriver.ts` (door 2 and `CliConfig`, `CliRequest`, `CliChunk`, `CliConversation`), `backend/drivers.ts` (the list, with the label),
   `backend/claude/` (`ClaudeDriver`, `environment`, `status`; `models`, `usage` and `turn` as stubs of 501).
   `CliConfig` has the inherited variables and the ones of the user apart: the driver cleans the first, then adds the second.
2. `backend/CliService.ts` (`harness-cli`), `services/CliModels.ts`, `CliUsage.ts`, `CliConversations.ts`, `CliProfiles.ts`, `CliLlmService.ts`, and
   `http/` with one controller for each track; `cli/index.ts` with `cliBundle`; second entry in `src/index.ts`.
3. Fake `claude` in `tests/integration/server/fixtures/`, unit tests in `plugins/providers/tests/unit/cli/`, `cli-provider.base.test.ts`.
4. `package.json` (SDK as optional peer), `tsconfig.json` (exclude `src/cli/ui`), `AGENTS.md`, `README.md`.

## Baseline (before any change)

- `plugins/providers`: `Tests: 12 failed, 231 passed, 243 total`. All failures are of `providers-service.test.ts`; the ones read are the
  5 s limit of a test, on a machine at load 14. A second run of that file alone gave `8 failed, 37 passed`.
- `tests/unit/core/ai` and `providers-ownership`: `Tests: 34 passed, 34 total`. Typecheck of the plugin: clean.

## Findings for the other tracks

- **The adapter seam of `guide.md` does not work.** `LlmSelector.createProviderService` uses a registered adapter only when the provider has an
  address, and `isConfigured` is false without `baseUrl` or `service`. The contribution has to carry `service: <class>`.
- `~/.local/bin/claude` is the real program, and `cleanEnvironment` of the server tests keeps `PATH`: every test sets `PATH` itself.
