# Project instructions

## Commits

Every commit in this repository is made under ticket `DECAF-895`: the commit
subject is `DECAF-895 <summary>`.

## Decisions

- A plugin owns its UI (2026-12-21, replaces "every UI component lives in `src/ui`"). A
  component of a plugin's capability lives in `plugins/<id>/src/ui/components/<name>/`, next to
  that plugin's `src/shared` and `src/backend`, and is imported as `@decaf-ts/harness-<id>/ui`.
  A component many plugins use lives in
  `plugins/core/src/ui/components/`. `src/ui` is what has not moved yet (shell, chat, theme, agent, slots, ...).
  `src/frontend` is only the app shell: routes, registrations and wiring. Existing components
  in `src/ui/harness` move only through the planned migration
  (`workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md`). This also applies
  to every queued spec and ticket.
- One settings model per plugin (2026-12-22). A plugin that has settings has a `@table` model for them,
  saved through the decaf persistence and drawn by the renderer; a new option is a field of that
  model, never a second one. Lists of records are their own models. What does not have to come back
  (tabs and panes of the right panel, live processes, caches) has no model. Creating or changing a
  plugin starts with the skill `harness-plugin`.
- New UI classes are named `DcfHarness<Name><Type>` (2026-12-21); existing classes are not
  renamed yet (`TICKET-21-12-2026-21`).
- Short folder and file names (2026-12-22). A component folder and its files never repeat `harness` or
  the plugin name; class names keep `DcfHarness<Name><Type>`. Applies to new code; existing code is
  renamed gradually. Rule and examples: skill `harness-ui-components`, Folder and names.
- Plugins that can never be turned off (2026-12-22): `LOCKED_PLUGINS` in `src/backend/core/config.ts`, today the core,
  workspaces and chat plugins. They show no switch; every other plugin keeps its own. A new name there needs the owner's word.
- One contract of decorators per kind of file in a plugin (2026-12-23): the class that extends `HarnessLayoutModel` has only `@uislot`;
  its inner classes take `@uielement`, `@uislot` or `@uichild`; a position has one of them. The table and the reasons:
  skill `harness-plugin`, `references/decorators.md`.
- Skill before, structure test after, for every change in a plugin (2026-12-23), delegated work included. The contract is never
  broken: where it does not fit, ask the owner. The three steps: root `AGENTS.md`, "Creating or changing a plugin".
