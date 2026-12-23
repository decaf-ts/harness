---
name: harness-theme
description: Add a scoped plugin theme to the decaf harness as data plus CSS. Use when changing colors, surfaces, borders, radius, spacing, or typography for one plugin without leaking styles into the host.
---

# Harness plugin themes

Use this when a request changes how part of the harness looks and the change
belongs to a plugin, not the host. A theme is **data plus CSS**, not a model or
wrapper class: the contribution is
`{ kind: "theme", id, name, stylesheets: string[] }`, and all visuals live in
`theme/<id>.css`. The server publishes it in the catalog and serves each file at
`GET /plugins/<id>/theme/<file>`.

> The current web client does not apply plugin stylesheets. Author and verify the contribution, and tell the
> requester that it does not change the screen yet.

> Loading this skill does not grant permission to enable a plugin; enabling is
> process trust and approval-gated.

## 1. Register the theme as data

The default path is imperative registration in the backend entry:

```ts
// src/backend/index.ts
import type { BackendPluginContext } from "@decaf-ts/integrations/plugins";

export function registerBackend(context: BackendPluginContext): void {
  context.effect(
    context.registerTheme({
      kind: "theme",
      id: "notes-dark",
      name: "notes-dark",
      stylesheets: ["./theme/notes-dark.css"],
    })
  );
}
```

The `@theme` decorator remains for compatibility and is equivalent:

```ts
import { theme } from "@decaf-ts/ui-decorators/plugin";

@theme({
  name: "notes-dark",
  stylesheets: ["./theme/notes-dark.css"],
})
export class NotesTheme {}
```

There is no `ThemeModel`, no `createThemeModel`, and no generated
`*-theme.model.ts`; the contribution above is the whole registration. The
`package.json#decaf.plugin` needs `"capabilities": ["panels"]` (`theme` is an
accepted alias that normalizes to `panels`), and `theme/<id>.css` must be listed
in the package `files` array.

| Option | Required | Meaning |
|---|---|---|
| `name` | yes | Theme name exposed to users |
| `stylesheets` | yes | Non-empty list of stylesheet references |
| `id` | no | Contribution id; defaults to `name` |
| `order` | no | Catalog ordering; defaults to last |

## 2. Scope

Keep every rule under your own plugin: `[data-plugin-id="<id>"]`. Never emit an unscoped `:root` block and never
restyle the shell; a global change is a host change, not a plugin theme.

## 3. Tokens

The application tokens are `--dcf-harness-*` (for example `--dcf-harness-alias-surface-canvas`,
`--dcf-harness-alias-text-primary`, `--dcf-harness-alias-border-default`, `--dcf-harness-alias-radius-md`). Keep
plugin-private tokens as `--ds-plugin-<id>-*`, and give a literal fallback when reading a token.

## 4. Template: `theme/<id>.css`

```css
/* theme/notes-dark.css */
[data-plugin-id="notes"] {
  --ds-plugin-notes-radius: var(--dcf-harness-alias-radius-md, 0.5rem);
}

[data-plugin-id="notes"] .notes-panel {
  color: var(--dcf-harness-alias-text-primary, #111827);
  border: 1px solid var(--dcf-harness-alias-border-default, #d1d5db);
  border-radius: var(--ds-plugin-notes-radius);
}
```

## 5. References

A stylesheet reference is relative to the plugin package (`./theme/notes-dark.css`). Keep the file inside `files`.

## 6. Example prompt and result

Prompt: *"Give the Notes panel a dark theme."*

Add `theme/notes-dark.css` (section 4), register the theme as data in
`src/backend/index.ts` (or add `@theme` on `NotesTheme`), rebuild. After enable,
`GET /plugins/ui-contributions` gains:

```json
{ "theme": [{ "kind": "theme", "id": "notes-dark",
  "pluginId": "notes", "name": "notes-dark",
  "stylesheets": ["./theme/notes-dark.css"] }] }
```


## 7. Verify cheaply

- Catalog: `theme` contains the id and stylesheet list.
- `GET /plugins/notes/theme/notes-dark.css` answers the file.
- Disable: the contribution leaves the catalog.

## 8. Gotchas

- A theme with no stylesheet fails decoration; verify the file is in `files`.
- Dark and light variants are separate theme contributions with separate names.

Token budget: sections 1-4 cover a theme change; read 5-8 only to verify or
debug. Stay under ~1.2k tokens of skill context per theme.
