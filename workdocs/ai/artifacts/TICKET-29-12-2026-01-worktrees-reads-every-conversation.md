---
author: claude/neutron
session: 400e19b9-c654-4469-ba0b-325aafb3b4a2
date: 2026-12-29
---

# Ticket: Worktrees reads every conversation

## What was being done

Delivery 14 of the settings standard (side menu): the side menu reads the last 10 conversations from `GET /sessions/page` and the rest by page. The check "When an answer ends, is `GET /sessions` never asked?" belongs to the side menu. `plugins/git/src/ui/components/worktrees/worktrees.component.ts` still reads the whole list: `firstValueFrom(this.api.sessions())` in `fetch()` (around line 285), then matches sessions to worktrees under the rules of deletion.

## What is missing

`GET /sessions` returns every conversation the server stores, archived included, with no limit, and the worktrees screen needs only the conversation of each worktree (and the archived ids to apply the deletion rules). The screen can ask the conversation by its id (`GET /sessions/:id`) once the worktree names it, or use `GET /sessions/page` where the lookup fits its rules; today it reads all of them on every refresh.

## What blocks or limits

Nothing is blocked; the style and the wording of Archived and of the side menu now read conversations by page (`session-pages.ts`, `SessionsApiService.listPage`), and this screen keeps the old whole-list read.

## Starting point

`plugins/git/src/ui/components/worktrees/worktrees.component.ts` `fetch()`, calling `HarnessUiApi.sessions()` and then matching `session.worktree` / `session.archived` to the list from `this.api.workspaces` and `this.apiClient().worktrees(workspaceId)`. Check the deletion rules it relies on before changing the read.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
