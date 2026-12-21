---
author: claude/opus-5.5
session: harness organisation analysis, 2026-12-21
date: 2026-12-21
---

# Agent chat transport integration test fails with NG0203

## Context

Found on 2026-12-21 while repointing test imports from the stale
`@decaf-ts/for-angular/{agent,gen-ui,slots}` entries to the `@harness/*`
aliases. The change in this file is a type-only import
(`AgentChatRunDescriptor`, `AgentChatTransportHandlers`), erased at compile
time; the same failure reproduces with the file at `HEAD`, so it predates that
change.

## Symptom

`tests/integration/frontend/harness-agent-chat-transport.test.ts`: all 6 steps
fail (STEP 1 to STEP 6).

```
NG0203: The `HarnessApiClient` token injection failed. `inject()` function must
be called from an injection context such as a constructor, a factory function,
a field initializer, or a function used with `runInInjectionContext`.
  at new HarnessAgentChatTransport (src/frontend/src/app/transport/harness-agent-chat.transport.ts:36:32)
```

Reproduce from the repository root:

```
NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/frontend/harness-agent-chat-transport.test.ts
```

## Where to start

`HarnessAgentChatTransport` now resolves `HarnessApiClient` through `inject()`
in a field initializer (`harness-agent-chat.transport.ts:36`), but the test
builds the transport outside an Angular injection context. Either construct it
through `TestBed`/`runInInjectionContext` in the test, or check whether the
transport changed from constructor parameters to `inject()` without the test
being updated (`git log -p -- src/frontend/src/app/transport/harness-agent-chat.transport.ts`).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
