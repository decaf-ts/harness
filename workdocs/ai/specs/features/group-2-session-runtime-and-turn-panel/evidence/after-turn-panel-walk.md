# After — turn panel browser walks (C16, C17, C19, C20)

Date: 2026-12-21. Surface: worktree Angular dev app (`ng serve --port 4210`)
against the built worktree server on an opaque free loopback port,
`PERSISTENCE__ADAPTER=ram`, isolated `HARNESS__HOME`, real `custom` provider
env loaded into the API process only, scratch workspace outside the repo.
Browser driven through Playwright; the real-model turn was sent from the app
composer in a workspace-bound session and ran model `pdm` with two tool calls
(`fs_read hello.txt` and `skill genui`).

## C16 — PASS (live panel rows)

Trigger label: `Completed in 2s`; trigger inner button carried
`aria-expanded="false"` and `aria-controls="dcf-chat-telemetry-1--details"`
before expanding (one chevron).

Panel DOM order:

1. `Injected context` group, count `11`:
   `runtime-context` x6, `AGENTS.md`, `runtime-context` x2,
   `time-context`, `latest-reminder`.
2. `Input` (kind `input`)
3. `Request` (kind `request`)
4. `Thinking` (kind `reasoning`)
5. `Request` (kind `request`)
6. `Thinking` (kind `reasoning`)
7. `Usage` (kind `usage`)

Each non-context row expanded (all started `aria-expanded="false"`) to a body
card with a focusable `PRE` (`data-testid="turn-entry-text"`, scrollable):

- Input header `Input`, body start: `Use the fs_read tool to read hello.txt from the workspace. Think step by step first, then reply with a one-sentence summary of the file.`
- Request header `Request`, body start: `{ "header": { "provider": "custom", "model": "pdm", "system": "You are an AI agent powered by the decaf-ts harness. ...`
- Thinking header `Thinking`, body start: `User asks: read hello.txt with fs_read, think step by step first, then reply with one-sentence summary. ...`
- Request (second step) header `Request`, same JSON body start as step 1.
- Thinking (second step) header `Thinking`, body start: `File has one line: "Walk panel fixture file content." Reply one-sentence summary. ...`
- Usage header `Usage`, body start: `{ "inputTokens": 52209, "outputTokens": 327, "cacheReadTokens": 0, "cacheWriteTokens": 0, "model": "pdm", "provider": "custom" }`

## C17 — PASS (Request body and tool row placement)

- Request row body header `Request`; parsed payload:
  `header.provider: "custom"`, `header.model: "pdm"`,
  `header.tools: 49` schemas (first names `apply_patch`, `ask_user`,
  `bash_persistent`, `compact`, `create_goal`; each with description and
  parameters), body text starts with the JSON above.
- Request snapshot: `model: "pdm"`, `system` length `4193`, `messages: 3`,
  `toolNames: 49`, `truncated: true`, keys
  `messages, model, system, toolNames, truncated`.
- Tool rows inside the panel: `0`.
- Inline assistant message tool group: `Ran 2 tool calls`, expanded to
  `2` `ngx-decaf-chat-tool` rows (`Read hello.txt`, `skill genui`).

## C19 — PASS (entry-less turn)

On the mounted `ngx-decaf-chat-telemetry` component in the walk app, the turn
input was set to a completed turn with `entries: []` through the Angular
dev-mode component handle, then the trigger was clicked:

- Timer label rendered: `Completed in 2s`
- Chevron count inside the trigger: `0`
- `aria-expanded`: attribute absent
- `aria-controls`: attribute absent
- Panel content: not rendered (trigger click is a no-op)

## C20 — PASS (live vs reopened)

- Live panel (recorded before reload):
  label `Completed in 2s`, Injected context count `11` with the 11 injection
  rows listed in C16, entry rows in order
  `Input, Request, Thinking, Request, Thinking, Usage`.
- Reloaded the same session URL (`/workspace/<workspaceId>?sessionId=<id>`),
  opened the panel: label `Completed in 2s`, Injected context count `11` with
  the same 11 injection rows, entry rows in the same order
  `Input, Request, Thinking, Request, Thinking, Usage`.
- Label delta: `0s`.

All processes started for the walk were stopped by PID and the opaque API port
and web port freed. No screenshot or data directory was committed.
