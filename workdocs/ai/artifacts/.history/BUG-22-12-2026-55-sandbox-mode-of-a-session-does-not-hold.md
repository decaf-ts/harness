---
author: claude/sonnet-5.6
session: 495706334736
date: 2026-12-22
---

# The sandbox mode of a session does not hold everywhere

Found while fixing `BUG-22-12-2026-52`, by reading the code; none of these was reproduced.

- Severity: high for the first item.
- `permission_preset` (`src/core/interaction/tools.ts`) has `requiresApproval = false`: the model can
  `set` `danger-full-access` for its own session without any prompt.
- `SandboxPolicyService.setMode` is called only by `PermissionPresetService.select`; the overrides are in
  memory. After a restart a persisted selection is shown but not applied.
- The preset default is `workspace-write` while the sandbox default is `read-only`.
- A `bash_persistent` or `pty` session keeps the confinement it started with when the mode is narrowed.
- A subagent or team child has its own session id and does not inherit the parent's override.
- `git_worktree` keeps its own copy of the write decision (`plugins/git/src/backend/tools/git-worktree.tool.ts`),
  which allows the write when resolving the policy throws.

## Expected

Widening a mode needs approval; the selected mode is applied again after a restart and inherited by children.

Resolved 22-12-2026 (DECAF-895): the model widening asks; the mode is re-applied after a restart and inherited by children; open shells end on a change; one default; git_worktree fails closed.
