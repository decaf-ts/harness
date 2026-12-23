---
name: harness-ui-components
description: Where harness UI components live and how to lay them out (plugin-owned UI in plugins/<id>/src/ui, core UI in src/ui), including plugin screens and panels. Use when creating, placing or changing a UI component, screen or panel - "create a component", "plugin screen", "add a panel", "criar componente", "tela do plugin", "novo painel", "onde fica o componente". Do NOT use for component internals of the decaf library (decaf-angular-component), styling details (decaf-angular-styling), or plugin backend and registration (harness-plugin).
---

# Harness UI components

Owner rule (`workdocs/ai/project/instructions.md`, Decisions, 2026-12-21): **a
plugin owns its UI.** A component that belongs to a plugin's capability lives in
that plugin, next to its backend; only the product core (shell, chat, settings,
theme, agent, slots, ...) lives in `src/ui`. `src/frontend` is only the app shell.
This wins over page or plugin skills that say otherwise. Move an existing
component only when a task asks (the migration of `src/ui/harness` is planned in
`workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md`).

## What to create, and where to read how

| You are about to | Read first |
|:--|:--|
| Write any component | [which-component](./references/which-component.md): what we already have, when to wrap, when a new one is allowed |
| Add a menu, a selector, a confirmation or a large panel | [menus-and-dialogs](./references/menus-and-dialogs.md) |
| Build the settings screen of a plugin with one form | [screen-from-model](./references/screen-from-model.md): the entry points at the model |
| Build one with parts that work together, such as a form and its list | [screen-with-layout](./references/screen-with-layout.md) |
| Load or save data | [transport](./references/transport.md) |
| Show or edit something the server keeps | skill `harness-plugin`, `references/feature-end-to-end.md`: the model is the one in `src/shared`, never another one here |
| Style | `decaf-angular-styling`, and Styling below |
| Structure a component, `theme.ts` | `decaf-angular-component`, and Folder shape below |

**The component is one part of a plugin that also has the server side.** When the screen has data, load
`harness-plugin` too, before writing the first file.

## Search before writing (mandatory)

No component is written before these four searches, in this order. Stop at the first that serves:

1. **The screen itself.** Open the application and look at the screen you are changing and its
   neighbours: a menu, selector, row, chip or panel that already does something similar is the one to
   use. Same element, other content.
2. **The harness.** `src/ui` and `plugins/*/src/ui`.
3. **The library.** `@decaf-ts/for-angular` and its entries.
4. **What an existing one becomes when wrapped**: the base element inside, our part on top.

Only then a new one, after telling the owner its name, what it shows and why the four searches failed.
The report lists what was reused and where it was found. How to search, and what serves for what:
[which-component](./references/which-component.md).

## Choose the folder

| The component | Folder | Import |
|:--|:--|:--|
| Belongs to a plugin's capability (board, projects, workspaces, terminal, ...) | `plugins/<id>/src/ui/components/<name>/` | `@decaf-ts/harness-<id>/ui` |
| Product core, no plugin owns it, used across the product | `src/ui/<entry>/` (today: agent, files, gen-ui, slots) | `@harness/<entry>` |
| Product core screen or panel, until the core migration lands | `src/ui/harness/<area>/<name>/` | `@harness/ui` |

Plugin tree (`plugins/<id>/src/`):

```
shared/     isomorphic contracts, DTOs, models; no node:*, @nestjs/*, @angular/*
backend/    Node/Nest services, controllers, tools, bundle
ui/         Angular only
  public-api.ts (or index.ts)     the ./ui entry
  components/<name>/              one folder per component (shape below)
  transport/                      injection token + default HTTP client
  helpers/  testing/
```

- `ui/` imports only `../shared`, `@decaf-ts/harness/shared`, the core
  `@harness/*` entries and `@decaf-ts/for-angular*`. Never `../backend`.
