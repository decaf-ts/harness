---
components:
  - selector: ngx-decaf-model-builder
    intent: Interactive Decaf model builder that assembles a model class at runtime, builds it and previews it through the renderer.
    triggers: [model builder, construtor de modelo, criar modelo dinamicamente, editor de modelo decaf, runtime model builder]
    notFor:
      - when: editing a workflow graph on a canvas
        use: app-graph-renderer
      - when: building a drag-and-drop dashboard
        use: ngx-decaf-builder-dashboard
---

# model-builder

## Example

```html
<ngx-decaf-model-builder
  [theme]="theme"
  [preview]="true"
  [flavour]="'ram'"
  [blacklist]="[ModelBuilderBlacklist.HIDEON]"
  [structuredOutputMode]="false"
  [definition]="savedDefinition"
  (structuredOutputChangeEvent)="onDefinition($event)"
  (modelBuildEvent)="onBuilt($event)"
  (childErrorsEvent)="onChildErrors($event)"
/>
```

Import `DcfModelBuilderComponent`, `modelBuilderTheme` and `ModelBuilderBlacklist` from
`@decaf-ts/for-angular/builders`. A page model that renders it by tag lists it in
`static ngxProviders = [DcfModelBuilderComponent]`. The graph editor host registers it with
`{ provide: GRAPH_MODEL_BUILDER_COMPONENT, useValue: DcfModelBuilderComponent }`.

## Common mistakes

- Importing this component and the diagrams `GraphModelBuilderHostComponent` in the same template:
  both own `ngx-decaf-model-builder`, so the template has two candidates for one tag.
- Binding builder inputs (`preview`, `flavour`, `blacklist`) on the `diagrams` host selector: the host
  does not forward them.
- Expecting `structuredOutputChangeEvent` before a successful build: it emits once per successful build.
- Expecting `structuredOutputMode` false (default) to carry the editor state: it emits `{ model }` only; the
  workflow editor sets it to true, adding the JSON-safe `modelConfig` and `properties` (and keeping extra fields
  such as `instructions` loaded through `definition`) so a reopened node shows the saved definition.
- Passing an invalid or empty `definition`: the builder ignores it; a valid definition is an object or JSON
  string with a non-empty string `model`. Loading never emits, and the emitted echo is skipped by fingerprint.
  Clearing `definition` while the builder is open is ignored too: recreate the component to start empty.
- Expecting a reopened definition to carry built child models: constructors are not serialized, so a `model`
  property needs its child built again.

## Accessibility

**Built in:** property rows expose disclosure buttons with `aria-expanded`; move up, move down and
remove actions carry row-specific translated names; decorative icons are `aria-hidden`.
**You must provide:** translated labels for any custom tags/props you configure and a focus target
when opening the builder in a dialog.

## API

<!-- api:start -->
### `ngx-decaf-model-builder`

Class `DcfModelBuilderComponent` · entry `@decaf-ts/for-angular/builders`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `blacklist` | `ModelBuilderBlacklistKey[]` | `[]` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `definition` | `unknown` | `null` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `flavour` | `string` | `''` | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `inputModel` | `Model \| null` | `null` | no |
| `inputModelConstructor` | `Constructor<Model> \| undefined` | `undefined` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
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
| `preview` | `boolean` | `true` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `structuredOutputMode` | `boolean` | `false` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<IModelBuilderTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `childErrorsEvent` | `InnerModelErrors` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
| `initializedChange` | `boolean` |
| `isDarkModeChange` | `boolean` |
| `listenEvent` | `IBaseCustomEvent \| ICrudFormEvent \| unknown` |
| `localeChange` | `string` |
| `mapperChange` | `MapperLike \| undefined` |
| `modelBuildEvent` | `Model \| Constructor<Model>` |
| `modelChange` | `Model \| string \| undefined` |
| `modelIdChange` | `PrimaryKeyType` |
| `modelNameChange` | `string` |
| `operationChange` | `string` |
| `paramsChange` | `{}` |
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `structuredOutputChangeEvent` | `Record<string, unknown>` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->
