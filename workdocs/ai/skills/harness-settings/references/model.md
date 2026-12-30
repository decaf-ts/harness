# The settings model

The page of a plugin with one form is its settings model: the plugin gives it as `settings` and the renderer draws the fields. No component, no template, no layout.

## One model per plugin

- It is the stored row and the form at once. Never a second class for the form, and never an `interface XSettings` with a hand-made form, client and transport, also when a feature being ported does it that way.
- A new option is a field of the model the plugin already has, never a second model. A plugin with settings and no model gets its one.
- A list of records (accounts, providers, rules) is its own `@table` model, one row per record (`CustomProvider`).
- `ctx.config` and `POST /plugins/:id/config` are for the deployment and give the initial value of the row; what the user edits on a screen is saved in the row.

## Shape

Decorators the file takes: skill `harness-plugin`, [decorators](../../harness-plugin/references/decorators.md).

From `plugins/browser/src/shared/models/BrowserSettings.ts`, with `plugins/browser/src/shared/settings.ts`:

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
  @uielement("ngx-decaf-harness-settings-item", {
    label: "browser.settings.approvalMode",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions(BROWSER_APPROVAL_MODES, { label: "browser.settings.approvalModes" }),
  })
  approvalMode!: BrowserApprovalMode;
}
```

`GeneralSettings` (`plugins/core`) and `WorkspaceSettings` (`plugins/workspaces`) are built the same way. `TerminalSettings` (`plugins/terminal/src/shared/models/TerminalSettings.ts`) is the same shape, plus `@panel`, which gives the title and the order of the section:

```ts
@panel({ id: TERMINAL_SETTINGS_PANEL_ID, slot: "sidebar", title: "Terminal", order: 60 })
```

| Rule | Detail |
|:--|:--|
| Drawn field | `@uielement("ngx-decaf-harness-settings-item", { label, helperText, type, ... })`; no `@uilayout` grid. `ngx-decaf-crud-field` (label over the field) only when the approved design asks for that form, as the form of `providers` does |
| Id | one row, fixed id: `@pk() @hidden()` |
| Required | `@required()` on every field that is always there, stored-only ones included; never `required: true` inside `@uielement`. In doubt whether it may be blank, ask the owner |
| Defaults | one constant (`DEFAULT_BROWSER_SETTINGS`), applied with `super(data); Object.assign(this, DEFAULT_X);`; whoever fills an empty form reads it. No default repeated in a field, handler or service. `super({ ...DEFAULT_X, ...data })` does not work: `Model` ignores it |
| Switch | `switcher: true` |
| Select | every one goes through `parseSelectOptions` (`@decaf-ts/harness-plugin-sdk/utils`): each option has a text, none repeats, a blank value is `default`. The settings item applies it; call it to label values, add the default entry or keep a stored value (`stored`) |
| Field that depends on a switch | `enabledBy: "<switch>"` in its `@uielement`: disabled, with its value, while the switch is off (`archiveRetention` of `WorkspaceSettings`) |
| Labels | translation keys, or literal text |
| Stored only | no `@uielement` (`surfaceEnabled` of the terminal). Read only on screen: `readonly: true` |
| `enabled` | reserved: it is the switch of the plugin itself. A setting that turns something on takes another name (`ingress`) |
| Names that differ | when the server and the form name a thing differently, the two conversions are functions beside the model |

## Registration

The bundle registers the model and closes its generated routes when the row has checks only the service makes: skill `harness-plugin`, `references/persistence.md`.
