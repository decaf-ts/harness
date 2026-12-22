---
author: claude/sonnet-5.6
session: 495706334736
date: 2026-12-22
---

# Browser settings: the approval mode select shows raw translation keys

Seen on `/settings/browser` with the plugin on: the value of "Approval mode" reads
`browser.settings.approvalmode.browser.settings.ap...`, a key with its prefix twice and no translation.

Start in `plugins/browser/src/shared/models/BrowserSettings.ts`, at the options of `approvalMode`.
