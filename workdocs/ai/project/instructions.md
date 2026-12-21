# Project instructions

## Commits

Every commit in this repository is made under ticket `DECAF-895`: the commit
subject is `DECAF-895 <summary>`.

## Decisions

- A plugin owns its UI (2026-12-21, replaces "every UI component lives in `src/ui`"). A
  component of a plugin's capability lives in `plugins/<id>/src/ui/components/<name>/`, next to
  that plugin's `src/shared` and `src/backend`, and is imported as `@decaf-ts/harness-<id>/ui`.
  Only the product core (shell, chat, settings, theme, agent, slots, ...) lives in `src/ui`.
  `src/frontend` is only the app shell: routes, registrations and wiring. Existing components
  in `src/ui/harness` move only through the planned migration
  (`workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md`). This also applies
  to every queued spec and ticket.
- New UI classes are named `DcfHarness<Name><Type>` (2026-12-21); existing classes are not
  renamed yet (`TICKET-21-12-2026-21`).
