---
components:
  - selector: ngx-decaf-header
    intent: App top bar with menu/back buttons, title, projected start/end slots, search, theme and language toggles.
    triggers: [cabeçalho do app, top bar, barra superior, app header, cabeçalho de navegação]
    notFor:
      - when: the whole application shell with side menu and outlet
        use: ngx-decaf-shell
      - when: the navigation menu itself
        use: ngx-decaf-menu
  - selector: ngx-decaf-shell
    intent: Application shell with split-pane side menu, shared header and router outlet.
    triggers: [shell do app, app shell, casca da aplicação, layout principal do app, menu lateral com roteador]
    notFor:
      - when: only the top bar is needed
        use: ngx-decaf-header
      - when: a standalone sidebar menu
        use: ngx-decaf-menu
---

# structure

## Example

```html
<ngx-decaf-header
  title="Dashboard"
  [showMenuButton]="true"
  (showMenuButtonChange)="onMenu($event)"
>
  <span slot="start">Left</span>
  <span slot="end">Right</span>
</ngx-decaf-header>

<ngx-decaf-shell [model]="shellModel" />
```

## Common mistakes

- The shell also forwards `menuTop` to its menu: content above the item list, which stays.
- The header imports no Ionic component: do not reintroduce `ion-*` elements there.
- Header built-in DOM order is fixed: menu toggle, back button, `slot="start"`, title, `slot="end"`, search, theme toggle, language toggle.
- A string `backButtonLink` navigates through `Router`; only an unset link calls `Location.back()`.
- Content places of the shell (both direct children of `ngx-decaf-shell`): `menuMain` replaces the menu item list, and an `@if` that is off brings the list back; `main` replaces the content outlet and must bring its own `ion-router-outlet` (keep it always present; an `@if` that is off leaves the content empty).
- The shell renders no `ion-app`; the application root owns the single Ionic root element.
- A `ShellModel.menu.filterHandler` is a runtime function and cannot come from a serialized repository record: pass a `ShellModel` instance through `[model]`.
- A `modelId` read pins the inherited operation to `read`.
- In the shell, any active route operation shows the header back button and hides the menu button (except `read` without an id); the shell drives both from `NgxMenuService.operation()`/`modelId()`.
- `ShellMenu` forwards `fixedOnly`, `hoverable`, `collapseButtonPosition` (`inline` default) and `borders` (`all` default; inline resolves `all` to `bottom`) to the imenu; the saved `collapsed`/`fixed` choice lives in `NgxStorage` (`dcf-menu-state`) and is restored after a reload at desktop widths (also with `hoverable: false`).
- On desktop the content clears the rail through `--dcf-sidebar-width`; override menu colours and widths with the menu tokens (`decaf-angular-styling`, `references/menu-theming.md`).
- `ShellModel.inset` (default `false`; `new ShellModel({ inset: true })`) draws the page as an inset panel on the desktop split pane only (below `ShellMenu.when` it does not exist): the split pane paints the frame, the menu follows the frame colour (a consumer `--dcf-menu-background` still wins) with no vertical edge, and the content column becomes the page-coloured panel clipped around the header. Override `--dcf-shell-inset-gap` (0.5rem), `--dcf-shell-inset-radius` (0.5rem) and `--dcf-shell-inset-frame-color` on `:root` or above the split pane. A menu placed inside the page keeps the page background.
- The header menu toggle is hidden inside a visible `ion-split-pane`; the side menu keeps its own pin control there.

## Accessibility

**Built in:** The header composes library primitives (`ngx-decaf-button`, searchbar, toggles) that carry translated labels; the shell provides the `ion-router-outlet` content column and the split-pane structure. In the inset mode the panel keeps a visible outline in forced-colors mode.

**You must provide:** Translated `title` and menu/back labels, meaningful content inside the `start`/`end` slots, and route `showMenu`/`showHeader` flags as intended.

## API

<!-- api:start -->
### `ngx-decaf-header`

Class `DcfHeaderComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `backButtonLink` | `string \| (() => void) \| undefined` | `undefined` | no |
| `className` | `string` | `''` | no |
| `menuId` | `string \| undefined` | `undefined` | no |
| `searchBreakpoint` | `'always' \| 'lg' \| 'xl'` | `'xl'` | no |
| `showBackButton` | `boolean` | `false` | no |
| `showLangButton` | `false \| 'icon' \| 'full'` | `'icon'` | no |
| `showMenuButton` | `boolean` | `true` | no |
| `showSearch` | `boolean` | `true` | no |
| `showThemeButton` | `boolean` | `true` | no |
| `theme` | `Partial<IHeaderTheme>` | — | no |
| `title` | `string \| undefined` | `undefined` | no |
| `uid` | `string` | `''` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `showMenuButtonChange` | `boolean` |
| `showSearchChange` | `boolean` |
| `showThemeButtonChange` | `boolean` |

### `ngx-decaf-shell`

Class `DcfShellComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `_data` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` | — | no |
| `_query` | `M[]` | `[]` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `filter` | `AttributeOption<M> \| undefined` | — | no |
| `filterBy` | `string` | `''` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `indexes` | `string[]` | `[]` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `limit` | `number` | `10` | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `name` | `string` | `''` | no |
| `notification` | `InputSignalWithTransform<boolean, boolean \| undefined>` | `true` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `pk` | `string` | `''` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `sortBy` | `string` | `''` | no |
| `sortDirection` | `OrderDirection` | `OrderDirection.DSC` | no |
| `start` | `number` | `0` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<IShellTheme>` | — | no |
| `title` | `string` | `''` | no |
| `transactionHandler` | `NgxTransactionHandler<M> \| undefined` | `undefined` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `_dataChange` | `M \| M[] \| KeyValue \| KeyValue[] \| undefined` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
| `indexesChange` | `string[]` |
| `initializedChange` | `boolean` |
| `isDarkModeChange` | `boolean` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `paramsChange` | `{}` |
| `pkChange` | `string` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [header README](../../../src/lib/components/structure/header/README.md) and the [shell README](../../../src/lib/components/structure/shell/README.md).
