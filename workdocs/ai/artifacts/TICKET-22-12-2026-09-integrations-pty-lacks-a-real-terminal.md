---
author: claude/neutron-1m
session: 495706334736
date: 2026-12-22
---

# TICKET: `@decaf-ts/integrations` pty lacks a real terminal and live output

Found on 2026-12-22 while implementing the SERVER lane of the `terminal-parity` spec
(`workdocs/ai/specs/.history/terminal-parity/plan.md`, Landing "What `@decaf-ts/integrations`
lacks").

## What is missing

Installed `@decaf-ts/integrations` 1.8.1, `pty`:

- a backend that opens a real terminal (its local shell backend uses pipes, so programs see
  `not a tty`, `TERM=dumb` and no job control);
- a way to receive output and exit as they happen (`PtyBackendSession` exposes only
  request/response `write`/`send`/`read`/`screen`/`signal`/`resize`/`status`/`close`);
- the raw output kept for a replay independent of the rendered screen;
- a `resize` that reaches the process terminal (the packaged backend resizes only its emulator);
- `TERM`, a login shell and shell arguments in the spawned environment;
- parity tools for the model over a real terminal.

## What stands in its place

`plugins/terminal/src/backend/pty/NodePtyBackend.ts` implements the `PtyBackend` seam over the
optional `node-pty` peer (`^1.1.0`) and gives the plugin live output/exit events, a bounded raw
transcript, a process resize, `TERM=xterm-256color`/`COLORTERM=truecolor`, login-shell defaults
and shell arguments. The plugin's live terminal routes (`/terminal/live/:client`), the eight
agent tools and the settings service consume it through `PtySessionService`.

The core `pty` tool in `src/core/tools/builtin/pty.tool.ts` keeps running over the packaged pipes
until the package ships a real terminal.

## Starting point

Extend `@decaf-ts/integrations` `pty` with a configurable backend lifecycle (output/exit
callbacks, raw transcript bound, real resize, spawn environment/shell override), then reduce
`NodePtyBackend` to a thin registration of that backend or delete it. Re-run
`tests/integration/terminal/terminal-live.test.ts` and `tests/integration/terminal/pty-tool.test.ts`
after the swap.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**
