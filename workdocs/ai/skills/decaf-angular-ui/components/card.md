---
components:
  - selector: ngx-decaf-card
    intent: Card surface that groups related content, optionally actionable as a button or link.
    triggers: [cartão, card, cartão de conteúdo, content card, superfície de cartão]
    notFor:
      - when: a one-line status message with a tone
        use: ngx-decaf-alert
      - when: a framed section around a decorated layout
        use: ngx-decaf-section
  - selector: ngx-decaf-card-title
    intent: ARIA heading title line rendered inside a card.
    triggers: [título do cartão, card title, cabeçalho do cartão]
  - selector: ngx-decaf-card-subtitle
    intent: Level-3 heading subtitle rendered inside a card.
    triggers: [subtítulo do cartão, card subtitle]
    notFor:
      - when: a heading level you can configure
        use: ngx-decaf-card-title
  - selector: ngx-decaf-card-description
    intent: Muted description paragraph under a card title, optionally translated sanitized HTML.
    triggers: [descrição do cartão, card description, texto descritivo do cartão]
    notFor:
      - when: free-form body content projected into the card
        use: ngx-decaf-card
  - selector: ngx-decaf-card-meta
    intent: Small meta or caption label rendered inside a card.
    triggers: [meta do cartão, card meta, rodapé do cartão]
    notFor:
      - when: a colored status badge
        use: ngx-decaf-badge
---

# card

## Example

```html
<ngx-decaf-card [title]="'Invoice'" [button]="true" (clickEvent)="open()">
  <ngx-decaf-card-title ariaLevel="2">Details</ngx-decaf-card-title>
  <ngx-decaf-card-subtitle>Current month</ngx-decaf-card-subtitle>
  <ngx-decaf-card-description [content]="'Total due'" />
  <ngx-decaf-card-meta>Updated now</ngx-decaf-card-meta>
</ngx-decaf-card>
```

## Common mistakes

- A description alone renders no header: the header block needs a non-empty `title`.
- The `divider` hairline sits below the header, so it renders only with a non-empty `title`.
- `size="blank"` forces the transparent surface and ignores `color`.
- Do not hand-roll a bordered/rounded box in a template; use the card or `className`.
- `routerAnimation` is accepted for ion-card parity but unused.

## Accessibility

**Built in:** Renders a native `button` or `a` for `button`/`href`, sets `aria-disabled` when disabled, forwards `imageAlt` to images, and the title/subtitle companions render `role="heading"` with `aria-level` (title default `1`, subtitle fixed `3`).

**You must provide:** Meaningful `imageAlt` text, a `title` for cards that act as headings, and an `ariaLevel` that fits the page outline.

## API

<!-- api:start -->
### `ngx-decaf-card`

Class `DcfCardComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `undefined` | no |
| `boxShadow` | `ElementBoxShadow` | `'default'` | no |
| `button` | `boolean` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `color` | `ElementColor \| undefined` | `undefined` | no |
| `description` | `string` | `''` | no |
| `disabled` | `boolean` | `false` | no |
| `divider` | `boolean` | `true` | no |
| `download` | `string \| boolean \| undefined` | `undefined` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `href` | `string \| undefined` | `undefined` | no |
| `image` | `string` | `''` | no |
| `imageAlt` | `string` | `''` | no |
| `imagePosition` | `'top' \| 'bottom' \| 'left' \| 'right'` | `'top'` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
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
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `rel` | `string \| undefined` | `undefined` | no |
| `route` | `string` | `''` | no |
| `routerAnimation` | `AnimationBuilder \| undefined` | `undefined` | no |
| `routerDirection` | `CardRouterDirection` | `'forward'` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `size` | `CardSize` | `'default'` | no |
| `subType` | `string \| undefined` | — | no |
| `target` | `ButtonTarget \| undefined` | `undefined` | no |
| `theme` | `Partial<ICardTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `ButtonType` | `'button'` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `Event` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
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
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-card-title`

Class `DcfCardTitleComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `ariaLevel` | `string` | `'1'` | no |
| `className` | `string` | `''` | no |
| `content` | `string \| undefined` | — | no |
| `theme` | `Partial<ICardTitleTheme>` | — | no |
| `translatable` | `boolean` | `false` | no |

### `ngx-decaf-card-subtitle`

Class `DcfCardSubtitleComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `theme` | `Partial<ICardSubtitleTheme>` | — | no |

### `ngx-decaf-card-description`

Class `DcfCardDescriptionComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `col` | `string` | `''` | no |
| `content` | `string \| readonly string[]` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `CallbackRegistry` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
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
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `refreshing` | `boolean` | `false` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `subType` | `string \| undefined` | — | no |
| `theme` | `Partial<ICardDescriptionTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `false` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `eventsChange` | `CallbackRegistry` |
| `handlersChange` | `CallbackRegistry` |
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
| `propsChange` | `KeyValue` |
| `refreshEvent` | `IBaseCustomEvent \| unknown` |
| `refreshingChange` | `boolean` |
| `routeChange` | `string` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

### `ngx-decaf-card-meta`

Class `DcfCardMetaComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `theme` | `Partial<ICardMetaTheme>` | — | no |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/card/README.md).
