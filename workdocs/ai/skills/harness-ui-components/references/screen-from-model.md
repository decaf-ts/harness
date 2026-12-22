# Plugin screen from its model

The settings screen of the plugin is its settings model: the entry points at it with the property `model` and the
renderer draws the fields. No component, no template, no layout. Use it when the screen is one form, which is
the case of most plugins.

When the screen has parts that work together, such as a form and the list it fills, see
[screen-with-layout](./screen-with-layout.md). One form with something of ours under or over it stays here and
adds `below` or `above` to the entry (example: `skills`).

Example: the plugin `webhook`.

| Part | File |
|:--|:--|
| Model: the stored row and the form | `plugins/webhook/src/shared/models/WebhookSettingsForm.ts` |
| Service that validates and saves it | `plugins/webhook/src/backend/services/WebhookSettingsService.ts` |
| Registration | `plugins/webhook/src/backend/bundle.ts` |
| Entry of the screen | `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`, key `webhooks` |

## 1. The model

```ts
@table(WEBHOOK_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcf-webhook-settings-model" })
@model()
export class WebhookSettingsForm extends Model {
  constructor(data?: ModelArg<WebhookSettingsForm>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.menu.webhooks",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  @required()
  @pattern(WEBHOOK_PATH_PATTERN.source)
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.webhooks.path",
    helperText: "settings.webhooks.pathHint",
    type: "text",
  })
  path: string = DEFAULT_WEBHOOK_SETTINGS.path;
}
```

- The same class is stored by the server and drawn by the screen. Never a second one for the form.
- Validation, default value, label and hint are on the field. Labels are translation keys.
- A field the user must not change takes `readonly: true` (`rules`); one that is only stored has no
  `@uielement` (`updatedAt`).
- The name `enabled` is the switch of the plugin itself in the settings card. A setting of the plugin that turns
  something on takes another name (`ingress`).

## 2. The entry

```ts
{
  key: "webhooks",
  plugin: "webhook",
  label: "settings.menu.webhooks",
  model: WebhookSettingsForm as unknown as PluginSettingsModel,
  load: async (api) => webhookFormValues(await client(api).settings()),
  save: async (api, values) => {
    await client(api).saveConfig(webhookSettingsFromValues(values));
  },
}
```

`client(api)` stands for the client of the plugin with the address and the token of the application.

- `load` answers the values of the fields; `save` receives what the user submitted.
- `plugin` is the manifest id: with the plugin off, the section shows its switch and nothing is read.
- When the names of the server and of the form differ, the two conversions are functions beside the model, not
  code in the entry.

## 3. Saving

The service saves the row through `ModelService`, and the bundle registers the model and closes its generated
routes: [persistence](../../harness-plugin/references/persistence.md). Prove it: save, restart the server, open
the screen again.
