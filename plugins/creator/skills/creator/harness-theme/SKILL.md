---
name: harness-theme
description: Add a scoped plugin theme to the decaf harness as data plus CSS. Use when changing colors, surfaces, borders, radius, spacing, or typography for one plugin without leaking styles into the host.
---

# Harness plugin themes

Use this when a request changes how part of the harness looks and the change
belongs to a plugin, not the host. A theme is **data plus CSS**, not a model or
wrapper class: the contribution is
`{ kind: "theme", id, name, stylesheets: string[] }`, and all visuals live in
`theme/<id>.css`. The host applies each stylesheet as an ordered
`<link data-plugin data-theme data-plugin-id data-theme-id rel="stylesheet">`
after the core token layer and removes it when the plugin disables.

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
| `name` | yes | Theme name exposed to users; also the `data-theme` value |
| `stylesheets` | yes | Non-empty list of stylesheet references |
| `id` | no | Contribution id; defaults to `name` |
| `order` | no | Catalog ordering; defaults to last |

## 2. Active theme and token allowlist (binding)

A theme may restyle the host only while it is the active theme. The client
`ThemeService` sets `html[data-harness-plugin-theme="<themeId>"]` through
`activateTheme(id)` (or `setActiveTheme(id | name)`); `deactivateTheme()` clears
it and switching replaces it, so exactly one theme's host-token overrides apply
at a time. A compliant stylesheet:

- scopes every host-token override under
  `:root[data-harness-plugin-theme="<themeId>"]` and never emits an unscoped
  `:root` block;
- overrides only the allowlisted host token families `--dsw-alias-*` and
  `--dsh-*`;
- keeps plugin-private tokens (`--ds-plugin-<id>-*`) and plugin-owned DOM rules
  under `[data-plugin-id="<id>"]`.

`theme-token-policy.ts` owns that policy: `HOST_THEME_TOKEN_FAMILIES` /
`HOST_THEME_TOKEN_ALLOWLIST`, the activation-selector helpers
(`activeThemeRootSelector`, `isActiveThemeRootSelector`), and
`validateThemeCss(css, { themeId, pluginId? })`, which returns deterministic
`unscoped-root`, `non-allowlisted-token`, and
`host-token-outside-active-selector` findings. Run it before shipping a theme.

The `html[data-harness-plugin-theme]` selector is the security boundary, not
just a style convention: CSS can restyle the whole shell, so an unscoped or
non-allowlisted override is a defect.

## 3. Token map

Override the allowlisted host tokens while active, and expose plugin-private
tokens under `[data-plugin-id]` for the plugin's own components.

| Purpose | Allowlisted host token | Plugin-private token (optional) |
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

Always give a literal fallback when reading a host token, because it may not
exist in every theme: `color: var(--ds-plugin-notes-text, #111827);`.

## 4. Template: `theme/<id>.css`

```css
/* theme/notes-dark.css — host tokens only while this theme is active */
:root[data-harness-plugin-theme="notes-dark"] {
  --dsw-alias-bg-base: #0f1117;
  --dsw-alias-surface-raised: #171a23;
  --dsw-alias-label-primary: #e6e8ef;
  --dsw-alias-label-secondary: #9aa3b2;
  --dsw-alias-border-l3: #2a3040;
  --dsw-alias-state-business-primary: #7c5cff;
}

/* Plugin-owned DOM and plugin-private tokens */
[data-plugin-id="notes"] {
  --ds-plugin-notes-radius: var(--dsw-radius-md, 0.5rem);
}

[data-plugin-id="notes"] .notes-panel {
  background: var(--dsw-alias-surface-raised);
  color: var(--dsw-alias-label-primary);
  border: 1px solid var(--dsw-alias-border-l3);
  border-radius: var(--ds-plugin-notes-radius);
}

[data-plugin-id="notes"] .notes-panel button {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-state-business-primary);
}
```

Pair the theme with a panel component that uses the host tokens and
`[data-plugin-id]` scope, not host classes:

```ts
@panel({ id: "notes.sidebar", slot: "sidebar", title: "notes.title" })
@uimodel("ngx-decaf-crud-form", { class: "notes-panel" })
class NotesPanelModel extends Model {}
```

## 5. Reference resolution

`PluginAssetResolver` resolves every stylesheet under the plugin package:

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

Add `theme/notes-dark.css` (section 4), register the theme as data in
`src/backend/index.ts` (or add `@theme` on `NotesTheme`), rebuild. After enable,
`GET /plugins/ui-contributions` gains:

```json
{ "theme": [{ "kind": "theme", "id": "notes-dark",
  "pluginId": "notes", "name": "notes-dark",
  "stylesheets": ["./theme/notes-dark.css"] }] }
```

and the document gains
`<link rel="stylesheet" data-plugin="notes" data-theme="notes-dark" ...>` plus
`html[data-harness-plugin-theme="notes-dark"]` while the theme is active.
Disable removes the link and clears the active attribute on the next reconcile.

## 7. Verify cheaply

- Policy: `validateThemeCss(css, { themeId, pluginId })` has no findings.
- Catalog: `theme` contains the id and stylesheet list.
- DOM: `html[data-harness-plugin-theme]` is the theme id; the link has
  `data-plugin-id` = plugin id.
- Visual: the plugin surface uses the plugin tokens; host surfaces change only
  while this theme is active.
- Disable: `ThemeService.appliedStylesheetCount` drops, the link and the
  `data-harness-plugin-theme` attribute are gone.

## 8. Gotchas

- Host overrides only apply while the theme is active; the `data-plugin-id` is
  the **plugin id**, not the theme name.
- Do not emit an unscoped `:root` block or override non-allowlisted host
  tokens; `validateThemeCss` rejects both.
- A theme with no stylesheet fails decoration; a missing file logs a load
  warning and is skipped, so verify the file is in `files`.
- Do not restyle the shell from a plugin theme; if the request is global, it is
  a host change, not a plugin theme.
- Dark and light variants are separate theme contributions with separate
  names; use `setActiveTheme(name)` to select one.

Token budget: sections 1-4 cover a theme change; read 5-8 only to verify or
debug. Stay under ~1.2k tokens of skill context per theme.
