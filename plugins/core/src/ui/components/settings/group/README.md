# group

`DcfHarnessSettingsGroupComponent` (`ngx-decaf-harness-settings-group`): the card of a group of fields of a settings model, in a
layout. The plugin writes no component: it places this one, once for each group.

```ts
@uislot(DcfHarnessSettingsGroupComponent, {
  title: "x.groups.answer", settings: XSettings, fields: ["reply", "repeat"], handler: XSettingsHandler,
})
```

| Input | Value |
| --- | --- |
| `title` | title over the card |
| `settings` | class of the model; its fields are declared there |
| `fields` | names of the fields of this card; all when absent |
| `handler` | class that extends `HarnessSettingsHandler`: `load` and `save` |
| `className` | classes on the card |

- Reading, saving, refusals and Retry are of the handler (`../../../handlers/settings.handler.ts`); the wait and the failure are drawn
  by `../card`.
- While the plugin is off it draws the defaults of the model, disabled, and reads the values once it is on.
- **Do not regress:** the form is drawn from what was read, never again after a save: what is being typed would be lost.
- **Do not regress:** the form group is given to the renderer (`parentForm`); no private member of the library is read.

Spec: `group.component.spec.ts`; the behaviour of a save, `../../../handlers/settings.handler.spec.ts`.
