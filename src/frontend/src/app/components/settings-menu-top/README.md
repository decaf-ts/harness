# app-settings-menu-top

What the Settings page draws in the side menu above the sections: the search box and the Home button.
Published with `MenuService.setTop` by `SettingsMenuService`; the shell draws it above the items of the library menu.

| Input | Type | Default | |
|:--|:--|:--|:--|
| `collapsed` | `boolean` | `false` | The menu is the collapsed rail: the box is a magnifier button. |

The sections are not drawn here: `SettingsMenuService.query` filters the items given to the library menu.
