---
components:
  - selector: ngx-decaf-searchbar
    intent: Search input with debounced emissions, clear and cancel handling, shortcut badge and optional window events.
    triggers: [barra de pesquisa, campo de busca, search input, search bar]
    notFor:
      - when: structured filter conditions are built
        use: ngx-decaf-filter
      - when: a choice field is needed
        use: ngx-decaf-select
---

# searchbar

## Example

```html
<ngx-decaf-searchbar
  placeholder="Buscar produtos"
  [debounce]="500"
  (searchEvent)="term.set($event ?? '')"
/>
```

## Common mistakes

- Do not pre-translate `[placeholder]` with a pipe; bind the key or a literal and let the component translate it (or set `[translatable]="false"`).
- `searchEvent` emits `string | undefined`; empty or cleared input emits `undefined`.
- `disableClear` never renders the clear button; `showClearButton` is declared but not read by the template (clear appears while text exists).
- The debounce timer uses `window.setTimeout`, and clearing cancels a pending debounce immediately.
- `queryKeys`, `wrapper` and the deprecated `clearIcon`/`color` are API-compatibility stubs; the component emits values and consumers query.

## Accessibility

**Built in:** the input gets an `aria-label` from the bound placeholder or the translated fallback; clear and cancel buttons have translated labels; Enter is prevented; becoming visible through the global toggle focuses the input; keyboard shortcut focuses and selects the text; the shell shows one focus indicator for the input.
**You must provide:** a placeholder or rely on the translated default; translated `component.searchbar.*` keys; `buttonCancelText` when cancel mode is enabled.

## API

<!-- api:start -->
### `ngx-decaf-searchbar`

Class `DcfSearchbarComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `animated` | `boolean` | `true` | no |
| `autocomplete` | `AutocompleteTypes \| undefined` | `'off'` | no |
| `autocorrect` | `'on' \| 'off'` | `'off'` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `buttonCancelText` | `string` | `'Cancel'` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `clearIcon` | `string \| undefined` | `undefined` | no |
| `col` | `string` | `''` | no |
| `color` | `string \| undefined` | `undefined` | no |
| `debounce` | `number` | `500` | no |
| `disableClear` | `boolean` | `false` | no |
| `disabled` | `boolean` | `false` | no |
| `emitEventToWindow` | `boolean` | `true` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `enterkeyhint` | `'search' \| 'enter' \| 'done' \| 'go' \| 'next' \| 'previous' \| 'send' \| undefined` | `'enter'` | no |
| `events` | `CallbackRegistry` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `inputmode` | `'text' \| 'search' \| 'none' \| 'email' \| 'tel' \| 'url' \| 'numeric' \| 'decimal' \| undefined` | `'search'` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `isVisible` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `placeholder` | `string \| undefined` | `undefined` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `queryKeys` | `string \| string[]` | `'name'` | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `searchIcon` | `string \| undefined` | `'search-outline'` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showCancelButton` | `'always' \| 'focus' \| 'never'` | `'never'` | no |
| `showClearButton` | `'always' \| 'focus' \| 'never'` | `'focus'` | no |
| `showShortcutBadge` | `boolean` | `false` | no |
| `size` | `InputFieldSize` | `'default'` | no |
| `spellcheck` | `boolean` | `false` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<ISearchbarTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `'number' \| 'text' \| 'search' \| 'email' \| 'password' \| 'tel' \| 'url' \| undefined` | `'search'` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |
| `wrapper` | `boolean` | `false` | no |
| `wrapperColor` | `PredefinedColors` | `'primary'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
| `initializedChange` | `boolean` |
| `isDarkModeChange` | `boolean` |
| `isVisibleChange` | `boolean` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `searchEvent` | `string \| undefined` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/searchbar/README.md).
