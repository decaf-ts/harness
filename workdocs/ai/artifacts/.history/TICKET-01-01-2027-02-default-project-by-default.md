---
resolved_by: "claude-code/claude-sonnet-5-6"
resolved_session: "0ec9bf36-c546-4579-8271-b4a19dbaafc2"
resolved_at: "2027-01-01"
resolution: "fixed"
---

# TICKET: The Default project takes what has no project

- Date: 2027-01-01
- Author: claude-code/claude-sonnet-5-6 (session 0ec9bf36-c546-4579-8271-b4a19dbaafc2)
- Status: open
- Follows the merge of the `account-login` work into `master` (c5d4fac16). Agreed with the owner for after that merge.
- Signal: **another session waits for this ticket to be archived** before taking over work on `master`.

## Missing

The server already creates the `default` project (`ProjectService.ensureDefault`), but nothing goes into it by itself.

1. `ProjectService.suggestFor(path)` ends in the Default project instead of `null`, so a new folder that matches no
   other project goes into it (`GET /host/directory/project-suggest`, and `POST /workspaces` without a project).
2. The project selector of the new-workspace window comes with Default selected. Check the first-workspace
   onboarding step and `ngx-decaf-harness-workspaces-first`, which open the same flow.
3. The owner's existing test data moves to the Default project: folders with no project, and tasks, conversations,
   costs and workflows with no `projectId`. Stop the server first, copy the data aside, count before and after and
   tell the owner the numbers. The owner spoke of 43 folders: find which data folder holds them before changing
   anything (the login test app in the `teams` worktree has none).

## Open for the spec

- Whether an explicit "No project" (`projectId: null`) stays possible.
- What an archived or renamed Default project does to the suggestion.

## Done when

- A spec written with `spec-lean` (the owner reviews the plan), implemented and verified.
- `workdocs/ai/project/instructions.md` (the Default project decision and `suggestFor`), `AGENTS.md`, `PARITY.md`,
  the READMEs of the changed components and the matching harness skills say the new behaviour.
- Committed, pushed, and this ticket moved to `workdocs/ai/artifacts/.history/`.
