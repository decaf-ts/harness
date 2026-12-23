---
name: harness-ui-contrib
description: Add live decaf harness UI contributions with metadata-first decorators (@panel, @page, @flow, @theme, @locale, @uion). Use when adding a panel, page, lifecycle step, theme, locale namespace, or UI event to a harness plugin without editing the host.
---

# Harness UI contributions

Use this when a request changes what the running harness shows: a panel, a
route, a boot/session step, a theme, translations, or a click/render handler.

Decorator metadata **is** the registration. The plugin entry imports the
decorated class; the loader v2 scans exported classes at activation, validates,
and publishes them to the catalog. No host page edit, no rebuild. Disabling the
plugin unwinds the contributions on the next catalog revision.

> What the web client draws today: it does not mount plugin panels, pages or themes generically. A published
> plugin reaches the server catalog; verify there and say so to the requester. A settings section is not a
> contribution of a published plugin: the application builds its settings pages from its own plugins.

> Loading this skill does not grant permission to install or enable a plugin.
> Enabling runs code in the harness process (process trust); `harness_plugins`
> enable/install is approval-gated.

## 1. Choose the smallest contribution

| Request | Decorator | Package file | Catalog list |
|---|---|---|---|
| Add a card/tab/overlay | `@panel` | `src/shared/*-panel.model.ts` | `panels` |
| Add a route/nav screen | `@page` | `src/shared/*-page.model.ts` | `pages` |
| Run something at boot/session | `@flow` | `src/shared/*-flow.model.ts` | `flow` |
| Add a stylesheet theme | `@theme` (or `ctx.registerTheme`) | `theme/<id>.css` | `theme` |
| Add a translation namespace | `@locale` | `src/shared/*-locale.model.ts` | `locales` |
| Handle a UI event | `@uion` | on the model field | metadata only |

## 2. Slots are a frozen vocabulary

`@panel.slot` must start with one of these roots. Dotted descendants are
allowed (`sidebar.right.pane.tab`); a new root needs a plugin `apiVersion`
minor bump, not a host edit.

| Root slot | Renders | Use for |
|---|---|---|
| `sidebar` | App sidebar and descendants | lists, inspectors |
| `dock` | Bottom dock | shortcuts, status, quick actions |
| `chat-region` | Inside the chat surface | composer-adjacent tools |
| `pages` | Routed page region | full screens (prefer `@page`) |
| `desktop.overlay` | Floating layer (`layer`, `position`, `z`) | pets, HUD, wallpaper |

Panels in one slot are ordered by `order`, then `weight` (Angular client), then
`id`. Re-registering the same `kind:id` from one plugin replaces the entry;
different plugins partition by `pluginId` and both entries survive, so namespace
ids with the plugin id and use `order`/`weight` for placement.

## 3. Decorator surface (v2)

```ts
import {
  panel, page, flow, theme, locale,
  type PluginContribution,
} from "@decaf-ts/ui-decorators/plugin";
```

| Decorator | Required | Optional (common) | Defaults |
|---|---|---|---|
| `@panel` | `id`, `slot`, `description` | `title`, `label`, `location`, `order`, `weight`, `width` (`auto`/`sm`/`md`/`lg`/CSS), `layer` (`content`/`over`/`under`), `position` (`top`/`right`/`bottom`/`left` px), `z`, `collapsible`, `movable`, `pointerEvents`, `component`, `props` | `component` = class name |
| `@page` | `path`, `description` | `id`, `title`, `label`, `location`, `order`, `component`, `props` | `id` = `path`; `component` = class |
| `@flow` | `phase`, `description` | `id`, `title`, `label`, `location`, `order`, `component`, `props` | phase is `boot-before`, `boot-after`, `before-home`, `after-home`, `session-start`, `session-end`, `shutdown`; `id` = `phase:component` |
| `@theme` | `name`, `stylesheets[]`, `description` | `id`, `title`, `label`, `location`, `order` | `id` = `name` |
| `@locale` | `namespace`, `files[]`, `description` | `id`, `title`, `label`, `location`, `order` | `id` = `namespace` |
| `@uion` | `event`, handler factory | `@uionclick`, `@uionrender` | events: `render`, `initialize`, `handleClick`, `refresh` |

`title` and `@uielement` labels are **i18n keys**, not display text.
`description` is plain prose: the harness engine renders every contribution,
with its label and description, into the generated plugin README. Supply both;
never hand-maintain a contribution list in the package README.

## 4. Template: panel model

