---
components:
  - selector: ngx-decaf-add-properties
    intent: Editable key/value properties editor with per-row save and delete and a new-property row.
    triggers: [editor de propriedades, pares chave valor, key value property editor, add properties editor]
    notFor:
      - when: a fixed typed form is needed
        use: ngx-decaf-crud-form
---

# add-properties

## Example

```html
<ngx-decaf-add-properties
  [inputObject]="{ name: 'Alice', role: 'admin' }"
  [readonlyProperties]="['name']"
  (objectBuildEvent)="onBuilt($event)"
/>
```

## Common mistakes

- Read-only keys are enforced in code as well as by disabled buttons; list them in `readonlyProperties`.
- Never pass `[label]` to the read-only `ngx-decaf-input` branch; it renders a caption separately to avoid a dangling `for`.
- Save and delete actions bind to the row `key`, never `$index`; rows track by key so typing keeps focus.
- Deleting a key from `inputObject` adds a tombstone and keeps it out of later emitted objects.
- Adding and discarding reset both add-row input models, not only the signals.

## Accessibility

**Built in:** row-specific translated accessible names (`Save/Delete property {name}`, `Add/Discard new property {name}`); unique translated labels; focus moves to the new row value after add and to a neighbouring delete action or add-row name after delete; a single `sr-only` polite live region announces add/delete.
**You must provide:** `inputObject` keys and values, `readonlyProperties` for keys that must not change, and translated `component.add_properties.*` catalog keys.

## API

<!-- api:start -->
### `ngx-decaf-add-properties`

Class `DcfAddPropertiesComponent` · entry `@decaf-ts/for-angular`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `inputObject` | `Record<string, unknown>` | — | no |
| `locale` | `string` | `''` | no |
| `readonlyProperties` | `readonly string[]` | `[]` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<IAddPropertiesTheme>` | — | no |
| `uid` | `string` | `''` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `localeChange` | `string` |
| `objectBuildEvent` | `Record<string, unknown>` |
| `refreshingChange` | `boolean` |

<!-- api:end -->

## More

See the [component README](../../../src/lib/components/add-properties/README.md).
