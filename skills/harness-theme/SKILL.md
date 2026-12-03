---
name: harness-theme
description: Add a scoped plugin theme to the decaf harness with @theme and CSS custom properties. Use when changing colors, surfaces, borders, radius, spacing, or typography for one plugin without leaking styles into the host.
---

# Harness plugin themes

Use this when a request changes how part of the harness looks and the change
belongs to a plugin, not the host. A theme is a stylesheet contribution: the
`@theme` decorator names it and lists the files; `ThemeService` attaches them as
`<link data-plugin="<id>" data-theme="<name>">` after the core token layer and
removes them when the plugin disables.

> Loading this skill does not grant permission to enable a plugin; enabling is
> process trust and approval-gated.

## 1. Decorator

```ts
import { theme } from "@decaf-ts/ui-decorators/plugin";

@theme({
  name: "notes-dark",
  stylesheets: ["./theme/notes-dark.css"],
})
export class NotesTheme {}
```

| Option | Required | Meaning |
|---|---|---|
| `name` | yes | Theme name exposed to users; also the `data-theme` value |
| `stylesheets` | yes | Non-empty list of stylesheet references |
| `id` | no | Contribution id; defaults to `name` |
| `order` | no | Catalog ordering; defaults to last |

The contribution id is `name` unless set. The manifest needs
`"capabilities": ["theme"]`.

## 2. Scoping rules (binding)

Plugin CSS may only style the plugin's own surface and may only set its own
custom properties:

- Selector root: `[data-plugin="<plugin-id>"][data-theme="<theme-name>"]`.
- Set only `--ds-plugin-<plugin-id>-*` custom properties.
- Read core tokens (`--dsw-*`) as values, never redefine them globally.
- No `!important`; no `:root`, `html`, `body`, or bare element selectors.
- No remote imports, font URLs, or network loads; ship the CSS in the package.
- Keep assets under `theme/` (or `assets/`) and list them in the package
  `files` array.

## 3. Token map

Consume the core tokens and expose plugin tokens for the plugin's components.

| Purpose | Core token to read | Suggested plugin token |
|---|---|---|
| Accent / primary action | `--dsw-alias-state-business-primary` | `--ds-plugin-notes-accent` |
| Raised surface | `--dsw-alias-surface-raised` | `--ds-plugin-notes-surface` |
| Page background | `--dsw-alias-bg-base` | `--ds-plugin-notes-bg` |
| Primary text | `--dsw-alias-label-primary` | `--ds-plugin-notes-text` |
| Secondary text | `--dsw-alias-label-secondary` | `--ds-plugin-notes-text-muted` |
| Subtle border | `--dsw-alias-border-l3` | `--ds-plugin-notes-border` |
| Hover fill | `--dsw-alias-interactive-bg-hover` | `--ds-plugin-notes-hover` |
| Radius | `--dsw-radius-md` | `--ds-plugin-notes-radius` |
| Spacing | `--dsw-alias-spacing-xs` | `--ds-plugin-notes-gap` |
| Font | `--dsw-font-family` | `--ds-plugin-notes-font` |

Always give a literal fallback, because the host token may not exist in every
theme: `color: var(--ds-plugin-notes-text, #111827);`.

## 4. Template: stylesheet

```css
/* theme/notes-dark.css */
[data-plugin="notes"][data-theme="notes-dark"] {
  --ds-plugin-notes-bg: #0f1117;
  --ds-plugin-notes-surface: #171a23;
  --ds-plugin-notes-text: #e6e8ef;
  --ds-plugin-notes-text-muted: #9aa3b2;
  --ds-plugin-notes-border: #2a3040;
  --ds-plugin-notes-accent: #7c5cff;
  --ds-plugin-notes-radius: var(--dsw-radius-md, 0.5rem);
}

[data-plugin="notes"][data-theme="notes-dark"] .notes-panel {
  background: var(--ds-plugin-notes-surface);
  color: var(--ds-plugin-notes-text);
  border: 1px solid var(--ds-plugin-notes-border);
  border-radius: var(--ds-plugin-notes-radius);
}

[data-plugin="notes"][data-theme="notes-dark"] .notes-panel button {
  color: var(--ds-plugin-notes-text);
  background: var(--ds-plugin-notes-accent);
}
```

Pair the theme with a panel component that uses the plugin tokens, not host
classes:

```ts
@panel({ id: "notes.sidebar", slot: "sidebar", title: "notes.title" })
@uimodel("ngx-decaf-crud-form", { class: "notes-panel" })
class NotesPanelModel extends Model {}
```

## 5. Reference resolution

`ThemeService` resolves every stylesheet through `PluginAssetResolver`:

| Reference | Resolves to |
|---|---|
| `./theme/notes-dark.css` | `/plugins/notes/theme/notes-dark.css` |
| `theme:notes-dark.css` | same, explicit root |
| `assets:logo.svg` | `/plugins/notes/assets/logo.svg` |
| `/assets/...`, `https://...` | unchanged |
| `./locale/{lang}.json` (for `@locale`) | language-substituted file |

References are revisioned so a catalog refresh busts the browser cache. Keep the
relative form (`./theme/...`) unless you need an explicit root.

## 6. Example prompt and result

Prompt: *"Give the Notes panel a dark theme."*

Add `theme/notes-dark.css` (section 4), add `@theme` on `NotesTheme` in
`src/shared/`, import it from the entry, rebuild. After enable,
`GET /plugins/ui-contributions` gains:

```json
{ "theme": [{ "kind": "theme", "id": "notes-dark",
  "pluginId": "notes", "name": "notes-dark",
  "stylesheets": ["./theme/notes-dark.css"] }] }
```

and the document gains
`<link rel="stylesheet" data-plugin="notes" data-theme="notes-dark" ...>`.
Disable removes the link on the next reconcile.

## 7. Verify cheaply

- Catalog: `theme` contains the id and stylesheet list.
- DOM: the link has `data-plugin` = plugin id and `data-theme` = theme name.
- Visual: the plugin surface uses the plugin tokens; host surfaces are
  unchanged.
- Disable: `ThemeService.appliedStylesheetCount` drops and the link is gone.

## 8. Gotchas

- `data-plugin` is the **plugin id**, not the theme name.
- A theme with no stylesheet fails decoration; a missing file logs a load
  warning and is skipped, so verify the file is in `files`.
- Do not restyle the shell from a plugin theme; if the request is global, it is
  a host change, not a plugin theme.
- Dark and light variants are separate `@theme` contributions with separate
  names; use `setActiveTheme(name)` to select one.

Token budget: sections 1-4 cover a theme change; read 5-8 only to verify or
debug. Stay under ~1.2k tokens of skill context per theme.
