---
components:
  - selector: ngx-decaf-builder-dashboard
    intent: Editable GridStack dashboard that composes registered dashboard widgets and saves or restores a DashDocument.
    triggers: [dashboard editável, dashboard builder, montar dashboard, editable dashboard, dashboard editor]
    notFor:
      - when: a fixed page grid of cards without drag, resize or persistence
        use: ngx-decaf-grid
      - when: a single read-only chart
        use: ngx-decaf-chart
---

# builder-dashboard

## Example

```html
<ngx-decaf-builder-dashboard
  operation="update"
  [(mode)]="mode"
  [document]="savedDocument()"
  [(cols)]="cols"
  [(gap)]="gap"
  [(density)]="density"
  [(layout)]="layout"
  [(showGrid)]="showGrid"
  [buttonEditPosition]="buttonEditPosition"
  (saveEvent)="save($event)"
  (deletedEvent)="deleted()"
/>
```

## Common mistakes

- `mode` governs the surface: `edit` (default) shows palette, settings, grid lines and save bar; `view` renders the composition through the renderer plus the floating edit button. `operation` keeps only CRUD event semantics; never derive the surface from it.
- Register palette widgets only with `dashcomponent(tag, options)(Component)`; `DcfDashboardCatalogService.palette()` reads the shared registry. There is no `register()` call on the catalog.
- Every widget enters 1 column wide with the catalog `defaultSize.rows` as its height (`defaultSize.cols` is not applied on entry); rows are always unlimited (`maxRow: 0`).
- Restored documents are authoritative for `cols`, and unknown placement tags are dropped on restore.
- In view mode the composition reads the `document` input directly and falls back to the live canvas snapshot; the GridStack element is re-created on an edit → view → edit round trip.
- Closing the editor flips back to `mode="view"` and never emits `saveEvent`. DELETE keeps its whole-dashboard confirmation in either mode.
- Install `gridstack` (optional peer) and import from `@decaf-ts/for-angular/builders`.

## Accessibility

**Built in:** tiles are keyboard-operable (plain arrow keys move one cell, Shift+arrows resize); palette, settings, save bar and the floating edit button are native controls with translated labels; per-tile delete and whole-dashboard delete ask for confirmation; the canvas has a translated `aria-label`; the dark palette follows `enableDarkMode`.
**You must provide:** translated `@dashcomponent()` labels and placement `labelKey` values (plus translation keys for widget `config` props), meaningful widget content, and the persistence/load actions behind `saveEvent` and `document`.

## API

<!-- api:start -->
### `ngx-decaf-builder-dashboard`

Class `DcfBuilderDashboardComponent` · entry `@decaf-ts/for-angular/builders`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `action` | `string \| undefined` | `undefined` | no |
| `allowClear` | `boolean` | `false` | no |
| `allowDuplicates` | `boolean` | `false` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `breakpoint` | `UIMediaBreakPointsType \| string \| undefined` | `UIMediaBreakPoints.MEDIUM` | no |
| `buttonEditPosition` | `BuilderDashboardEditButtonPosition` | `'bottom-right'` | no |
| `buttons` | `ICrudFormButtons \| undefined` | `undefined` | no |
| `card` | `CardSize` | `'blank'` | no |
| `cardBody` | `'default' \| 'small' \| 'blank'` | `'default'` | no |
| `cardType` | `'clear' \| 'shadow'` | `'clear'` | no |
| `childOf` | `string \| undefined` | — | no |
| `children` | `UIModelMetadata[] \| IComponentProperties[] \| FieldDefinition[] \| KeyValue[] \| undefined` | `[]` | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `cols` | `number \| string[]` | `4` | no |
| `deepMerge` | `boolean` | `false` | no |
| `density` | `DashboardDensity` | `'default'` | no |
| `document` | `DashDocument \| undefined` | `undefined` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `flexMode` | `boolean \| undefined` | `undefined` | no |
| `fullscreen` | `boolean` | `false` | no |
| `gap` | `DashboardGap` | `'small'` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `label` | `string \| undefined` | — | no |
| `layout` | `DashboardLayout` | `'float'` | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `match` | `boolean` | `false` | no |
| `method` | `'get' \| 'post' \| 'event'` | `'event'` | no |
| `mode` | `BuilderDashboardMode` | `'edit'` | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `operation` | `string` | `''` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `page` | `number` | `1` | no |
| `pages` | `number \| IPagedComponentProperties[]` | `1` | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `parentForm` | `FormParent \| undefined` | `undefined` | no |
| `path` | `string` | `''` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `rendererId` | `string \| undefined` | `undefined` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `rows` | `number \| string[] \| KeyValue[]` | `0` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `showGrid` | `boolean` | `true` | no |
| `subType` | `string \| undefined` | — | no |
| `target` | `HTMLFormTarget` | `'_self'` | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `updateOn` | `FieldUpdateMode` | `'change'` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `allowDuplicatesChange` | `boolean` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `colsChange` | `number \| string[]` |
| `deletedEvent` | `void` |
| `densityChange` | `DashboardDensity` |
| `eventsChange` | `CallbackRegistry` |
| `gapChange` | `DashboardGap` |
| `handlersChange` | `CallbackRegistry` |
| `initializedChange` | `boolean` |
| `isDarkModeChange` | `boolean` |
| `layoutChange` | `DashboardLayout` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modeChange` | `BuilderDashboardMode` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `rowsChange` | `number \| string[] \| KeyValue[]` |
| `saveEvent` | `DashDocument` |
| `showGridChange` | `boolean` |
| `submitEvent` | `ICrudFormEvent` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->

## More

See the [component README](../../../src/builders/dashboard/README.md).
