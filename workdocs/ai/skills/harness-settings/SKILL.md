---
name: harness-settings
description: Build the settings page of a harness plugin - choose a model form or a layout, declare it on HarnessPlugin, shape the settings model, save it, and prove it. Use when creating or changing a settings page, settings screen or settings section, a settings model or its GET/PUT routes - "settings page", "plugin settings", "add an option to the settings", "tela de configurações", "página de settings", "criar settings do plugin", "nova opção nas configurações". Do NOT use for panels, menus or dialogs outside the settings page (harness-ui-components), storage of records (harness-plugin, references/persistence.md), or plugin scaffolding and backend registration (harness-plugin).
---

# Harness settings pages

**Mandatory order**, root `AGENTS.md`, "Creating or changing a plugin": this skill before any file, then `../harness-plugin/references/decorators.md`, and the structure test when done.

**This skill answers: how do I make a settings page?** What a plugin is and how it declares itself: `harness-plugin`. How to make a component: `harness-ui-components`.

## 1. Model or layout

A plugin chooses by how much the page must be customised.

| The page | Give | Code of ours | Reference plugin | Read |
|:--|:--|:--|:--|:--|
| One form: fields, switches, selects | `settings`: the model | the model, no component | `dummy` (the smallest whole one), `terminal` (declaration), `browser` (a route with another answer: overrides) | [model](./references/model.md) |
| Parts that work together: a list and the form of the selected item, models, buttons, windows | `layout`: a loader of a layout model | layout, components, a service | `providers` | [layout](./references/layout.md) |

Start with the model. A section is not obliged to be a layout. Before writing the model, the layout or `plugin.ts`, read which decorators
each file takes: skill `harness-plugin`, [decorators](../harness-plugin/references/decorators.md).

### The contract of a settings page

Before writing, load `decaf-angular`, `decaf-angular-renderer` (`references/decorators-engine-contract.md`: columns, `@uichild`) and `decaf-angular-pages` (`references/page-model-template.md`: sections, rows, handlers), and read the README of the library section and layout (`node_modules/@decaf-ts/for-angular/lib/components/`). Take components and the arguments of a decorator from them, **never property names** (their examples say `title`, `controls`, `content`; here only this contract names a property) nor which decorator a file takes ([decorators](../harness-plugin/references/decorators.md)).

1. One settings model per plugin. A page that is only one form gives `settings`, never `layout`.
2. A layout extends `HarnessLayoutModel`. Its properties are only its positions, and the models inside it, which extend `Model`, use the same six names: `top` title, text and buttons; `left` list; `main` form or content; `right` last column or last button; `bottom` what follows the body; `footer` status.
3. Columns are declared in the model: `cols` on the library section or layout, and the width on each part: `@uilayoutprop` on a `@uielement`, `{ layout: 1 }` or `col` in the props on a `@uislot`. No grid or flex class, `theme.ts` or SCSS arranges the page, and `ui/layout/` holds none.
4. Title, text, button and card are library components: `@uielement` and `@uionclick` with a handler, in an inner class only (the class that extends `HarnessLayoutModel` has only `@uislot`); the card is `framed: true`. A component of ours is only for a part the library lacks, as a list with its own behaviour: one per part.
5. Tabs outside the cards, the title above its card, one card per group.

| Wrong | Right |
|:--|:--|
| `heading`, `card`, `columns`, `providers`, `detail` | `top`, `main`, `left`, `main` of the model inside |
| `class="grid grid-cols-4"` in a template or theme | `cols: 4` on the section, `{ layout: 1 }` on the list, `col: 3` on the detail |
| `@uielement`, `@uichild(Model.name, ...)` or `@uislot(X, "main")` on `top` of the layout | `@uislot(Model)`, `@uislot(X)` |
| `main` = one component that draws title, buttons, card and rows | `top` = a model of library components, `main` = a framed section, our component draws only the rows |

`tests/unit/structure/settings-layouts.test.ts` checks the names and the folder. Skeleton to copy: [layout](./references/layout.md).

## 2. The declaration

