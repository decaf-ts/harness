---
components:
  - selector: ngx-decaf-theme-toggle-button
    intent: Round icon button that toggles the light/dark palette through NgxMediaService.
    triggers: [alternar tema, theme toggle, modo escuro, dark mode switch, botão de tema]
    notFor:
      - when: switching the interface language
        use: ngx-decaf-lang-toggle-button
  - selector: ngx-decaf-lang-toggle-button
    intent: Language selector button and dropdown that switches the active translation catalog and persists the choice.
    triggers: [alternar idioma, language toggle, seletor de idioma, mudar idioma, trocar linguagem]
    notFor:
      - when: switching the light/dark theme
        use: ngx-decaf-theme-toggle-button
---

# theme and language toggles

## Example

```html
<ngx-decaf-theme-toggle-button [borders]="true" />

<ngx-decaf-lang-toggle-button
  mode="icon"
  [languages]="[{ code: 'en', label: 'English' }, { code: 'pt', label: 'Português' }]"
/>
```

## Common mistakes

- Theme state lives in `NgxMediaService`, not in the button; do not add local state or a `color` input.
- `fill` must keep overriding the border-driven default (`outline` when bordered, `clear` otherwise).
- On the language toggle, `borders` applies to `icon` mode only, and each `code` must have a loaded translation catalog.
- Language storage writes are wrapped in try/catch on purpose; do not remove the guard.

## Accessibility

**Built in:** The theme toggle switches its translated `aria-label` (`to_light` / `to_dark`) with the active theme; the language toggle binds `aria-expanded` on its trigger and closes on Escape or outside interaction; both are built on `ngx-decaf-button`.

**You must provide:** The language list with endonym labels, and loaded `en`/`pt` catalogs for every code you offer.

## API

<!-- api:start -->
### `ngx-decaf-theme-toggle-button`

Class `DcfThemeToggleButtonComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `borders` | `boolean` | `false` | no |
| `className` | `string` | `''` | no |
| `darkIcon` | `string` | `'moon'` | no |
| `fill` | `ElementFill \| undefined` | — | no |
| `lightIcon` | `string` | `'sun'` | no |
| `shape` | `ElementShape` | `'round'` | no |
| `size` | `ButtonSize` | `'default'` | no |
| `theme` | `Partial<IThemeToggleTheme>` | — | no |

### `ngx-decaf-lang-toggle-button`

Class `DcfLangToggleButtonComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `borders` | `boolean` | `false` | no |
| `className` | `string` | `''` | no |
| `fill` | `ElementFill \| undefined` | — | no |
| `languages` | `LangToggleOption[]` | `[ { code: 'en', label: 'English' }, { code: 'pt', label: 'Português' }, ]` | no |
| `mode` | `'icon' \| 'full'` | `'icon'` | no |
| `shape` | `ElementShape` | `'round'` | no |
| `size` | `ButtonSize` | `'default'` | no |
| `theme` | `Partial<ILangToggleTheme>` | — | no |

<!-- api:end -->

## More

See the [theme-toggle README](../../../src/lib/components/utils/theme-toggle/README.md) and the [lang-toggle README](../../../src/lib/components/utils/lang-toggle/README.md).
