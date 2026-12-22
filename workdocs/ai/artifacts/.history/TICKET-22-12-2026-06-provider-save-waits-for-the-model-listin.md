---
author: claude/claude-sonnet-5-6
session: 495706334736
date: 2026-12-21
---

# Saving a provider waits for the model listing of its host

## Context

Found while reviewing BUG-21-12-2026-29 (commit `48bbcd4`), which mocks this request in the
credential regression suite.

## Missing

`ProvidersService` create and update await `detectFastModels` before they persist
(`plugins/providers/src/services/ProvidersService.ts:470`, `:605`). The request is bounded by
`PROVIDER_TEST_TIMEOUT_MS` (8000 ms, `plugins/providers/src/services/connection-test.ts:19`), so a
host that does not answer delays every save by up to 8 s. At base `8086bd87`, the test "applies a
legitimate allowlisted env token-reference update" exceeded 30000 ms for this reason. No suite now
covers a save against a silent host.

## Starting point

Persist first and detect the fast-tier models afterwards, or use a much shorter timeout on save.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.

## Resolution (2026-12-22)

Create and update give the model listing 1.5 s instead of 8 s; a listing that fails keeps the stored fast models when the base URL did not change, and "Test" lists again with the full limit. Name resolution runs before that limit and is not bounded by it. Test: `plugins/providers/tests/unit/providers-service.test.ts`.