One class per plugin, `plugins/<id>/src/ui/plugin.ts`, extends `HarnessPlugin` (`@decaf-ts/harness-core/ui/shell`) and is exported by `ui/shell`.

| Member | Meaning |
|:--|:--|
| `id` | manifest id: key of the section (`/settings/<id>`), of its routes and of the on/off state |
| `settings` | the model class, drawn as a form; `@panel` on the model gives `title`, `description` and `order`, through the server catalogue |
| `layout` | `() => Promise<new () => Model>`, imported when the section opens; `@panel` on the plugin class gives `title` and `order`. With both members, the layout is drawn |
| `loadSettings(api)` | `GET /<id>/settings`; model sections only. Override to remember or convert |
| `saveSettings(api, values)` | `PUT /<id>/settings` with the fields of the model only; model sections only. Answer a JSON object, or the call rejects even on 200 |
| `settingsGroup` | group of the settings menu that holds its sections: `basics`, `agents`, `tools` (default) or `data`; groups are ordered by that type and their sections by `order`, then by name |
| `sections` | more sections of the same plugin: `{ key, title, icon?, order?, group?, layout }`, each at `/settings/<key>` with its own layout, listed whether the plugin is on or off; `group` defaults to `settingsGroup`, and `key` is unique among all sections |
| `shortcuts` | the plugin's keyboard shortcuts `{ id, title, group, defaults?, run?, fixed?, keys? }`, registered through `HARNESS_SHORTCUTS` (`@decaf-ts/harness-core/ui/common`) while the plugin is on: Settings > Keyboard shortcuts lists them and turning the plugin off takes them away |
| `texts` | `{ en, pt }` of the plugin, under the texts of the application. They stay while the plugin is off |
| `providers`, `start()` | the injector of the plugin, which lives while it is on |

The smallest whole example is `plugins/dummy`: `src/shared/models/DummySettings.ts`, `src/backend/settings.{service,controller}.ts`, `src/backend/bundle.ts`, `src/ui/plugin.ts` and `tests/unit/bundle.test.ts`. It is a reference, not installed: it does not show on the page.

The model, from `plugins/terminal/src/ui/plugin.ts`:

```ts
export class TerminalPlugin extends HarnessPlugin {
  readonly id = "terminal";
  override readonly settings = TerminalSettings;
  override readonly texts = { en, pt };
}
```

The layout, from `plugins/providers/src/ui/plugin.ts`:

```ts
@panel({ id: "providers.settings", pluginId: "providers", slot: "sidebar.settings", title: "settings.menu.providers" })
export class ProvidersPlugin extends HarnessPlugin {
  readonly id = "providers";
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/ProvidersTabsLayoutModel").then((m) => m.ProvidersTabsLayoutModel);
}
```

Run `npm run plugin-list`: it writes `src/frontend/src/app/plugins/plugins.generated.ts` from every `plugins/<id>/src/ui/plugin.ts`. `plugin-settings.registry.ts` (`src/frontend/src/app/pages/settings/`) builds the sections, including those of `sections`: write no entry by hand. The menu groups them as Basics (`general`, `shortcuts`, `side-panel`, `voice`, `remote`), AI and agents (`providers`, `agents`, `board`, `skills`, `board-sources`, `commands`, `hooks`, `checks`, `memory`, `workflow`, `modlens`), Tools (`browser`, `terminal`, `git`, `genui` and any other; a section with no plugin goes here) and Data and statistics (`usage`, `projects`, `worktrees`, `archived`); inside a group by `order`, then by name. The group headings are texts of the application catalogue (`settings.groups.<group>`).

**A model section exists because the server lists it.** The page reads the `settings` list of `GET /plugins/ui-contributions` and matches each item with the `HarnessPlugin` of the same id, which gives the form, the load and the save. To be listed, on or off, the plugin declares in `package.json` a copy of the `@panel` of its model (the server never loads the code of a plugin that is off):

```json
"decaf": { "plugin": { "settings": { "id": "terminal.settings", "title": "Terminal", "description": "...", "order": 60 } } }
```

Without this block the section does not show. The server reads it when it starts. A layout section does not need it: it still comes from the generated list. A new plugin also needs the `ui` and `ui/shell` paths of `harness-ui-components` (wiring table).

