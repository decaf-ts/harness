---
author: claude/sonnet-5.6
session: subagent
date: 2026-12-23
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "5fb55c04-aa97-41a1-94a5-b1443821d8ba"
resolved_at: "2026-12-23"
resolution: "fixed"
resolution_note: "fixed by e332f66d and 31f1106c, merged in 5dbb4ba7"
---

# Provider key rotates before the provider row is written

## Found while

Fixing review round 1 of the providers screen (DECAF-895), 2026-12-23.

## Symptom and evidence

Fixed for a save that moves the host: `ProvidersService.updateNow`
(`plugins/providers/src/backend/services/ProvidersService.ts`) stores and registers the row without its
reference, then writes the secret, then the row with the new address. A failure leaves no key.
Writes of one provider run one after the other.

Left open: the secret keeps one name, `HARNESS_PROVIDER_<HEX>_API_KEY`. A turn or a connection test
that read the old row before the save and resolves the credential after the new secret is written can
still send the new key to the old host.

Reproduce: hold the secret read of a `test()` started before an `update()` that moves the host and
rotates the key, then read the authorization header of the request to the old address.

## Suggested fix

Give each rotation its own secret name (generation suffix) and delete the previous secret after the
row points to the new one. It needs the reserved-namespace rule (`assertProviderSecretNamespace`) and
the binding creation to accept the suffix.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change
that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
