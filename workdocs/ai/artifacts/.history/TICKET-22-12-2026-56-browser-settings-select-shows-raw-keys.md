---
author: claude/sonnet-5.6
session: 495706334736
date: 2026-12-22
resolved_by: "claude/neutron"
resolved_session: "3b945dee-72d6-4a26-89a3-9311f08e526f"
resolved_at: "2026-12-25"
resolution: "fixed"
resolution_note: "BrowserSettings approvalMode uses parseSelectOptions({ label: browser.settings.approvalModes }) (models/BrowserSettings.ts:77) and plugin i18n has browser.settings.approvalModes.{off,mutating,always} (commit 3ecb0ff2)."
---

# Browser settings: the approval mode select shows raw translation keys

Seen on `/settings/browser` with the plugin on: the value of "Approval mode" reads
`browser.settings.approvalmode.browser.settings.ap...`, a key with its prefix twice and no translation.

Start in `plugins/browser/src/shared/models/BrowserSettings.ts`, at the options of `approvalMode`.
