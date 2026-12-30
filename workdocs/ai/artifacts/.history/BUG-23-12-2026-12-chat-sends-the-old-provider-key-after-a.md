---
author: claude/claude-opus-5-6
session: not available
date: 2026-12-23
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "5fb55c04-aa97-41a1-94a5-b1443821d8ba"
resolved_at: "2026-12-23"
resolution: "fixed"
resolution_note: "fixed by e332f66d and 31f1106c, merged in 5dbb4ba7"
---

# The chat sends the old provider key for up to a minute after a key change, also to a new host

## Context

Found on 2026-12-23 in review round 2 of the providers work (`DECAF-895`), with the built server at `66dfa12b` and two
local fake providers, A and B. The cause is in code those commits do not change.

## Symptom

1. Create a provider at address A with key `key-A` and send a message: A receives `Bearer key-A`.
2. Save the provider with address B and key `key-B` in one request. It answers 200.
3. Send a message at once: **B receives `Bearer key-A`**. The connection test at the same moment sends `key-B`.
4. After a restart the message carries `key-B`.

Changing the key without moving the address does the same: the next message still carries the old key.
A key therefore reaches a host it was not typed for, which the rule of the plugin forbids.

It does not happen when no message was sent in the last minute, since nothing is cached then.

## Cause

Read in the code. `CredentialResolver` of `@decaf-ts/integrations`
(`node_modules/@decaf-ts/integrations/lib/esm/secrets/credentials/CredentialResolver.js`) caches a resolved reference for
60 seconds (`DEFAULT_CACHE_TTL_MS`). The server installs one such resolver for the chat (`src/backend/server/bootstrap.ts`,
`setDefaultLlmCredentialResolver`; built in `src/backend/core/scoping/ScopedCredentialResolver.ts`). The secret keeps its
name when the key changes, so the reference is the same and the cached value is used. The connection test makes a new
resolver for each call (`ProvidersService.ts`, `resolveCredential`) and is not affected.

## Where to start

Drop the cached reference when the providers plugin stores or deletes a key, or give the resolvers of the harness
`cacheTtlMs: 0`. A secret name of its own for each rotation (`BUG-23-12-2026-07`) would solve both. Cover it with a server
test: turn, save with a new address and key, turn.
