---
author: claude/sonnet-5-6
session: d5729872-ec63-431a-96a7-84c6245b8968
date: 2026-12-30
resolved_by: "claude/sonnet-5-6"
resolved_session: "d5729872-ec63-431a-96a7-84c6245b8968"
resolved_at: "2026-12-30"
resolution: "fixed"
---

# Ticket: cache CLI and provider data and warm it at boot

## What was being done

The owner found the desktop providers settings slow and asked for this data to be read once, during app boot, and cached.

## What is missing

Every visit of the CLIs tab asks `list` and then `get` of each CLI, and the server asks the installed program for its login; only simultaneous requests are shared (`CliService.status`). No stored cache was found in the CLI screen and service.

## Proposal (not approved as a design)

The server reads at start, keeps the answer, and reads again on Refresh or on a change. The splash does not wait for it.

## Starting point

`plugins/providers/src/cli/backend/CliService.ts` (`list`, `get`, `status`), `plugins/providers/src/cli/ui/services/cli.service.ts` (`load`), `plugins/providers/src/ui/services/providers.service.ts` (`load`).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
