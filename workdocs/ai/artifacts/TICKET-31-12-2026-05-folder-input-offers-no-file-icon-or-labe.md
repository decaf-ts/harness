---
author: claude/neutron
session: 80ceb22b-fada-4872-8d97-e0bf9260471e
date: 2026-12-31
---

# Folder input offers no file icon or file label

## Found while

Reviewing the screenshots of the path fields (`workdocs/ai/reports/REPORT-prints-31-12.md`, 31-12-2026): a field with
`kind="file"` of `ngx-decaf-harness-folder-field` (Settings > Browser Chrome path, Settings > Terminal program, Hooks
Add source Path) shows a folder icon and its chooser button is named "Choose folder".

## What is missing

The library `ngx-decaf-folder-input` (`DcfFolderInputComponent`, `@decaf-ts/for-angular` 1.7.3-12) has no input for
what the field holds:

- Declared inputs: `theme`, `browse`, `startPath`, `rootPath`, `newFolder` (plus the inherited field bindings). No
  kind, icon or label input (`types/decaf-ts-for-angular.d.ts`, `DcfFolderInputComponent`).
- The template hardcodes `<ngx-decaf-icon name="folder-open">` and `ariaLabel="component.folder_input.pick"` on
  `[data-folder-pick]` (`fesm2022/decaf-ts-for-angular.mjs`, component declaration).
- `IFolderInputTheme` carries class slots only (`pickHost`, `pickButton`, `controlPick`), no icon or label slot.
- The texts are the single global key `component.folder_input.pick` ("Choose folder" / "Escolher pasta"), owned by
  the core plugin i18n (`plugins/core/src/ui/i18n/{en,pt}.json`); one key cannot serve both kinds on one page.

The wrapper `plugins/core/src/ui/components/folder-field/folder-field.component.ts` sends `kind` only to
`hostDirectoryPickAvailable` and `hostDirectoryPick`. For `kind="file"` it leaves the library icon and label as they
are (its README gotcha says so). There is no clean fix inside the wrapper: the pick button and the input layout are
the library's own DOM, and drawing a second button outside it would copy the library field.

## Suggested fix

Add to `ngx-decaf-folder-input` a `kind` input (`"folder"` default, `"file"`) — or `pickIcon` / `pickLabel` inputs —
that selects `file` for the icon and `component.folder_input.pickFile` for the accessible name (and the file wording
for the panel); pass `kind` from `ngx-decaf-harness-folder-field`. Alternatively add `pickIcon` and `pickKey` slots
to `IFolderInputTheme` with the existing fallbacks.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that
completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
