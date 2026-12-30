---
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
date: 2026-12-26
status: open
resolved_by: "claude-code/orchestrated"
resolved_at: "2026-12-27"
resolution: "fixed"
resolution_note: "The side panel is plugins/side-panel and Open with is plugins/open-in-app/src/ui; src/ui has only agent, stories and testing."
---

# Ticket: move the right panel and Open with to their plugins

Requested by the owner on 2026-12-26, while deciding where the new menu component goes (`plugins/core/src/ui/components/menu/`).

**Status (2026-12-26):** the part of the right panel is done — the panel is the plugin `plugins/side-panel` and `src/ui/harness/right-panel` is gone: step A `1243eb32`, `1ca6b9aa`, `017d7a02`, `8e875b1e` (approved at `f960a31c`); step B `0a3d269f`, `e64e40e4`, `022d63cb`, `185992ac`, `65ad27fa`. The ticket stays open for the rest of Open with.

## What is missing

A plugin owns its UI (`workdocs/ai/project/instructions.md`, "A plugin owns its UI"; `src/ui` is only what has not moved yet). The two parts named here were in `src/ui` when the ticket was opened; the right panel is done (status above):

| Part | Today | Who uses it |
| --- | --- | --- |
| Open with (split button) | `src/ui/harness/open-with/`. `plugins/open-with` has only `backend` and `shared` | `src/frontend/src/app/plugins/open-with.registration.ts`, which registers it by hand; its calls are in `harness-api.client.ts` |
| Right panel | `src/ui/harness/right-panel/`: the component, its stub, registry, state service, split tree, lazy loading and the guard that leaves the workspace | the plugins browser, core, files, git, terminal and workspaces; `src/ui/harness/workspaces`; the application |

What it blocks: code of `src/ui` may take from the core plugin only the Markdown reader (`AGENTS.md`), so these two cannot use the new menu without an exception to that rule.

## Wanted

- Open with: its UI in `plugins/open-in-app/src/ui` (new name, below), as `@decaf-ts/harness-open-in-app/ui`, with a `HarnessPlugin` class and its own transport; the registration by hand goes away.
- Right panel: its UI in a new plugin of its own, `plugins/side-panel`, with the same behaviour.
- The plugin is renamed from `open-with` to `open-in-app` (owner, 2026-12-26: the present name says little). The name is in the folder, the package, the plugin id, the
  routes, the list of plugins on by default, the texts, the classes and what a user has already stored. Who turned `open-with` off must not find it on again because of the
  new name. The words on the screen ("Open", "Open with") stay.
- Moves and that name only. Nothing changes on the screen.

## Owner of the right panel (owner, 2026-12-26)

A plugin of its own, not `workspaces` (other pages will use it too) and not `core` (too much logic for it: about 2,500 lines without the specs, against about
8,100 of the whole UI of the core).

The panel is only the shell: tabs, launcher, split panes, drag, closed tabs, unsaved guard, lazy loading. What is inside the tabs already lives in the plugins files,
git, terminal and browser. To serve other pages it must stop reading `WorkspaceService` by itself: the page that uses it gives the session, the workspace and the folder.

The plugin is `side-panel` ("Painel lateral" on the screen). It is locked (`LOCKED_PLUGINS`): nobody turns it on or off. It has settings of its own; which ones is
still to be agreed with the owner. It starts only after the deliveries of 2026-12-26 are finished.

## Where to start

Skills `harness-plugin` and `harness-ui-components`. Open with first: it is small and has one user. `workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md` has the
plan of the migration. `BUG-25-12-2026-03` (keyboard focus of the Open with submenu) touches the same code.

The order against the new menu is free: if the menu comes first, the rule of `AGENTS.md` allows it to `src/ui` until this ticket is done, and the exception ends here.

## Done when

- `src/ui/harness/open-with` and `src/ui/harness/right-panel` do not exist, and nothing imports them.
- The structure tests of plugins pass, and the Workspace, its tabs and Open with work as before.
- The module map and the rules of `AGENTS.md` say the new places.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
