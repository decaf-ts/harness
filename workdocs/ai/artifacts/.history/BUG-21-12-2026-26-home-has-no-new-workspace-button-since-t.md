---
author: claude/opus-5.5
session: harness organisation analysis, 2026-12-21
date: 2026-12-21
resolved_by: "claude/sonnet-5.6"
resolved_at: "2026-12-21"
resolution: "fixed"
resolution_note: "Resolved by commit 97e8125: New workspace button and dialog on the home workspaces list."
---

# Home has no "New workspace" button since the workspaces list replaced the page

## Context

Found on 2026-12-21 while locating the folder-navigation components for the
`workspace-files-tab-parity` spec. The owner asked where the "New workspace"
button of the home went.

## Symptom and evidence

- The home route renders only `HarnessWorkspacesList`
  (`src/frontend/src/app/pages/home/HomePageModel.ts`, `@uislot(HarnessWorkspacesList) main`).
  That component has no create action: its only outputs are `sessionStart` and
  `workspaceDeleted` (`src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.ts:124-126`).
- The create flow lives in `HarnessWorkspacesPage`
  (`src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.html:16`
  `data-testid="new-workspace-open"`, form at `:31`, path `:57`, folder browser `:68-116`
  with `browseUp`/`createFolder`/`useFolder` in the `.ts` around `:530-584`), which calls
  `createWorkspace` (`CreateWorkspaceRequest`, `src/ui/harness/api/types.ts:629`).
- No route renders `HarnessWorkspacesPage`: `src/frontend/src/app/AppRoutes.ts` has
  `home`, `workspace`, `workspace/:workspaceId`, `settings`, `settings/:plugin` only. The
  workspaces plugin contributes it as `kind: "page"`, path `/workspaces`
  (`plugins/workspaces/src/index.ts:47-55`), but the merged shell does not mount page
  contributions.
- Regression point: commit `829a38b0` (2026-12-18, "feat(frontend): settings page,
  workspace chat, home list and shell styles") replaced `static ngxProviders =
  [HarnessWorkspacesPage]` on the home with the list.

Result: a user cannot register a new workspace from the UI.

## Suggested fix

Bring the create flow back to the home: either a "New workspace" action on
`HarnessWorkspacesList` (or the home page model) that opens the existing form and
folder browser of `HarnessWorkspacesPage`, extracted into its own component, or
route `/workspaces` to `HarnessWorkspacesPage`. Prefer the extraction, so the
create form and folder browser are reusable (the folder browser is the same
navigation the files tab needs). Name any new class by the `DcfHarness` rule
(`workdocs/ai/skills/harness-ui-components/SKILL.md`, Naming).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
