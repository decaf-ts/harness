# group

`DcfHarnessSettingsGroupComponent` (`ngx-decaf-harness-settings-group`): the card of a group of fields of a settings model, in a
layout. The plugin writes no component: it places this one, once for each group.

```ts
@uislot(DcfHarnessSettingsGroupComponent, {
  title: "x.groups.answer",
  settings: XSettings,
  fields: ["reply", "repeat"],
  load: (api) => plugin.loadSettings(api),
  save: (api, values) => plugin.saveSettings(api, values),
})
```

| Input | Value |
| --- | --- |
| `title` | title over the card |
| `settings` | class of the model; its fields are declared there |
| `fields` | names of the fields of this card; all when absent |
| `load(api)`, `save(api, values)` | read, and save of the changed fields; both answer the settings. Those of the `HarnessPlugin` class serve |
| `className` | classes on the card |

- Each change is saved on its own, only what changed, through the save queue. A field that is not valid shows its error and holds
  nothing else back.
- The wait, the failure and Retry are those of `../card`. After a failed save, what was typed stays.
- **Do not regress:** a select has no native change event; `handleEvent` also takes the `changeEvent` of the library.
- **Do not regress:** the form group is given to the renderer (`parentForm`); no private member of the library is read.
- `MainComponent` and the skills preferences still have their own copy of this (they came first).

Spec: `group.component.spec.ts`.
