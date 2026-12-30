---
author: claude/opus-5.6
session: not available
date: 2026-12-21
---

# Archiving all sessions of a workspace leaves the rewind children out

## Found while

Review and fix round 1 of `TICKET-21-12-2026-13` (fork nesting in the workspace sidebar), 2026-12-21. The reviewer noted
it; confirmed on a live API with the mock provider and `@decaf-ts/harness-rewind`.

## Symptom

`POST /workspaces/:id/sessions/archive` archives the sessions of the workspace except the ones created by a roll back.
They stay active and keep their row in the sidebar. With 5 live rewind children in the workspace:

```
POST /workspaces/:id/sessions/archive 201 archived 15 left out 5
[{"id":"rewind-94107c6","origin":"rewind","sameWorkspace":true}, ... 4 more, all with origin "rewind"]
```

To reproduce: create a session with a `workspaceId`, complete two turns, `POST /sessions/:id/rewind` with the id of the
second user message, then call the route above and compare its `archivedSessionIds` with `GET /sessions`.

## Cause

`WorkspaceRegistry.archiveAllSessions` (`src/core/workspace/WorkspaceRegistry.ts:736`) takes its candidates from
`record.sessionIds`. A rewind child has the `workspaceId` of its source, but nothing attaches it to the registry:
`SessionsApiService` attaches only created and forked sessions, and `RewindService`
(`plugins/rewind/src/backend/services/RewindService.ts`) only archives the source.

The same gap keeps a rewind child out of the `activity` of the workspace, so its row never shows running or waiting.

## Suggested start

Attach the child to the workspace of its source when a rewind creates it, as `SessionsApiService.attachToWorkspace` does
for a fork. The cause is in the API, which is outside the scope of the client tasks: it is only recorded here.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

## Resolution (2026-12-22)

The rewind plugin attaches the child to the workspace of its source, also when a rewind is replayed. Children created before this stay out until replayed. Test: `tests/integration/server/rewind-plugin.test.ts`, STEP 2c.
