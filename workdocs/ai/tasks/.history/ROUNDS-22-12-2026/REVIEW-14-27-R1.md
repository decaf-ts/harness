# Review — BUG-22-12-2026-14 and BUG-22-12-2026-27, fix round 1

Scratch: clean archive of HEAD `35ee4937` in
`/tmp/claude-1000/s/495706334736/scratchpad/rev14-27-r1-HgxtJO` (deleted), `node_modules`
linked; no repository files set aside (other tasks' uncommitted files absent from the archive).
Root and frontend app typechecks exit 0. Own API on 4811 (`HARNESS__HOME` isolated, mock LLM,
providers plugin enabled) and Angular dev server on 4812, both stopped. Live probe at
`/settings/providers` with Playwright.

BUG-22-12-2026-14: CHANGES REQUESTED
BUG-22-12-2026-27: CHANGES REQUESTED

## Refusing findings

1. BUG-14 — second Escape is swallowed after the message menu closed (Major).
   `handleMenuEscape` (`src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts:241`)
   calls `preventDefault()`/`stopPropagation()` unconditionally, while the binding sits on the
   always-rendered overflow wrapper (`chat-message-actions.component.html:30`). After Escape
   closes the menu, focus returns to the trigger inside that wrapper; a second Escape on the
   trigger is still consumed, so an enclosing `DcfHarnessModalComponent` never closes. Repro spec
   in scratch mounting the real modal + component (open menu, Escape on trigger, Escape on
   trigger again):
   `npm run test:frontend -- '../../ui/agent/components/chat-message-actions/repro-second-escape.spec.ts'`
   → `AssertionError: expected +0 to be 1` (`closed()` stays 0), and with that assertion reordered
   `expected +0 to be 1`; the second event also reports `defaultPrevented: true` where required
   `false`. Required: after the menu is closed, Escape from the trigger reaches the enclosing
   modal/document (consume only while `menuOpen()`). Same applies when Escape is pressed on the
   trigger with the menu never opened.

2. BUG-27 — no custom provider on the live page renders a settings form, so the save/pending
   path is unreachable (Major; finding 1 of the prior review still stands for any real provider).
   On the live `/settings/providers` after `POST /providers` (`acme`), the page renders
   `openai` with `readonlyNote`/disabled fields/no Save, `acme` with `forms: 0` and
   `saveButtons: 0`, and `importBtn: false`/`addBtn: false`. Probe output:
   `{"provider-acme": {"forms":0,"saveButtons":0}, "provider-openai": {"forms":1,"saveButtons":0,"readonlyNote":"These settings come from the provider configuration and cannot be changed here."}}`.
   Cause: `GET /ai/providers` returns user-managed `acme` without `settings.fields`
   (`[(deepseek,false),(mock,false),(custom,false),(openai,true),(acme,false)]`), so the page's
   `@if (provider.settings?.fields?.length)` never renders a form for it. The unit tests fabricate
   a custom provider with `settings.fields` (`main.component.spec.ts` / `providers-settings.component.spec.ts`),
   masking this. Required: a custom provider the page can really render saves once, is present
   after reload and shows the pending state; otherwise the screen still has no saveable provider.

## Verified

- BUG-14 specs at head: `npm run test:frontend --` for palette + message-actions → 54 passed;
  both new round-1 specs fail on the `9c76dfd1` component sources (3 failed | 51 passed).
  Diff scope limited to the named component/spec/README files; single Escape binding on the
  overflow wrapper; focus restore after select (handler moves focus to `#panel-field`) and
  Escape works; click-outside uses the same effect path.
- BUG-27 specs at head (page, wrapper, main, i18n): 58 passed; the 9 new round-1 tests fail on
  the `7fc81b7` pre-fix sources. Root and app typechecks exit 0.
- Claim that no existing API persists built-in provider settings is true: `/ai/providers` is
  read-only; `PUT /providers/:id/settings` -> `ProvidersService.saveSettings` -> `update` ->
  `requireRow` only accepts persisted user-managed rows; `PUT /settings` merges a document whose
  only consumers validate/apply `workspace`, `branding`, `skills`; LLM config is env-driven.
- Sensitive data: none (diff contains test URLs, localhost ports and ephemeral ids only).
- Flagged decisions: palette skip-when-moved criterion and `Event` typing sound; BUG-27
  built-in read-only fallback and hiding management controls sound; per-id editability intent
  sound but unreachable (finding 2).
- DOC FIXED: none. Documented symbols seen: palette `close()` JSDoc/README,
  `handleMenuEscape` JSDoc/message-actions README, `HarnessProvidersPage.settingsEditableIds`/
  `settingsSaving`/`providerSettingsEditable`/`saveSettings`, `ProvidersSettingsComponent`
  `editableProviderIds`/`saving`/`handleSettingsSave`.

Tokens: not available

STATUS: DONE
