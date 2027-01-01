# HarnessProjectSettings (`ngx-decaf-harness-project-settings`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Settings of one project of the harness (`plugins/projects/src/ui/components/harness-project-settings`,
entry `@decaf-ts/harness-projects/ui`). It reads `GET /projects/:id/overview` and draws the
cards of the settings kit in this order: **About** (name, key, branch, billing code,
description and Save), **Folders** (the folders of the project, badge `main`, take out, add a
registered folder or one from the disk), **New conversations** (default model and approval
mode), **Keys** and **Integrations** (the scoped panels of the project), **Budget** (bar and
link to `/usage?view=budgets&project=<id>`), **Work of this project** (paused switch and
Archive or Restore) and **Changes** (who changed what, ten rows a page). Without a
`projectId` it shows a project selector and reads the chosen project the same way. Styling
comes from `harnessProjectSettingsTheme` (`root` is `harnessSettingsCardsClass`, `body` pads alerts and panels) and the kit.

## Consumer API

```html
<ngx-decaf-harness-project-settings
  [projectId]="'p1'"           <!-- null: project selector mode -->
  (savedEvent)="reload()"      <!-- a change of the project was saved -->
  (pauseEvent)="askPause($event)"   <!-- the page owns the pause window -->
  (resumeEvent)="resume($event)"
  [className]="extra"
  [enableDarkMode]="true"
></ngx-decaf-harness-project-settings>
```

| Member | Default | Contract |
| --- | --- | --- |
| `projectId` | `null` | Input; id of the project read with `projectDetail(id)`. Null draws the selector. |
| `savedEvent` | output | Emitted after a successful change of the project. |
| `pauseEvent` / `resumeEvent` | output | The paused switch turned on / off; the page opens its window and resumes. |
| `workFailure` | `null` | Input; failure of a pause or resume asked from this card, shown in the Work card. |
| `detail` | `null` | Signal; `ProjectDetail` on screen. |
| `loading` / `loadError` | `false` / `null` | First card loading and failure with Retry. |
| `name`, `key`, `description`, `branch`, `billingCode` | `''` | About fields; Save sends only what changed. |
| `saved`, `aboutError`, `keyError` | `false` / `null` | Saved status, card alert and the key-in-use text beside the key. |
| `foldersError`, `folderBusy`, `diskPath`, `addingFolder`, `diskError` | state | Folders card. |
| `defaultsError`, `defaultsSaving`, `defaultModel`, `defaultMode` | state | Whole defaults object saved; empty sends `null`. |
| `workError`, `workBusy` | state | Archive (asked with `presentModalConfirm`) and Restore. |
| `restricted` | `null` | Reason of a `403`; fields disabled. |
| `changesRows`, `changesTotal`, `changesLoading`, `changesError`, `changesMoreReason` | state | Changes card, page by page (`HarnessUiApi.changes('project', id, page, 10)`). |
| `archived` / `locked` | computed | Archived project: every field disabled but Restore. |
| `usageActive` | computed | `isPluginActive('usage')`; gates Change budget and shows the reason when off. |
| `loadDetail`, `retry`, `saveAbout`, `addFolderWorkspace`, `addDiskFolder`, `removeFolder`, `saveDefaults`, `onPauseToggle`, `archive`, `restore`, `changeBudget`, `loadChanges`, `loadMoreChanges` | methods | Behaviour of the cards. |

## Rules

- **A folder of another project moves with no question.** `addProjectWorkspace(id, workspaceId)`
  moves the folder into this project on the server; the component reloads the detail so the folder
  shows in the new project after that one action, with no confirmation and no error. A refusal
  stays in the Folders card.
- **Defaults are written whole, never merged.** `{ provider, model, approvalMode }` with the
  parts chosen, or `null` when none is.
- **A failure stays in the card it belongs to** (`ngx-decaf-alert`), and what was typed stays.
  A `403` also locks the fields with its reason.
- **The pause window is the page's.** The component emits `pauseEvent`/`resumeEvent`; the
  page draws the one pause `ng-template` shared with the inspector.
- **No secret is typed or shown here.** The keys panel keeps references only.

## i18n keys

`harness.projects.settings.*` (`about`, `billing`, `billingHint`, `start`, `model`, `mode`,
`none`, `keys`, `keysHint`, `openKeys`, `defaults`, `budget`, `budgetChange`, `budgetOff`,
`work`, `archivedHint`), `harness.projects.field.*`, `harness.projects.detail.*`,
`harness.projects.folder.*`, `harness.projects.archive.*`, `harness.projects.changes.*`,
`harness.projects.inspector.*`, `harness.workspace.approval.mode.*` and
`harness.common.{save,saved}`.

## data-testid contract

| testid | Element |
| --- | --- |
| `project-settings` | Root section with `aria-busy`. |
| `project-settings-{about,folders,defaults,keys,integrations,budget,work,changes}` | The eight cards in order. |
| `settings-project-select` | Project selector (only without `projectId`). |
| `settings-name-input`, `settings-key-input`, `settings-branch-input`, `settings-billing-input`, `settings-description-input` | About fields. |
| `settings-save`, `settings-saved`, `settings-about-error`, `settings-key-error` | Save, status and failures. |
| `settings-folder-row-<id>`, `settings-folder-main-<id>`, `settings-folder-remove-<id>`, `settings-folder-picker-select`, `settings-folder-disk`, `settings-folder-add` | Folders. |
| `settings-default-model`, `settings-default-mode`, `settings-defaults-error` | New conversations. |
| `settings-budget-change` | Change budget. |
| `settings-paused`, `settings-archive`, `settings-restore`, `settings-work-error` | Work of the project. |
| `settings-change-<id>`, `settings-changes-empty` | Changes rows and empty text. |
| `settings-restricted` | Limited-device reason. |

## Spec

```bash
npm run test:frontend -- '../../../plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.component.spec.ts'
```

Proves the cards in order, loading/failure with Retry, saving only what changed and keeping
what was typed, key in use beside the key, adding/taking out/moving a folder, saving and
clearing defaults, keys and integrations scoped to the project, the budget link and plugin
gate, archive after the question and restore, paged changes, the archived state, axe and the
dark palette.
