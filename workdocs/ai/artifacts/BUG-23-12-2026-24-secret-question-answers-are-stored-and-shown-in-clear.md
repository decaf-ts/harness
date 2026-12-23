# BUG: the answer to a secret question is stored and shown in clear

- Date: 23-12-2026
- Found during: review of the agent questions in the chat (commit `aae3b562`)
- Status: open, read in the code, not reproduced in a running server

## Symptom

`ask_user_question` accepts `secret: true`, and the contract says the answer "must not be echoed back"
(`plugins/terminal/src/shared/interactions.ts:34`). The field hides what is typed, but the value is then kept and shown as
plain text.

## Where the value goes

No code of the terminal services or tools reads `secret`; only the type and the tool schema name it.

1. `plugins/terminal/src/backend/services/TerminalInteractionService.ts:372` puts the answer in the row and `:390` saves it.
2. `recordSettlement` (`:511`) appends `terminal/answer` to the session log with the snapshot of the row, which carries
   `answer` (`:82`).
3. `plugins/terminal/src/backend/tools/ask-user-question.tool.ts:238` returns all the answers as the text of the tool
   result, and again in `meta` (`:239`).
4. `src/backend/core/tools/ToolRegistry.ts:679` appends that result to the session log as `tool/result`.
5. The chat draws it: `src/frontend/src/app/transport/harness-event-mapping.ts:203` takes the content, and the opened tool
   card prints it (`plugins/chat/src/ui/components/tool/tool.component.html:103`). It is there again after a reload.

The core tool `ask_user` has the same shape: it accepts `secret`, saves and records the answer
(`src/backend/core/interaction/InteractionService.ts`, `submit` at `:258`) and returns it as text
(`src/backend/core/interaction/tools.ts`).

## Where to start

Decide first what the model receives: the value goes to the provider as a tool result today, and any later request
sends it again. Then keep the value out of the row, of `terminal/answer` and of `tool/result`, with a mark in its place,
for both tools. Hiding it only in the tool card is not enough. Sessions already stored keep old values.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
