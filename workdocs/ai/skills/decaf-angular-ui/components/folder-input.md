---
components:
  - selector: ngx-decaf-folder-input
    intent: Folder path field with an optional browser folder chooser and a folder tree panel driven by handlers.
    triggers: [campo de pasta, escolher pasta, selecionar pasta, folder input, folder path, folder picker]
    notFor:
      - when: choosing a single file
        use: ngx-decaf-file-input
      - when: uploading files with drag and drop
        use: ngx-decaf-file-upload
---

# folder-input

## Example

```html
<ngx-decaf-folder-input
  name="folder"
  label="Project folder"
  placeholder="Choose or type a path"
  [value]="folder"
  [startPath]="'/projects'"
  [rootPath]="'/projects'"
  [handlers]="handlers"
  (changeEvent)="onChange($event)"
  (folderChosenEvent)="onChosen($event)"
/>
```

```ts
// handlers: listFolders (required for the tree), createFolder (New folder), pickFolder (chooser)
handlers = {
  listFolders: (path?: string) => this.api.listFolders(path),
  createFolder: (parent: string, name: string) => this.api.createFolder(parent, name),
};
```

## Common mistakes

- No `listFolders` handler means no chevron and no tree; `createFolder` is likewise required for
  "New folder". Neither has a default — they need a server.
- `pickFolder` defaults to the browser folder chooser (`showDirectoryPicker`), which returns the
  folder name and a handle but no path: the value becomes the name and the handle arrives on
  `folderChosenEvent`. Without a handler and without a browser chooser the strip is not drawn.
- `rootPath` only bounds the tree on screen; it is not an access control — enforce permissions on
  the server.
- Do not pass `formControlName`: bind `[formControl]` or `[formGroup]` + `name` like the other
  library fields, and never bind plain `[hidden]` on the host (use `[attr.hidden]`). `className`
  styles the kit input only; do not add field look classes of your own.
- Handler failures render under the field and keep the typed value; do not wrap the handlers to
  swallow errors — let them reject with a readable message.

## Accessibility

**Built in:** the field is a kit `ngx-decaf-input` linked to the label `for`/`id`, with a
translated `sr-only` label when no label is given; the folder chooser is a strip at the START of
the field (kit clear-button look, text after its divider) and the tree chevron sits alone at the
END, both named; the chevron exposes `aria-expanded`/`aria-controls`; the panel is a labelled
`role="region"`; icon buttons carry translated names; folder rows are a `role="list"` whose
chevron names its folder ("Open {name}"); keyboard: ArrowUp/Down move with wrap, Home/End jump,
Enter chooses, ArrowRight enters, ArrowLeft goes up, Escape closes and returns focus to the
chevron; a polite live region announces chosen and created folders; validation error, handler
error and helper ids are wired through `aria-invalid`/`aria-describedby`.

**You must provide:** a visible label or a translated placeholder, translated handler messages,
and real folder data satisfying your access rules (the component knows nothing of the server).

## API

<!-- api:start -->
### `ngx-decaf-folder-input`

