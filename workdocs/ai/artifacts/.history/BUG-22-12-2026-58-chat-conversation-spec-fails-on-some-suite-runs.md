---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG-22-12-2026-58: chat-conversation spec fails on some runs of the whole frontend suite

**Seen:** 2026-12-22, one run in about ten of `npm run test:frontend`: 19 failures, all in
`src/ui/agent/components/chat-conversation/chat-conversation.component.spec.ts`. The other runs passed.

**First error:** `TypeError: Cannot assign to read only property 'revokeObjectURL' of function
'class URL extends URL$1'`, then `Cannot configure the test module when the test module has already
been instantiated` in the tests after it.

**Probable cause, not confirmed:** specs share a worker and another one leaves `URL.revokeObjectURL`
defined as read-only; the spec then assigns it (line 279). Candidates that redefine it:
`chat-attachment-preview.component.spec.ts`, `harness-agent-command.transport.spec.ts`.

**Fix idea:** replace the assignment with `vi.spyOn` / `Object.defineProperty` with a restored
descriptor, and find the spec that leaves it read-only.
