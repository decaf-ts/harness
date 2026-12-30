# empty

`<ngx-decaf-harness-settings-empty>` (`DcfHarnessSettingsEmptyComponent`): the empty state for the inside of a card or
of a framed section. It is the library empty state without its own border, fill and shadow. **Every plugin screen uses
it**; `tests/unit/structure/settings-empty-state.test.ts` refuses `ngx-decaf-empty-state` in a plugin template.

- Inputs: `title` and `subtitle` (text or translation key), `icon`, `showIcon`, `theme`, `className`.
- It needs a card or frame around it: alone on a page it has no surface.
- **Do not regress:** `bg-transparent` without `!` stays in the theme; the application styles read that class name.

Spec: `empty.component.spec.ts` (`npm run test:frontend -- "<glob>"`).

## When to use it

The empty state inside a settings card or framed section: no rows yet, nothing matched, a folder
without files. It is the library empty state without its border, fill and shadow.

## Words

vazio, sem dados, nenhum item, lista vazia, nada aqui, empty state, no data, nothing here

## Not for

- A page or section with no card or frame around it: wrap it in `ngx-decaf-harness-settings-card` or `ngx-decaf-section`.
- A loading wait: `ngx-decaf-harness-settings-card` has `loading`.
- A status or warning banner: the library `ngx-decaf-alert`.

## Example

```html
<ngx-decaf-harness-settings-empty
  title="settings.skills.empty.title"
  subtitle="settings.skills.empty.subtitle"
  icon="folder-open"
/>
```

## Common mistakes

- Never use `ngx-decaf-empty-state` in a plugin template; `tests/unit/structure/settings-empty-state.test.ts` refuses it.
- Alone on a page it has no surface: it needs the card or frame around it.
- Keep `bg-transparent` without `!` in the theme; the application styles read that class name.

## Accessibility

**Built in:** `title` and `subtitle` render as text (or translation keys) and the icon is
decorative, hidden when `showIcon` is false. **You must provide:** a translated title and subtitle
that say what is missing and, when useful, the next step, and the card or framed section around it.

## API

<!-- api:start -->
**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `""` | no |
| `icon` | `string` | `"folder-open"` | no |
| `locale` | `string` | `""` | no |
| `refreshing` | `boolean` | `false` | no |
| `showIcon` | `boolean` | `true` | no |
| `subtitle` | `string` | `""` | no |
| `theme` | `Partial<IHarnessSettingsEmptyTheme>` | — | no |
| `title` | `string` | `""` | no |
| `uid` | `string` | `'dcf-harness-settings-empty-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

<!-- api:end -->
