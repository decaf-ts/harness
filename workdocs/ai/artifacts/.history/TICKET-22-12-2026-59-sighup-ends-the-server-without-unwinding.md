---
author: claude/sonnet-5.6
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: feature - `harness web` handles SIGHUP like SIGTERM

Found by review, outside the shutdown fix.

`src/cli/commands/serve.ts` and `bin/server.cjs` handle SIGINT and SIGTERM only. On SIGHUP (closed
terminal) the process dies at once: no plugin unwinds and a running background job survives. PTYs,
agent terminals and the browser plugin's Chrome left no process behind.

## Expected

SIGHUP closes the server the same way, and no job stays running.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change.