```ts
// src/shared/notes-panel.model.ts
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel, uion } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";

const onClick = () => (): void => {
  // handler body; runs in the rendered component
};

@panel({
  id: "notes.sidebar",
  slot: "sidebar.right.pane.tab",
  title: "notes.title",
  description: "Lists notes and opens the selected note.",
  order: 10,
  weight: 1,
  width: "md",
  collapsible: true,
})
@uimodel("ngx-decaf-crud-form", { class: "notes-panel" })
@model()
export class NotesPanelModel extends Model {
  constructor(data?: ModelArg<NotesPanelModel>) {
    super(data);
  }

  @prop()
  @uielement("ngx-decaf-crud-field", { label: "notes.field.title" })
  @uion("handleClick", onClick)
  title = "";
}
```

`@uion` takes a **factory**: `() => (instance, renderEngine) => result`.

## 5. Other kinds

```ts
@page({ path: "notes", title: "notes.nav", order: 20 })
export class NotesPageModel extends Model {}

@flow({ phase: "after-home", order: 30 })
export class NotesWarmupModel extends Model {}

// A theme is data + CSS: no ThemeModel/createThemeModel and no
// `*-theme.model.ts`; the visuals live in theme/notes-dark.css.
@theme({ name: "notes-dark", stylesheets: ["./theme/notes-dark.css"] })
export class NotesTheme {}

@locale({ namespace: "notes", files: ["./locale/{lang}.json"] })
export class NotesLocale {}

// A generator is a build-time contribution for the doc pipeline: it is not
// part of the client catalog. Declare the `generator` capability in the
// manifest; `id` defaults to `${phase}:${handler}` and `handler` to the class
// name.
@generator({ phase: "after-parse" })
export class NotesDocletGenerator {}
```

Asset references resolve relative to the plugin package
(`./theme/x.css` -> `/plugins/<id>/theme/x.css`); `theme:`, `assets:`,
`locale:`, and `ui:` prefixes select a root; absolute/root-relative URLs pass
through.

## 6. Entry and manifest

```ts
// src/shared/plugin.ts
import { defineBundle } from "@decaf-ts/harness-plugin-sdk";
import { NotesLocale } from "./notes-locale.model.js";
import { NotesPageModel } from "./notes-page.model.js";
import { NotesPanelModel } from "./notes-panel.model.js";
import { NotesTheme } from "./notes-theme.js";

export const notesBundle = defineBundle({
  name: "notes",
  contributions: [NotesPanelModel, NotesPageModel, NotesTheme, NotesLocale],
});
export default notesBundle;
```

```jsonc
// package.json — decaf.plugin manifest
"decaf": { "plugin": {
  "apiVersion": 2,
  "id": "notes",
  "capabilities": ["panels", "models"],
  "entry": "./dist/index.js"
} }
```

Every export the entry imports is scanned; nothing else needs to be listed.

## 7. Example prompt and result

Prompt: *"Add a Notes panel to the sidebar with an editable title."*

Write `notes-panel.model.ts` (section 4), import it from the entry, rebuild.
After install + enable, `GET /plugins/ui-contributions` gains:

```json
{ "panels": [{ "kind": "panel", "id": "notes.sidebar",
  "pluginId": "notes", "slot": "sidebar.right.pane.tab",
  "component": "NotesPanelModel", "order": 10, "weight": 1 }] }
```

and disable removes it from the catalog.

## 8. Verify cheaply

```ts
import {
  assertContribution, createMockPluginContext, runBundle,
} from "@decaf-ts/harness-plugin-sdk/testing";
import { notesBundle } from "../src/shared/plugin.js";

const context = createMockPluginContext({ pluginId: "notes" });
const { catalog } = await runBundle(notesBundle, context);
assertContribution(catalog, { kind: "panel", id: "notes.sidebar" });
context.disposeAll(); // registry is empty again
```

Runtime: `harness_inspect` (plugins/skills), `GET /plugins/ui-contributions`,
and the outlet itself. A contribution must be gone within one catalog revision
after disable.

## 9. Gotchas

- Renderable models need `@model()` + `@uimodel(...)`; fields use `@prop()`
  (or `@column()` only when validation/persistence requires it); ids use `@pk()`.
- In for-angular, `@uielement` tags are `ngx-decaf-*` (or project-local
  components), never HTML primitives; `label` is required and is an i18n key.
- Do not edit the host shell or the slot vocabulary; extend by decoration only.
- Same `kind` + `id` replaces the previous entry within one plugin; across
  plugins the contribution key includes `pluginId`, so both entries survive.
  Namespace ids with the plugin id and use `order`/`weight` for placement.
- Keep `theme/<id>.css`, i18n, and asset files inside the package `files` list.

Composes with the with-ai skills `ui-decorators-ui-models`, `ui-decorators`,
`for-angular-components`, and `core-model-decoration`; load one only when the
task needs its extra depth.

Token budget: answer from sections 1-6; read sections 7-9 only to verify or
debug. Stay under ~1.5k tokens of skill context for a single contribution.
