---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# BUG: gen-ui action loop posts to the web origin and fails with 404

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## Symptom

Clicking a gen-ui button or choice in the workspace chat shows "Action could not be sent", and the
failed-action box repeats under every gen-ui block of the message *(live)*. The request is
`POST /genui/actions` against the web origin, answered `404 Cannot POST /genui/actions` *(live)*.

## Evidence

- `src/ui/gen-ui/genui.config.ts:35` - default `actionUrl: '/genui/actions'` (relative, so it
  resolves against the Angular dev/web origin, not the API).
- `src/ui/gen-ui/genui-action.service.ts:92` - `this.http.post(this.config.actionUrl, ...)`.
- `grep -rln "GenuiConfig\|GENUI_CONFIG\|provideGenui" src/frontend/src` returns nothing: the app
  provides no gen-ui config, so the default is used.
- The chat renders gen-ui through `ngx-decaf-genui-fence` / `ngx-decaf-genui-block`
  (`src/ui/agent/components/chat-message/chat-message.component.html:109`, `:185`). Note: today
  those come from the stale library copy (`BUG-21-12-2026-02`);
  fix both together.
- The repeated failure box under every block (one failure state shared by all blocks of a
  message) is *(live)* and not traced in code yet.

## Suggested fix

Frontend. Provide the gen-ui config in the app bootstrap with `actionUrl` built from the API origin
the app already uses for `HarnessApiClient` (`src/frontend/src/app/services/harness-api.client.ts`).
Scope the failure state to the block that sent the action. Proof: click a choice in a real-model
gen-ui block, the request goes to the API origin and returns 2xx, and the turn continues.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
