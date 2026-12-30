---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# Settings section of a disabled plugin fails to load

Found on the browser walk of the git plugin (clean copy, default plugins).

**Symptom.** On the right panel, "Enable to use" on the Terminal or Browser card opens `/settings/terminal` or `/settings/browser`, which shows "Could not load the installed plugins." with `GET /terminal/settings failed with HTTP 404` (or `/browser/settings`). The switch that would enable the plugin is never drawn.

**Cause.** The `load` of those entries in `src/frontend/src/app/pages/settings/plugin-settings.registry.ts` calls a route the disabled plugin does not register, and `SettingsMenuService.loadMain` turns the rejection into the error state.

**Start here.** When the load fails and the plugin status says `enabled: false`, publish the section with its switch and read the values again once it is enabled.

Resolved 2026-12-22: a section whose plugin is off reads nothing and shows what the plugin does with its switch; the values load once it is on (`settings-menu.component.ts`, `plugin` of each registry entry).
