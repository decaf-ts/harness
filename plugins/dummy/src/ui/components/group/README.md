# group

`DcfHarnessDummyGroupComponent` (`ngx-decaf-harness-dummy-group`): one card of a settings layout with some fields of
`DummySettings`, titled above the card. The fields are declared in the model and drawn by the settings form of the core: this
component has no control.

| Input | Value |
| --- | --- |
| `title` | title over the card, a translation key |
| `fields` | names of the fields of the model in this card |
| `theme`, `className` | override of `theme.ts`; classes on the card |

- Another group is another `@uislot` of this component in the layout, with other `fields`; never a second component or model.
- Each change is saved on its own and sends only what changed, through the save queue of the core. A field that is not valid shows
  its error and holds nothing else back.
- Wait, failed load and failed save (with Retry) are drawn in the card. After a failed save, what was typed stays.
- **Do not regress:** a select has no native change event; `handleEvent` also takes the `changeEvent` of the library.
- Load and save: `../../transport/settings.transport.ts`, which uses those of `DummyPlugin`.

Spec: `group.component.spec.ts`.
