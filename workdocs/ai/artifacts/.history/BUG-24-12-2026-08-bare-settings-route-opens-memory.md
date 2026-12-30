---
author: claude/claude-code
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "fixed"
resolution_note: "79ae49c2, reviewed"
---
# Bare `/settings` route opens Memory instead of General

**Symptom.** Opening `#/settings` with no settings section in the address shows the Memory settings page, although the Settings menu lists General first.

**Where.** `src/frontend/src/app/components/settings-menu/settings-menu.component.ts`: `DEFAULT_PLUGIN = 'memory'` (line 107) and `syncMain()` calling `loadMain(plugin ?? DEFAULT_PLUGIN)` (line 260). `pluginFromUrl('/settings')` returns `null` for the bare route. The menu itself is built from `settingsEntries(...)` and lists General first; the default is not taken from the catalogue order.

**Cause.** The bare route deliberately falls back to the constant `'memory'` instead of the first entry of the catalogue (`this.entries()`), so the selected section ignores the menu order. Seen in the real application and in the `Pages/Workspace` story (same shell component and routing); the mock only supplies the settings sections.

**Check.** Open `#/settings` with no section selected and confirm General opens, matching the first entry of the Settings menu.
