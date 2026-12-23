# How `harness-main` draws the screens of a plugin

- Date: 2026-12-22
- Status: for later review; nothing was changed because of it
- Compared: `/home/demerson/development/pdm/harness-main` (branch `master`, `f1abfe0`) and this repository
  (branch `refactoring`)
- Method: reading the code; neither application was run for this

## 1. The flow in `harness-main`

1. The plugin puts `@panel` on its own settings model
   (`plugins/files/src/shared/models/files-settings.model.ts`). Pages and settings sections may also be
   contributed by the bundle (`plugins/projects/src/index.ts`).
2. The server loader reads the plugin and publishes a catalogue, `GET /plugins/ui-contributions`.
3. The client reads it (`src/client/app/plugins/contribution-registry.ts`), follows its changes over SSE and
   finds the class of each entry by name. The application still imports some of those classes, one line per
   plugin (`loader.registerStatic(...)` in `app.config.ts`).
4. Outlets draw what the catalogue says: `decaf-slot`, `decaf-page-outlet`, `decaf-desktop-overlay`, all
   through `decaf-contribution`.

## 2. The problem with the pages (raised by the owner)

A page of a plugin is not a route of its own. `decaf-page-outlet.component.ts` sits in one host page, watches
the URL and swaps its content. For the router it is always the same page, so when one plugin page comes in the
other is destroyed. The page cache of Ionic and Angular (`RouteReuseStrategy`) has nothing to keep: form, scroll
and state are lost. No reuse strategy was found in the client source of `harness-main`.

`contribution-renderer.component.ts` adds a second loss: its effect also depends on `registry.changeTick()`, and
each run clears the host and creates the component again. A change that moves the tick recreates a screen that
is open.

This repository uses real routes with `IonicRouteStrategy` (`src/frontend/src/app/app.config.ts`), and that stays.

## 3. Settings

- Several settings models are only drawn: Terminal, Memory, Gen UI and Modlens start from the environment and
  have no load or save there. Files and Workflow have routes of their own.
- The generic part (list, title, order) works. The generic load and save were never written.

## 4. What exists here today

| Part | Here |
|:--|:--|
| Catalogue on the server | exists |
| `uiContributions()` in the API client | exists, no screen calls it |
| Client registry and outlets | not ported |
| Settings menu | written by hand in `src/frontend/src/app/pages/settings/plugin-settings.registry.ts` |

## 5. What to take and what to leave

- Take: `@panel` on the settings model, and the catalogue as the source of what exists (plugin, title, order).
- Leave: the page outlet and the contribution renderer. Routes, settings page and right panel of this repository
  keep drawing the screens. A change in the catalogue updates the menu, never a screen that is open.

## 6. Open points

- A plugin that is off is probably missing from the catalogue, and its section must still open so that it can be
  turned on: the list has to be joined with the installed plugins (`GET /plugins`).
- Git, Webhook, General and Workspace have no `@panel` on their settings model yet.
- One import line per plugin stays while the client is compiled together with the plugins.