Class `DcfFolderInputComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeFormGroupIndex` | `number` | `0` | no |
| `alignment` | `'start' \| 'center' \| 'end'` | `'start'` | no |
| `arrayItem` | `boolean \| undefined` | `undefined` | no |
| `autocomplete` | `string` | `'off'` | no |
| `autofocus` | `boolean` | `false` | no |
| `baseClassName` | `string` | `''` | no |
| `blockOperations` | `CrudOperations[]` | `[]` | no |
| `borders` | `boolean \| undefined` | `false` | no |
| `browse` | `boolean` | `true` | no |
| `checked` | `boolean` | `false` | no |
| `childOf` | `string \| undefined` | — | no |
| `className` | `string` | `''` | no |
| `clearInput` | `boolean` | `false` | no |
| `col` | `string` | `''` | no |
| `different` | `string \| undefined` | — | no |
| `disableClear` | `boolean` | `false` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `equals` | `string \| undefined` | — | no |
| `error` | `boolean` | `false` | no |
| `errorPrefix` | `string` | `'* '` | no |
| `events` | `CallbackRegistry` | — | no |
| `fill` | `'outline' \| 'solid'` | `'outline'` | no |
| `for` | `string` | `''` | no |
| `formControl` | `FormControl \| undefined` | — | no |
| `formGroup` | `FormParent \| undefined` | `undefined` | no |
| `format` | `string \| undefined` | — | no |
| `greaterThan` | `string \| undefined` | — | no |
| `greaterThanOrEqual` | `string \| undefined` | — | no |
| `handlers` | `CallbackRegistry` | — | no |
| `helperText` | `string \| undefined` | `undefined` | no |
| `hidden` | `boolean \| CrudOperationKeys[]` | `false` | no |
| `hint` | `string \| undefined` | `undefined` | no |
| `includeHidden` | `boolean` | `false` | no |
| `initialized` | `boolean` | `false` | no |
| `inputmode` | `'none' \| 'text' \| 'tel' \| 'url' \| 'email' \| 'numeric' \| 'decimal' \| 'search'` | `'text'` | no |
| `isDarkMode` | `boolean` | `false` | no |
| `isModalChild` | `boolean` | `false` | no |
| `justify` | `'start' \| 'end' \| 'space-between'` | `'start'` | no |
| `label` | `string \| undefined` | — | no |
| `labelPlacement` | `'start' \| 'end' \| 'floating' \| 'stacked' \| 'fixed'` | `'stacked'` | no |
| `lessThan` | `string \| undefined` | — | no |
| `lessThanOrEqual` | `string \| undefined` | — | no |
| `locale` | `string` | `''` | no |
| `mapper` | `MapperLike \| undefined` | `undefined` | no |
| `max` | `string` | `''` | no |
| `maxContentLength` | `number` | `-1` | no |
| `maxlength` | `number \| undefined` | — | no |
| `min` | `string` | `''` | no |
| `minlength` | `number \| undefined` | — | no |
| `model` | `Model \| string \| undefined` | `undefined` | no |
| `modelId` | `PrimaryKeyType` | `''` | no |
| `modelName` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `name` | `string` | `''` | no |
| `newFolder` | `boolean` | `true` | no |
| `operation` | `string` | `OperationKeys.CREATE` | no |
| `operations` | `CrudOperations[]` | `[OperationKeys.READ]` | no |
| `page` | `number \| undefined` | — | no |
| `params` | `{}` | — | no |
| `paramsMapper` | `((...args: unknown[]) => unknown) \| undefined` | — | no |
| `parentForm` | `FormGroup \| FormControl \| undefined` | — | no |
| `path` | `string` | `''` | no |
| `pattern` | `string \| undefined` | — | no |
| `placeholder` | `string` | `''` | no |
| `props` | `KeyValue` | — | no |
| `propsMapperFn` | `PropsMapperFn<DcfBaseDirective> \| undefined` | — | no |
| `readonly` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `required` | `boolean \| undefined` | — | no |
| `rootPath` | `string \| undefined` | `undefined` | no |
| `route` | `string` | `''` | no |
| `row` | `string` | `''` | no |
| `session` | `IDcfRenderSession \| undefined` | `undefined` | no |
| `spellcheck` | `boolean` | `false` | no |
| `startEmpty` | `boolean` | `true` | no |
| `startPath` | `string \| undefined` | `undefined` | no |
| `step` | `number \| undefined` | — | no |
| `subType` | `string \| undefined` | `undefined` | no |
| `success` | `boolean` | `false` | no |
| `theme` | `Partial<IFolderInputTheme>` | — | no |
| `title` | `string` | `''` | no |
| `translatable` | `boolean` | `true` | no |
| `type` | `unknown` | `'text' as string` | no |
| `uid` | `string` | `generateRandomValue(8, true)` | no |
| `validationMessage` | `string \| string[] \| undefined` | — | no |
| `value` | `unknown` | — | no |
| `visibility` | `UIVisibilityProps \| undefined` | `undefined` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `blurEvent` | `FocusEvent` |
| `changeEvent` | `InputChangeEventDetail \| { value: (string \| number)[] }` |
| `clickEvent` | `IBaseCustomEvent \| unknown` |
| `errorChange` | `boolean` |
| `eventsChange` | `CallbackRegistry` |
| `focusEvent` | `FocusEvent` |
| `folderChosenEvent` | `IFolderInputFolder` |
| `formControlChange` | `FormControl \| undefined` |
| `formGroupChange` | `FormParent \| undefined` |
| `handlersChange` | `CallbackRegistry` |
| `hiddenChange` | `boolean \| CrudOperationKeys[]` |
| `initializedChange` | `boolean` |
| `inputEvent` | `InputInputEventDetail` |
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
| `successChange` | `boolean` |
| `valueChange` | `unknown` |
| `visibilityChange` | `UIVisibilityProps \| undefined` |

<!-- api:end -->