- A component never owns data that must last: it goes to the server through the
  transport, and the server keeps it in a decaf `@table` model (skill
  `harness-plugin`, section 2): a setting is a field of the plugin's one settings
  model. Browser storage is only for the look of this browser and unsaved drafts.
  The tabs and panes of the right panel live in the memory of the page.
- A component that talks to a server receives its transport through an
  injection token (interface in `shared/`, token and default client in
  `ui/transport/`); it never hardcodes the harness URL.
- Core `src/ui` never imports a plugin.
- A new `src/ui` root entry needs the owner's word.

Wiring a plugin `ui/` into the app today (reference: `plugins/terminal/src/ui`,
imported as `@decaf-ts/harness-terminal/ui`; its layout is guarded by
`tests/unit/structure/terminal-plugin-structure.test.ts`). The app compiles the
source, with no type shim:

| File | Add |
|:--|:--|
| `src/frontend/tsconfig.json`, `src/frontend/tsconfig.spec.json`, `src/frontend/src/app/plugins/tsconfig.browser-app.json` (the Angular build) | `"@decaf-ts/harness-<id>/ui": ["../../plugins/<id>/src/ui/public-api.ts"]` in `paths` (each file has its own list) |
| `src/frontend/src/app/plugins/tsconfig.browser-app.json` | the plugin `src/ui/**/*.ts` and `src/shared/**/*.ts` globs in `include`, `src/ui/**/*.spec.ts` in `exclude` |
| `src/frontend/tsconfig.spec.json` | the plugin `src/ui/**/*.spec.ts` glob in `include` (typecheck) |
| `src/frontend/angular.json`, `test` options | `../../../plugins/<id>/src/ui/**/*.spec.ts` in `include`, or the runner never lists the specs |
| `src/frontend/src/tailwind.css` | `@source "../../../plugins/<id>/src/ui/**/*.{html,ts}";` |
| `plugins/<id>/tsconfig.json` | `src/ui` in `exclude`: the plugin `tsc` build cannot compile the Angular entry |
| `plugins/<id>/package.json` | Angular, `@decaf-ts/for-angular` and other ui-only packages as optional peers |

`browser` still uses the older wiring: an `index.ts` entry and the type shim
`src/frontend/src/app/plugins/browser-ui.d.ts`. Do not copy it. The ng-packagr
build of plugin `ui/` entries is not available yet; until then the package `./ui`
subpath serves the `shared` build, without the component.

## What stays outside the component folders

| File | Place |
|:--|:--|
| Routes, menu, list of the plugins of a page, boot wiring, i18n of the core | `src/frontend` |
| What a plugin adds to a page (`panels.ts`), its provider (`provide.ts`) and its texts (`i18n/`) | `plugins/<id>/src/ui` (reference: `plugins/git`) |
| Plugin backend, shared models, registration metadata | `plugins/<id>/src/{backend,shared}` |

Code in `src/ui` or `plugins/*/src/ui` never imports from `src/frontend`: take API
base, token and ids as inputs or injection tokens.

## Folder shape

Copy the structure of `src/ui/harness/chat/harness-rewind-confirm` (its class, folder and file
names predate the naming rules below: take the structure, not the names). `<name>` follows
File and folder names:

- `<name>.component.ts`: `@Dynamic()`, standalone, `OnPush`, selector
  `ngx-decaf-harness-...`, `templateUrl`, `styleUrl`.
- `<name>.component.html`, `<name>.component.scss`.
- `theme.ts`: `I...Theme` interface plus a `const ... as const satisfies I...Theme` class map.
- `<name>.component.spec.ts`: see `decaf-angular-testing`.
- `README.md`.
- One `export { ... } from` line in the entry's `public-api.ts` (`plugins/<id>/src/ui`
  or the `src/ui` entry).

## File and folder names

Owner rule, 2026-12-22. The path already says where you are: the repository is the harness and the
folder says which plugin. A component folder and every file in it (`.component.ts`, `.html`, `.scss`,
`.spec.ts`, `theme.ts`, `README.md`) never repeat `harness` or the plugin name. Inside a plugin a
component is named only by what it is: `card`, `list`, `item`, `settings`, `models`.

