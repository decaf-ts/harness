---
author: claude/opus-5.5
session: new-workspace-dialog extraction, 2026-12-21
date: 2026-12-21
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: TICKET-25-12-2026-04-button-changes-the-letters-of-its-text-a.md"
---

# ngx-decaf-button forces capitalize and its disabled state fails AA contrast

Found on 2026-12-21 while moving the New workspace dialog buttons to the kit variants.

## Missing

- `button.component.scss:11-14` sets `text-transform: capitalize` on every `button.dcf-button` with component-scoped
  specificity. It title-cases translated copy ("Browse Folders", "Create Workspace") and data (folder names); only an
  important utility (`normal-case!`) undoes it.
- The disabled state (`theme.ts` `interaction.disabled: 'cursor-not-allowed opacity-50'` plus `disabled:bg-primary-300`)
  measured about 1.2:1 text contrast for a solid primary button in the harness dark palette (computed in the browser on
  2026-12-21). WCAG exempts inactive controls, but the owner wants disabled labels readable. The dialog works around it
  by not disabling its footer buttons (handlers guard instead); the picker "Create folder" button still uses `disabled`.

## Suggested fix

Drop the forced `capitalize` (copy casing belongs to the translation) and give disabled variants a colour pair that
keeps the label at 4.5:1 instead of halving opacity. Related: `TICKET-21-12-2026-16-ngx-decaf-button-lacks-ariadisabled-inpu.md`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
