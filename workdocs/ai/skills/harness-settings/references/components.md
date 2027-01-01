# Settings components

In `plugins/core/src/ui/components/settings/`, imported from `@decaf-ts/harness-core/ui`. Compose them, do not create another. Each folder has a README with its inputs and traps: read it before using it.

| Component | For | You use it |
|:--|:--|:--|
| `DcfHarnessSettingsItemComponent` (`ngx-decaf-harness-settings-item`) | one row: label and help left, control right; option texts follow the page language (`translatable: false` keeps them literal); `kind: "folder"` or `"file"` draws the shared folder field (`startPath`, `rootPath` inputs of the row; `rootPath` may be a function), `kind: "folders"` a list of folder fields with Add folder and a remove button on each row | as the tag of every model field; in a template for a control of your own |
| `DcfHarnessSettingsSectionComponent` (`ngx-decaf-harness-settings-section`) | the rows of one model, with a line between them; titled when nested; `gate` hides them behind a switch | as the tag of a `@uichild` model, in an inner class of a layout, never in `src/shared/models/` |
| `DcfHarnessSettingsFormComponent` (`ngx-decaf-harness-settings-form`) | the settings form of a model | never: the application draws it |
| `DcfHarnessSettingsCardComponent` (`ngx-decaf-harness-settings-card`) | the card of one group, its title above it | a layout with `static ownCard`; else never: the application draws one per group |
| `DcfHarnessSettingsPageComponent` (`ngx-decaf-harness-settings-page`) | container, heading, tabs | never: the application renders it |
| `DcfHarnessSettingsTabsComponent` (`ngx-decaf-harness-settings-tabs`) | tabs over the cards | when a layout needs tabs: `@uislot(DcfHarnessSettingsTabsComponent, { tabs: [{ title, layout: Model }] })` |
| `DcfHarnessSettingsEmptyComponent` (`ngx-decaf-harness-settings-empty`) | the empty state without a surface of its own | every empty state of a plugin screen, inside a card or frame; never `ngx-decaf-empty-state` |
| `DcfHarnessSettingsRowsComponent` (`ngx-decaf-harness-settings-rows`) | the infinite list of the library around the rows of a list | every list of records of a layout; the page scrolls and loads the next rows; one for each page; for a list that grows give `total`, `moreError` and `(moreEvent)`: the scroll asks the server for the next page |
| `[harnessInView]` with `(inViewEvent)` (`@decaf-ts/harness-core/ui/common`) | says that the end of a list came into view; asks again each time it is turned on | a page with **many** lists read by page, each with its own end (Archived conversations: 10, Show more, then the scroll); one list uses `settings-rows` |
| `harnessSettingsHeading`, `bindSettingsFilter`, `nameRefreshButton`, `nameSettingsSearch`, `harnessSettingsRowButtonClass` | title line with its buttons; filter, count and search line; the accessible name of the search; the square icon button of a row | over a list: Commands, Skills, Hooks |
| `HarnessThemeSettingsComponent` | the Theme row | only in the Theme tab |
| `HarnessBrandingAssetRowComponent` | a logo or favicon upload row | only for branding |
| `DcfHarnessSettingsVideoAccelerationComponent` (`ngx-decaf-harness-settings-video-acceleration`) | the desktop "Video acceleration" switch: asks in the harness modal, saves `videoAcceleration`, restarts the desktop app at the current page | only for `GeneralSettings.videoAcceleration` (desktop group) |

## How a page is laid out

| Part | Where |
|:--|:--|
| Tabs | at the top, outside every card |
| Group of fields | one card each, a line between rows and none after the last |
| Title of a group | above its card, small and muted; never inside, never the same text as the section title |
| Section without groups | its title above, all its fields in one card |
| Component under the form (`below`) | a card of its own, titled by `belowHeading`; the component draws neither card nor title |
| Component over the form (`above`) | a row of the same card |
| Plugin off, loading, error, not found | a card in the place of the content |
| Failed save | in the card of its group, with Retry when it saves on change |

The application draws this: a plugin gives fields, texts and components with no card and no outer line. A layout with its own
frame (`static ownCard`) draws all of it itself: title above, frame below.

A prop of a model field reaches the input only when the settings item declares it as an input: add the missing one in the item.

```html
<ngx-decaf-harness-settings-item label="my.label" helperText="my.hint">
  <ngx-decaf-checkbox name="my-field" ... />
</ngx-decaf-harness-settings-item>
```
