---
components:
  - selector: ngx-decaf-cron-builder
    intent: Standalone visual cron-expression builder with quick presets, raw fields, optional accumulation and natural-language description.
    triggers: [construtor de cron, cron builder, expressão cron, cron expression builder, agenda recorrente em cron]
    notFor:
      - when: a cron schedule field inside a model-driven Decaf form
        use: ngx-decaf-cron-selector-field
      - when: picking a one-off date or time
        use: ngx-decaf-date-picker
---

# cron-builder

## Example

```html
<ngx-decaf-cron-builder
  [(value)]="cron"
  [(displayedSchedule)]="scheduleText"
  [describeCron]="true"
  [multiple]="true"
  [hideDaily]="false"
  (changeEvent)="onCronChange($event)"
/>
```

## Common mistakes

- `value` is the two-way cron expression and `changeEvent` emits the same generated expression after every internal change. `displayedSchedule` holds the rendered schedule text (the raw expression when `describeCron` is off).
- With `multiple` on, the add-another action appends the current expression to the semicolon-joined value, collapses duplicates and resets the field grid to the default cron.
- An explicit `value=""` starts the builder empty and disables copy; the first edit completes untouched fields with the default cron. Clearing the intake hour keeps the value blank instead of filling `*`.
- A half-hour step is stored as two expressions and loaded back as one `2.5` field.
- `cronstrue/i18n` loads lazily through a cached dynamic import; a failed import clears the promise so a later description can retry.
- `hideDaily`, `hideInterval` and `hideWeekly` hide presets; `hideFields` hides the five raw fields; `compact` renders the intake layout; `isReadOnlyOperation` renders the read-only label, value and description view.
- The builder parses and emits cron text; it does not schedule anything or persist the value.

## Accessibility

**Built in:** the root is `role="group"`; the result block is `aria-live="polite"`; icon-only buttons (stepper, clear, copy, delete) carry translated `aria-label`s; the every-toggle binds `aria-pressed`; raw fields have `<label for>` tied to instance-unique ids; the description follows the active language.
**You must provide:** a `label` for the read-only view, any surrounding heading or instructions in translated text, and the host action that stores the emitted cron expression.

## API

<!-- api:start -->
### `ngx-decaf-cron-builder`

Class `DcfCronBuilderComponent` · entry `@decaf-ts/for-angular/cron`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `compact` | `boolean` | `false` | no |
| `cron` | `string` | `DEFAULT_CRON` | no |
| `describeCron` | `boolean` | `true` | no |
| `disabled` | `boolean` | `false` | no |
| `displayedSchedule` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `events` | `Record<string, UIFunctionLike>` | — | no |
| `fields` | `CronFieldKey[]` | `CRON_FIELD_KEYS` | no |
| `formControl` | `FormControl<string> \| undefined` | `undefined` | no |
| `handlers` | `Record<string, UIFunctionLike>` | — | no |
| `hideDaily` | `boolean` | `false` | no |
| `hideFields` | `boolean` | `false` | no |
| `hideInterval` | `boolean` | `false` | no |
| `hideWeekly` | `boolean` | `false` | no |
| `isReadOnlyOperation` | `boolean` | `false` | no |
| `label` | `string` | `''` | no |
| `locale` | `string` | `''` | no |
| `multiple` | `boolean` | `false` | no |
| `refreshing` | `boolean` | `false` | no |
| `uid` | `string` | `'dcf-cron-builder-${generateRandomValue(8, true)}'` | no |
| `value` | `string` | `DEFAULT_CRON` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `changeEvent` | `string` |
| `displayedScheduleChange` | `string` |
| `eventsChange` | `Record<string, UIFunctionLike>` |
| `handlersChange` | `Record<string, UIFunctionLike>` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `valueChange` | `string` |

<!-- api:end -->

## More

See the [component README](../../../src/cron/components/cron-builder/README.md) and the [cron entry README](../../../src/cron/README.md).
