---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Two unit suites outside the chat work fail: creator scaffold and with-ai edge

Found on 2026-12-23 while running `tests/unit/(server|plugins)/` on `spec/harness-chat-plugin`. Not confirmed at the base commit.

- `tests/unit/plugins/creator-scaffold.test.ts`: the three "refuses a name whose ... another plugin already uses" cases.
  The route case expects `The plugin id "workspace" is already in use` and receives
  `The service key "harness-workspace-settings" is already in use by the harness`
  (`src/backend/server/auth/approval-access.ts` names that key).
- `tests/unit/plugins/with-ai-dependency-edge.test.ts`: "ignores the vendored with-ai package itself when scanning"
  expects `true`, receives `false`.

Result of the run: 4 failed, 4 skipped, 1523 passed.

Next step: run the two files at `4c8f1a73` and on master.
