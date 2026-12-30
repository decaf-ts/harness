---
author: claude/neutron-1m
session: 6d096819
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: MCP and LSP server processes receive every variable of the server environment

- Found during: fix of `workdocs/ai/artifacts/BUG-24-12-2026-15-background-jobs-receive-the-environment.md` (child process environment inventory)
- Severity: high (a configured MCP or LSP server process receives the provider keys and `DATABASE_URL` of the server; the model calls its tools)
- Status: open

## Symptom

Every MCP server stdio process and every LSP server stdio process the harness starts receives the
whole environment of the server process, provider keys and database addresses included.

## Cause

1. `@decaf-ts/integrations` 1.8.1, `mcp/transport.cjs:259` (`lib/cjs/mcp/transport.cjs`):
   `env: { ...process.env, ...(this.options.env ?? {}) }`.
2. `@decaf-ts/integrations` 1.8.1, `lsp/connection.cjs:32`:
   `env: { ...process.env, ...(spec.env ?? {}) }` (the provider passes `config.env`).
3. `src/backend/core/tools/McpToolBridge.ts:420-436` builds the manager from
   `HARNESS__MCP__SERVERS` and adds each server as is.
4. `src/backend/core/tools/builtin/lsp.tool.ts:479` registers `LspStdioProvider` per
   `HARNESS__LSP__SERVERS` server with its config. The model calls these servers through the
   `mcp__*` and `lsp` tools, so the process is model-influenced.

## Suggested fix

The first proposed fix (naming every other server variable `undefined` in a map handed to the
integrations spread) does not work for MCP, and is not enough by itself for LSP:

- **MCP:** `@decaf-ts/integrations` `mcp/templates.cjs:70-73` (`resolveStdio`, `lib/cjs/mcp/templates.cjs`)
  filters the configured environment to strings:
  ```js
  for (const [key, value] of Object.entries(config.env ?? {})) {
      const resolved = await resolveField(value, resolver, secrets);
      if (typeof resolved === "string")
          env[key] = resolved;
  }
  ```
  Every `undefined` entry vanishes there, so `mcp/transport.cjs:259` (`env: { ...process.env, ...(this.options.env ?? {}) }`)
  still spreads the server environment and the server keeps the provider keys. It needs a change
  in `@decaf-ts/integrations` (treat a given env as the whole environment, or an option that
  clears it) or a launcher that clears the environment of the spawned server; the harness alone
  cannot clear it through `config.env`.
- **LSP:** `lsp/connection.cjs:32` spreads `spec.env` over `process.env` as well. The passed map
  must be `isolatedEnvironment(childEnvironment(config.env))`: `childEnvironment` supplies the
  shell allowlist (`PATH`, `HOME`, ...) plus the server's configured variables, and
  `isolatedEnvironment` names every other server variable `undefined` so the spread drops it. A
  partial `env` alone would remove `PATH` and `HOME` if the integration treated it as the whole
  environment, and would leak everything else while it still spreads over `process.env`.

In `@decaf-ts/integrations`, treating a given environment as the whole environment (same owner
decision as `TICKET-25-12-2026-02-integrations-createcommandspec-should-tr.md`) also closes LSP
and lets MCP receive a full environment without the `undefined` entries being dropped. Test with a
configured stdio MCP server and a configured stdio LSP server that print their `process.env`, a
fake provider key and `DATABASE_URL` in the server environment, and an `mcp__*` tool call plus an
`lsp` call; neither fake variable may appear, and `PATH`/`HOME` must.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**
