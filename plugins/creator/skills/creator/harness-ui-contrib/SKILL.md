---
name: harness-ui-contrib
description: Give a decaf harness plugin a screen - a panel, a settings page, texts - with HarnessPlugin and @panel. Use when a plugin must change what the application shows. It only works for a plugin written in the harness repository.
---

# Harness UI of a plugin

A screen is compiled with the application, from `plugins/<id>/src/ui/plugin.ts`. **A plugin outside the repository has
no screen**; loading one at run time does not exist. Say so instead of writing UI that nothing draws.

Smallest example, to copy: `plugins/dummy/src/ui/`. Rules: repository skills `harness-plugin` (slots, wiring, decorators of each file),
`harness-settings` (settings pages) and `harness-ui-components` (components), in `workdocs/ai/skills/`.

| File in `src/ui/` | Holds |
|:--|:--|
| `plugin.ts` | one class that extends `HarnessPlugin`: `id`, `panels`, `settings`, `texts` |
| `panels.ts` | one class with `@panel({ slot, component })` per place asked; `components` imports lazily |
| `shell.ts` | exports the plugin class; imports no component |
| `components/<name>/` | the Angular component |
| `i18n/en.json`, `pt.json` | the texts |

Then `npm run plugin-list` and rebuild the application. Never register the plugin by hand in the application.

Slots today (`plugins/workspaces/src/ui/slots.ts`): `sidebar.right.pane.tab`, `sidebar.right.pane.tab.title`,
`chat-region.footer.branch`, `workspace.dock.bottom`.

`@panel`, `@page`, `@flow`, `@theme` and `@locale` on classes the package `entry` exports are also published in
`GET /plugins/ui-contributions`. The application draws none of those by itself; only its `settings` list is used.
