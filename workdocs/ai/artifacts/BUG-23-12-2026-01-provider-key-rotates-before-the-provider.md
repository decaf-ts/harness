---
author: claude/sonnet-5.6
session: subagent
date: 2026-12-23
---

# Provider key rotates before the provider row is written

## Found while

Fixing review round 1 of the providers screen (DECAF-895), 2026-12-23.

## Symptom and evidence

`ProvidersService.update` (`plugins/providers/src/backend/services/ProvidersService.ts`) calls
`provisionCredential`, which overwrites the secret `HARNESS_PROVIDER_<HEX>_API_KEY`, then runs
`detectFastModels`, then writes the row and registers the provider again. Between the first and the
last step the registered provider still has the old address and resolves the credential by name, so a
turn (or a test) in that window can send the new key to the old host. If the row write fails, the
store keeps the new key and the row keeps the old host, so the leak lasts.

Reproduce: hold `repo().update` in a test with a fake secret store, send a request on the provider,
read the authorization header.

## Why it was not fixed

No order of the two writes is safe while both keys share one secret name: writing the row first sends
the old key to the new host. Unregistering during the change does not cover a failed write, a restart
in between, or a turn already running.

## Suggested fix

Give each rotation its own secret name (generation suffix), write it, write the row that points to it,
then delete the previous secret. It needs the reserved-namespace rule (`assertProviderSecretNamespace`)
and the binding creation to accept the suffix.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change
that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
