---
author: claude/opus-5.5
session: unknown
date: 2026-12-20
---

# TICKET: feature - the composer approval mode must reach the server

## Found while

Planning fix round 3 of the conversation body parity delivery (branch `spec/conversation-body-parity`,
plan `workdocs/ai/specs/features/conversation-body-parity/ROUND3.md`, item 6), 2026-12-20. Reproduced on
an isolated API (fs persistence, `custom` provider) by asking the agent to replace `change me` with
`changed by agent` in a workspace file while the composer showed "Accept edits".

## What is missing

The approval selector of the workspace composer changes page state only. Nothing on the server reads it.

- Client: `WorkspaceService.approvalMode` (`src/ui/harness/workspaces/workspace.service.ts:231`,
  setter `:375`) is never sent. The selector's own doc says so
  (`harness-workspace-approval-selector.component.ts:4-5`).
- Server, three gaps:
  1. No HTTP route selects the session permission preset or approval mode. `PermissionPresetService`
     (`src/core/interaction/PermissionPresetService.ts:48-68`, `applySandbox` `:387`) is reachable only
     through the `permission_preset` tool. `SessionsController` has no route for it.
  2. The default sandbox mode is `read-only` (`src/plugins/builtin/base.bundle.ts:167-182`,
     `HARNESS__SANDBOX__MODE` unset; `SandboxPolicy.ts` default `:108-109`).
  3. The default tool guard is `ask` (`src/core/config.ts:165-180`, `resolveToolGuardMode`), and the web
     server configures no approval handler. Every mutating tool fails closed.
- Evidence from the session history (every write tool denied, file unchanged):
  `sandbox/policy {"mode":"read-only",...}` then
  `tool/result fs_edit ... "Tool \"fs_edit\" was denied: no approval handler is configured"`
  (`ApprovalError`, `APPROVAL_UNAVAILABLE`). The same for `str_replace`, `fs_write`, `apply_patch`,
  `shell`, `bash_persistent` and `pty`.

Blocked by its absence: every approval mode in the composer is decorative. The agent cannot edit files
from the web client, and the reference approval dock ("Do you want to run this command?", Deny /
Allow once) has nothing to answer.

## Suggested fix

1. A session route that selects the mode, for example `POST /sessions/:id/permission` with
   `{ mode: "agent" | "edits" | "auto" | "full" }`. Map it to a preset: `agent` -> read-only + ask,
   `edits` -> workspace-write + ask for wider actions, `auto` -> workspace-write + auto,
   `full` -> danger-full-access + never. Apply it through `PermissionPresetService.select` so the
   sandbox override follows. Also add `GET` (or a field on `GET /sessions/:id`) so the client can show
   the effective mode on load.
2. An approval handler for the web/SSE client: publish an `approval/request` frame (call id, tool,
   arguments summary) on the session stream and wait for `POST /sessions/:id/approvals/:callId`
   `{ decision: "allow-once" | "deny" }`, with a timeout that denies.
3. Client: send the selected mode on change and on session open, show the server's effective mode,
   and render the approval dock from `approval/request` frames.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

Resolved 22-12-2026 (DECAF-895): the four composer modes are applied, stored and read by the server; the page answers broker approvals.
