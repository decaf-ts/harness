---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
---

# Bug: every conversation gets the instructions of the folder where the server started

- **Date**: 2026-12-26
- **Severity**: high, to confirm with a live conversation
- **Found while**: planning the session info (`TICKET-26-12-2026-05`), by reading the code

## Symptom

The server reads `AGENTS.md` and `CLAUDE.md` once, from the folder where it was started, and gives that text to every conversation. A conversation in the workspace of another project gets the rules of the wrong project and not its own.

## Where

`src/backend/core/context/instructions.ts` (`InstructionContextLoader`) and its wiring in `src/backend/core/context/wiring.ts`.

## Proposed fix

Load them for the folder of each conversation, as the command line agents of the market do. It changes what every model receives, so it is a task of its own. The box of the session info shows, until then, the files that really entered.

## Reproduce

Start the server in one project, open a conversation in the workspace of another project that has an `AGENTS.md` of its own, and ask what its instructions say.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