| With the plugin off | |
|:--|:--|
| A model section | drawn whole and disabled, with the defaults of the model; its first row is the switch of the plugin (`ngx-decaf-harness-settings-switch`, drawn by the core). It reads and saves nothing |
| A layout with `static drawnWhileOff = true` | stays on the page, disabled or with its switch row only: [layout](./references/layout.md) |
| Any other layout | shows only its switch and the text `settings.off.about.<id>`; nothing is loaded |
| Every settings item | looks disabled (muted label, the library's fade on a disabled control; no opacity on text), done by the item; only the switch row does not (`usableWhileOff`) |
| The injector of the plugin | is destroyed; the texts stay |

- A text field with a default gives `restoreValue: <default text>` in its `@uielement` props:
  `ngx-decaf-harness-settings-item` draws a Restore default button (`settings.item.restore`) under the
  control, off at the default and while the plugin is off; the server stores the empty text for a
  blank or default value and both sides read the default from the same constant.

The injector: a service of a panel is a plain `@Injectable()` in `providers`, so it dies with the plugin. The settings section is drawn **outside** that injector, so a service the section injects is `@Injectable({ providedIn: "root" })` (`DcfHarnessProvidersService`): it cannot use `providers` of the plugin and must hold nothing that has to die with it. What the rest of the application asks a plugin (the chat asks providers) is a token provided in `app.config.ts` (`provideHarnessProviders()`).

No plugin section is written by hand in the registry. `above`, `below`, tabs and groups exist only there: a plugin that needs them uses a layout. The General section is declared by its plugins (`GENERAL_SECTION` of `core`, `WORKSPACE_SECTION` of `workspaces`, `FILES_SECTION` of `files`), and so is the tab a plugin adds to the page of another (`WEBHOOK_SECTION` of `webhook` on the Git page), because the contract has no tabs, no groups and no group in the section of another plugin; the registry only puts them together. The providers page is a layout with tabs of its own: another plugin adds one with a `@panel` in the slot `settings.providers.tab` (skill `harness-plugin`, "The slots that exist today").

## 3 to 6

| Question | Read |
|:--|:--|
| 3. The model: one per plugin, its fields, defaults, selects, lists | [model](./references/model.md) |
| 4. The layout: skeleton, traps, forms and windows inside it | [layout](./references/layout.md) |
| 5. Saving: button or on change, failures, numbers, old rows, server checks | [saving](./references/saving.md) |
| 6. The settings components to compose, where each part of the page goes | [components](./references/components.md) |

## 7. Before reporting done

- One `@table` settings model, registered with `ctx.registerModel(...)`; no `interface XSettings`, hand-made form or `POST /plugins/:id/config` for what the user edits.
- `npm run plugin-list` run; no entry written by hand; `decaf.plugin.settings` in `package.json` for a model section; `en` and `pt` texts for title, labels and `settings.off.about.<id>`.
- Tests, each proving one thing:

| Proof | Example |
|:--|:--|
| Load and save through the section | `src/frontend/src/app/pages/settings/plugin-settings.registry.spec.ts`, `terminal settings section` |
| The server refuses bad values | `plugins/dummy/tests/unit/bundle.test.ts`, `tests/unit/plugins/terminal/terminal-settings-service.test.ts` |
| What was saved survives a restart | `tests/integration/plugins/model-settings.test.ts` |
| The manifest repeats the `@panel` | `plugins/dummy/tests/unit/bundle.test.ts`, `tests/unit/structure/terminal-plugin-structure.test.ts` |
| The catalogue changes with the form open: what was typed stays | `src/frontend/src/app/components/main/main.component.spec.ts`, `section of the server catalogue` |
| Off: only the switch, nothing read | `src/frontend/src/app/components/main/main.component.spec.ts`, `providers settings` |

- The page was looked at in the running application, or the report says it was not.

Trigger tests: should load for "create the settings of the plugin", "add an option to the terminal settings", "cria a tela de configurações"; should not for "add a right panel tab" (`harness-ui-components`), "keep a list of trusted files" (`harness-plugin`).
