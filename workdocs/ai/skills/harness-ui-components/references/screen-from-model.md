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

The approved shape; the whole example is `plugins/browser/src/shared/models/BrowserSettings.ts` with
`plugins/browser/src/shared/settings.ts`. The rules are in
[persistence](../../harness-plugin/references/persistence.md).

```ts
@table(BROWSER_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcf-browser-settings-model" })
@model()
export class BrowserSettings extends Model {
  constructor(data?: ModelArg<BrowserSettings>) {
    super(data);
    Object.assign(this, DEFAULT_BROWSER_SETTINGS);
  }

  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.id" })
  id!: string;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.approvalMode", type: "select", startEmpty: false, options })
  approvalMode!: BrowserApprovalMode;
}
```

- The same class is stored by the server and drawn by the screen. Never a second one for the form.
- Validation, label and hint are on the field. Labels are translation keys. A switch takes `switcher: true`.
- Every select goes through `parseSelectOptions` (`@decaf-ts/harness-plugin-sdk/utils`): each option has a text, none
  repeats, a blank value is `default`. The settings item applies it; call it to label values, add the default entry or keep
  a stored value (`stored`).
- A field the user must not change takes `readonly: true`; one that is only stored has no `@uielement`
  (`updatedAt`).
- The name `enabled` is the switch of the plugin itself in the settings card. A setting of the plugin that turns
  something on takes another name (`ingress`).

Older sections (`WebhookSettingsForm` among them) still declare `crud-field` and `hidden: [...]`: do not copy that.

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
