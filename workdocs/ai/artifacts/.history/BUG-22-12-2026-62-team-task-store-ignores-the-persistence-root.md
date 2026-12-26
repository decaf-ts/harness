---
author: claude/sonnet-5.6
session: composer-slice-a-review-fixes
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# The team task store ignores the persistence root and its task ids are global

**Symptom.**
- Team tasks are written to `./harness/.harness/data` under the current directory, whatever
  `PERSISTENCE__ROOT` or `--persistence-root` says. Test runs leave that folder in the checkout.
- A second `team_run` that reuses a node id of an earlier one, in any session, fails with
  `[ConflictError][409] Record with id <id> already exists in table harness_team_tasks`.

**Cause.** `TeamTaskService` defaults to its own root (`DEFAULT_TEAM_TASK_CONFIG.root`) and alias, and
the base bundle never initializes it on the session adapter. The task id alone is the primary key.

**Impact.** The folder sits outside the protected data root, so a confined tool can rewrite team tasks
when the current directory is the workspace.
