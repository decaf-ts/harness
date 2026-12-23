# Settings components

In `plugins/core/src/ui/components/settings/`, imported from `@decaf-ts/harness-core/ui`. Compose them, do not create another. Each folder has a README with its inputs and traps: read it before using it.

| Component | For | You use it |
|:--|:--|:--|
| `DcfHarnessSettingsItemComponent` (`ngx-decaf-harness-settings-item`) | one row: label and help left, control right | as the tag of every model field; in a template for a control of your own |
| `DcfHarnessSettingsSectionComponent` (`ngx-decaf-harness-settings-section`) | the rows of one model, titled when nested; `gate` hides them behind a switch | as the tag of an `@uichild` model |
| `DcfHarnessSettingsFormComponent` (`ngx-decaf-harness-settings-form`) | the settings form of a model | never: the application draws it |
| `DcfHarnessSettingsCardComponent` (`ngx-decaf-harness-settings-card`) | the card of a settings page | never: the page renders it once |
| `DcfHarnessSettingsPageComponent` (`ngx-decaf-harness-settings-page`) | container, card, title, tabs | never: the application renders it |
| `DcfHarnessSettingsTabsComponent` (`ngx-decaf-harness-settings-tabs`) | tabs inside a card | when a layout needs tabs in a card |
| `HarnessThemeSettingsComponent` | the Theme row | only in the Theme tab |
| `HarnessBrandingAssetRowComponent` | a logo or favicon upload row | only for branding |

A prop of a model field reaches the input only when the settings item declares it as an input: add the missing one in the item.

```html
<ngx-decaf-harness-settings-item label="settings.off.switch" helperText="settings.off.hint">
  <ngx-decaf-checkbox name="enabled" ... />
</ngx-decaf-harness-settings-item>
```
