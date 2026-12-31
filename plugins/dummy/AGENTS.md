# AGENTS.md - dummy

The plugin to copy for a new one: it follows the skills `harness-plugin`, `harness-settings` and `harness-ui-components`
(`workdocs/ai/skills/`). It is only a reference: `decaf.plugin.reference` in `package.json` keeps it out of the server and of the
application, and a copy must remove that line. It has `GET /dummy/ping`, the "Click me" tab that calls it, the `dummy.echo` command
and a settings page. What to delete in a copy: JSDoc of `DummyPlugin` (`src/ui/plugin.ts`).

## Layout

- `src/shared/`: what both sides use. No Node, Nest or Angular import. `models/DummySettings.ts` is the settings row and form.
- `src/backend/`: `bundle.ts` registers the server side; `ping.controller.ts` is the route; `settings.*` load, check and save the
  settings.
- `src/ui/`: the Angular side, compiled from source and left out of the `tsc` build. `shell.ts` is the light entry
  (`@decaf-ts/harness-dummy/ui/shell`) with `plugin.ts` (the `HarnessPlugin` class) and `panels.ts` (`@panel`); nothing it reaches
  imports a component. `public-api.ts` is the full entry (`@decaf-ts/harness-dummy/ui`). `models/index.ts` is where the screens
  take the models of the database from.
- `DummyPlugin` writes no constructor, so it shares the connection of its updates. When to write one: skill `harness-plugin`,
  `references/updates.md`.
- The skill quotes these files: change both together.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- Do not import host internals. The backend uses `@decaf-ts/ui-decorators/plugin` and `@decaf-ts/integrations/plugins/sdk`; the UI
  uses `@decaf-ts/harness-core/ui/shell`, `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`.
- Every registration must be disposable through the host context.
- No file of the application names it (`tests/unit/structure/plugin-list.test.ts`): its `src/ui` is compiled only by its specs, so
  they import `shell.ts` and `public-api.ts`.
- A test that needs it on a server gives its folder in `pluginDirs`.
- It shows each rule once: do not add a second example of anything.
- A model has one class, in `src/shared/models/`: the server stores it and cannot import from `ui/`. `src/ui/models/index.ts` only
  gives it to the screens.
- A screen has only settings components of the core and library components: no control, card, class or space of its own.
  `tests/unit/structure/dummy-reference.test.ts` checks it with the rules of `settings-screen-rules.ts`, which take the folder of a
  plugin.
- Theming is CSS-first: add rules to `theme/dummy.css`; never generate a theme class or convenience wrapper.

## Form B

- `src/ui/layout/`: the page, a model with no logic. `static drawnWhileOff` holds because everything in it goes through a handler.
- `src/ui/handlers/`: one `HarnessSettingsHandler` for each thing that is read and saved, with `load` and `save` only. No other file
  uses the save queue, the toast or a transport to save.
- Cards of other plugins: `src/ui/slots.ts` and `src/ui/components/guest/` are the place, `src/ui/components/ping-card/` one card.
- A button in the bar of the board: `src/ui/components/board-button/` and `DummyBoardButtonPanel` in `panels.ts` fill the slot
  `board.toolbar`; the component declares the three inputs of the slot (`projectId`, `workspaceId`, `sessionId`).
- A list of records: `src/ui/components/notes/`, `src/shared/models/DummyNote.ts` with one row for each note, `src/shared/notes.ts` and
  `src/backend/notes.*`.

## Tests

`tests/unit/**/*.test.ts` for the server side (`npm run test:unit`). The Angular specs (`*.spec.ts`) sit beside their source in
`src/ui` and run with `npm run test:frontend -- '../../../plugins/dummy/src/ui/**/*.spec.ts'` at the repository root.