Class names do not change with it: a class is its path written out. `Dcf` is our prefix, then the repository
(`Harness`), the plugin as its folder is named (`Providers`, not `Provider`), what it is (`List`) and the type
(`Component`).

| File | Class |
|:--|:--|
| `plugins/providers/src/ui/components/list/list.component.ts` | `DcfHarnessProvidersListComponent` |
| `plugins/providers/src/ui/components/models/models.component.ts` | `DcfHarnessProvidersModelsComponent` |
| `plugins/core/src/ui/components/settings/card/card.component.ts` | `DcfHarnessSettingsCardComponent` |

The core plugin serves every plugin, so its classes leave `Core` out and take the folder that groups them (`settings`).

- Applies to everything created from now on. Existing folders and files are renamed gradually, not as a task of its
  own. Existing paths cited in the harness skills predate the rule: read them, do not copy their names.
- This rule wins over the `decaf-*` skills for folder and file names.

## Naming

Owner rule, 2026-12-21. Applies to every class created from now on under
`src/ui` and `plugins/*/src/ui`:

- Prefix: `DcfHarness` (`DcfHarnessBoardPageComponent`,
  `DcfHarnessTerminalComponent`), never a bare `Harness*`, `Genui*`, `AtFile*`
  or an unprefixed name.
- Suffix by Angular type: `Component`, `Directive`, `Service`, `Pipe`, `Guard`.
  A screen built as a component in `src/ui` is still a `Component`
  (`DcfHarnessBoardPageComponent`, not `HarnessBoardPage`); the `Page` suffix
  belongs to routed pages in `src/frontend` (`decaf-angular-pages`).
- The selector is the kebab name without `Dcf` (`ngx-decaf-harness-board-page`). File names follow
  File and folder names above.
- Interfaces, types and theme constants take no `Dcf`: `I<Name>Theme`,
  `<name>Theme` (`decaf-angular-component`).

Do not rename existing classes to this rule (no retroactive rename yet): they
are public API, and the rename is planned as its own task. Existing names on
2026-12-21: 41 `Harness*`, 16 `Genui*`, 4 `AtFile*`, plus `TerminalComponent`,
`SlotOutletComponent`, `OpenWithButtonComponent`, `BrowserPanelComponent`,
`GraphCanvas`, `RunGraphMini`; 15 of them also lack the type suffix. The
`DcfChat*`/`DcfAgent*` classes already comply and stay as they are.

## Styling

- Tailwind utilities only, in `theme.ts` or the template. No BEM or semantic class
  names, no `styles:` metadata, no `style` attributes, no hex/rgb.
- Colours: `var(--dcf-harness-*)` tokens from `src/ui/harness/styles/tokens.css`
  (they flip under `.dcf-palette-dark`), or Tailwind palette tokens with the
  `dark:` pair. Never `prefers-color-scheme`.
- New classes and hooks use the `dcf-` prefix. Library components before native elements.
- **A library component is changed only through variables.** Our `.css` and `.scss` files never restyle an input,
  select, checkbox, button, card, menu or `ion-*` element: set the variable it reads, in
  `src/ui/harness/styles/variables.css` or `tokens.css`. When no variable serves, the change belongs in the library.
  Rules about how something looks are only for components of ours.

## Before reporting done

- No model or interface repeats one of `src/shared`; no component repeats one we have; every new
  component was told to the owner, with the reason.
- Component is in the folder the table above gives, exported from its entry, and
  `src/frontend` imports it by `@decaf-ts/harness-<id>/ui` or the `@harness/*` alias.
- The spec actually ran: check its name in the runner output
  (`npm run test:frontend`). `src/frontend/tsconfig.spec.json` does not include
  every `src/ui/harness` spec.
- Frontend typecheck and `npm run lint` pass.
- The UI was looked at in the running application, light and dark, wide and 390 px. The result goes in the report in words; the
  screenshot is deleted, never committed nor left on disk.
