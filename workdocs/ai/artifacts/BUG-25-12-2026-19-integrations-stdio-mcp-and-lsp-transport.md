---
author: claude/neutron-1m
session: bf358909
date: 2026-12-25
---

# BUG: integrations stdio MCP and LSP transports kill only the direct child

Found on 2026-12-25 while checking the Stop round two process-tree finding:
`src/backend/core/tools/builtin/shell.tool.ts`, `pty`, jobs, hooks and MCP servers.

## What happens

Installed `@decaf-ts/integrations` starts MCP stdio servers and LSP servers with
`spawn(command, args, { cwd, env, stdio })` without `detached: true`, and closes them with
`child.kill("SIGTERM")` / `child.kill("SIGKILL")` (no process group):

- `node_modules/@decaf-ts/integrations/lib/esm/mcp/transport.js:252` starts the server;
  `:332` and `:342` kill only the direct child.
- `node_modules/@decaf-ts/integrations/lib/esm/lsp/connection.js:27` spawns the server;
  `:99` and `:106` kill only the direct child.

A server that starts child processes leaves them running after the server is stopped or the
connection is closed. The same defect was fixed in our `shell` tool (process group,
`SIGTERM` then `SIGKILL` after grace, `taskkill /T /F` on Windows). `pty`, jobs and hooks
already use the packaged group-aware launchers (`pty/session`, `jobs/command`,
`process/ProcessManager`).

## Starting point

Fix the packaged stdio transports like `subprocess-local/src/spawn.ts`: spawn with
`detached: process.platform !== "win32"`, signal the group (`process.kill(-pid, signal)`),
escalate after a grace period, and use `taskkill /PID <pid> /T /F` on Windows. The harness
`McpToolBridge` only builds configs and calls `defaultTransportFactory`; `LspStdioProvider`
constructs the packaged connection directly.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
