# Windows desktop app: items already in scope

Collected before the plan is written. Owner decisions of 2026-12-28.

## First step: bring the onboarding screen tests up to date

The onboarding became four steps on 2026-12-28 and its Angular specs still describe the three-step version. The screens
are the same on Linux and Windows, so these specs serve both. Do this before any Windows code:

- `plugins/core/src/ui/components/onboarding/onboarding.component.spec.ts`: column heights, and Skip now opens Home.
- `plugins/workspaces/src/ui/services/onboarding.service.spec.ts`: the service was split in two; panel order, Skip.
- `plugins/workspaces/src/ui/components/onboarding/onboarding.component.spec.ts`: only folder and name remain.
- `plugins/workspaces/src/ui/components/onboarding-settings/onboarding-settings.component.spec.ts`: written, never run.
- Then the whole frontend, unit and integration suites, green in the logs. `refactoring` is not pushed before that.

Items 1 and 2 below move part of these files to the core: move the specs with them instead of writing them twice.

## 1. One folder field, in the core

- A single generic component chooses **any** folder: label, input, "Choose", folder browser below, helper and error. It
  does not know what the folder is for. Proposed: `ngx-decaf-harness-folder-field` in
  `plugins/core/src/ui/components/folder-field/`.
- It is an **input**, not a model: a form field like the other inputs of the library (value in, value out, usable in a
  form). Using it inside a decorated model is a choice of whoever uses it.
- The folder browser moves from `plugins/workspaces/src/ui/components/folder-browser` to the core, with its texts.
- Consumers: the workspace step of the onboarding, the new-workspace dialog, the global folder row (`home-row`, both
  layouts) and the work folder field.
- On Windows it must handle drives, `\` separators and UNC paths, so it is built once, here.

## 2. The onboarding step "General settings" moves to the core

- Two of its three settings belong to the core (global folder, approval mode). Component, service, panel
  (`core.onboarding-settings`, order 25) and texts move from the workspaces plugin.
- The work folder stays a field of `WorkspaceSettings`, saved through `HarnessPreferencesService.saveWorkspace`; the
  core does not import the workspaces plugin.
- What both plugins share (`OnboardingStepState`) lives once, in the core.
- "Create your first workspace" stays in the workspaces plugin.

## 3. Default language is the language of the system interface

- Owner decision: with no language chosen, the app opens in the language the system interface is in; a language the app
  does not have falls back to English. A choice of the person always wins.
- Today `browserLanguage()` (`plugins/core/src/ui/preferences/harness-preferences.service.ts`) reads
  `navigator.languages`. On Linux, WebKitGTK fills it from the regional format (`LC_CTYPE`), not from the interface
  language: measured, an English interface with Brazilian formats opens in Portuguese.
- Direction: the shell gives the language of the interface to the web view before the page loads (WebKitGTK:
  `set_preferred_languages`), and the opening window follows the same rule (today `LC_ALL`, `LC_MESSAGES`, `LANG` in
  `app.rs`). On Windows, take the display language, not the regional format, and check what WebView2 reports.

## Open question

- The work folder is stored relative to each workspace, and the server refuses an absolute path. No workspace exists at
  that step, so "Choose" has nothing to browse. Keep it typed (Choose off), or accept a folder outside the workspace?
