# HarnessProjectsPage (`ngx-decaf-harness-projects-page`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Projects page of the harness (`plugins/projects/src/ui/components/harness-projects-page`, entry
`@decaf-ts/harness-projects/ui`). It reads `HarnessUiApi.projectsOverview()` and draws three
regions: the sidebar (search, Pinned, All projects, optional Archived, foot count), the main column
(four tiles, project cards, cross-project activity table) and the inspector of the selected project
(chips, agents, monthly budget, pause switch or Restore, pin switch). Two windows live in the same
component: New project and the Pause confirmation; a resume refused with `401` shows the shared
approval question. Styling comes from `harnessProjectsPageTheme` (`theme.ts`); the component
implements `IDecafComponent`, carries `@Dynamic()` and OnPush, and follows the media service's dark
palette. Every project identity colour is one of the five palette tones of `theme.markTones`, chosen
by a stable project-name hash.

## Consumer API

```html
<ngx-decaf-harness-projects-page
  [className]="extra"         <!-- appended to the root slot -->
  [enableDarkMode]="true"     <!-- follows NgxMediaService.isDarkModeSignal() when true -->
/>
```

No inputs beyond the shared `IDecafComponent` surface and no outputs.

| Member | Default | Contract |
| --- | --- | --- |
| `overview` | `null` | Public signal; month reading (`projectsOverview()`) of totals and lines. |
| `activity` | `null` | Public signal; table reading when a period or agent filter is chosen. |
| `workspaces` | `[]` | Public signal; workspace catalog backing the picker. |
| `search` | `''` | Public signal; filters sidebar, cards and table by name, key and description. |
| `selectedProjectId` | `null` | Public signal; `?project` of the address, else the first line. |
| `showArchived` | `false` | Public signal; shows the archived section and cards. |
| `period` / `agentFilter` | `''` | Public signals; table period (`7`, `30`, empty for month) and agent id. |
| `loading` / `error` / `saving` / `formError` / `keyError` | `false` / `null` | Public page and window state. |
| `createOpen` / `pauseOpen` / `pauseTarget` | `false` / `false` / `null` | Window state. |
| `className` | `''` | Caller classes appended to the root theme slot. |
| `uid` | Generated | Unique `IDecafComponent` instance identifier. |
| `locale` | `''` | Shared `IDecafComponent` locale model. |
| `refreshing` | `false` | Shared `IDecafComponent` refresh model. |
| `elementClass` | Computed | Root slot plus caller classes. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

The public helpers `load`, `loadActivity`, `onSearch`, `selectProject`, `setShowArchived`, `setPeriod`,
`setAgent`, `openCreate`, `closeCreate`, `cancelCreate`, `removeFolder`, `addDiskFolder`, `create`,
`askPause`, `cancelPause`, `confirmPause`, `resume`, `restore`, `handlePauseToggle`, `handlePinToggle`,
`money`, `amount`, `budgetText`, `budgetPercent`, `agoText`, `healthTone`, `healthLabel`, `healthLine`,
`initials`, `projectMarkTone`, `cardNameId` and the `form`, `pickerControl`, `diskPath` members are
part of the template and test surface. The page takes no route input; it reads the router URL for
`?project` and writes it back on selection when a router exists.

## API flow

The page reads `projectsOverview()` at start, when the updates item `Project` (id `all`) or `Board`
(id `all`) says changed, and after an action; an older answer never replaces a newer one. With no
period and agent filter the table reuses the month reading; otherwise `projectsOverview({ days, agentId })`
is a second reading with its own stale guard, while cards and inspector keep the month numbers. A
failed filtered read keeps the rows on screen and shows the failure in the action alert.

- `createWorkspace({ path })` - a folder typed from the disk is registered when "Add folder" is pressed;
- `createProject({ name, key, description, defaultBranch, workspaceIds })` - one request per press; a
  `409` of the key shows beside the key field (`keyError`), the rest in the alert;
- `pauseProject(id, true | undefined)` - the Pause window offers "Pause and stop what runs" only while
  something runs;
- `resumeProject(id, approval?)` - a `401` asks through `DcfHarnessApprovalService` and
  `ngx-decaf-harness-approval-question` then retries with the approval headers; `failed` tasks show
  their reasons in the resume alert;
- `updateProject(id, { pinned })` - the pin switch;
- `restoreProject(id)` - archived projects.

A refused action keeps the page and shows the mapped `harnessErrorMessage` in the alert.

## data-testid contract (do not regress)

| testid | Element |
| --- | --- |
| `harness-projects-page` | Root section (`aria-busy`). |
| `projects-header`, `projects-new` | Header row, month subtitle and create action. |
| `projects-action-error`, `projects-resume-error` | Action and resume alerts. |
| `projects-summary` | Tiles card, or the loading/error/empty card when there is no reading. |
| `projects-empty`, `projects-new-empty` | Empty state and its New project button. |
| `projects-sidebar`, `projects-search`, `projects-show-archived` | Sidebar aside, search and archived toggle. |
| `projects-pinned`, `projects-all`, `projects-archived` | Pinned, all and archived row lists. |
| `project-nav-<id>` | One sidebar row. |
| `projects-tiles`, `projects-tile-active`, `projects-tile-open`, `projects-tile-spend`, `projects-tile-left` | Four summary tiles. |
| `projects-cards`, `project-card-<id>`, `project-card-name`, `project-card-folder`, `project-card-state-<id>`, `project-card-budget`, `project-card-health` | Card grid and card parts. |
| `projects-no-result` | Card card with the filtered-empty message, only while the search has text. |
| `projects-card-new`, `projects-card-new-button` | Dashed New project card and action. |
| `projects-activity`, `projects-period`, `projects-agent`, `projects-table`, `project-activity-<id>` | Activity card, its two select fields, table and rows. |
| `projects-inspector`, `projects-inspector-chips`, `projects-inspector-members`, `projects-budget` | Inspector aside and its blocks. |
| `projects-paused-row`, `projects-paused`, `projects-pin-row`, `projects-pin`, `projects-restore` | Pause and pin rows, switches and Restore. |
| `projects-create`, `projects-create-form`, `projects-create-error` | New-project window and form. |
| `projects-create-name`, `-key`, `-key-error`, `-description`, `-branch` | Form fields and key conflict. |
| `projects-create-folders`, `projects-create-folder-<id>`, `projects-create-remove-<id>` | Chosen folders and take-out actions. |
| `projects-create-picker`, `projects-create-picker-select`, `projects-create-disk`, `projects-create-add-folder` | Workspace picker, disk folder field and Add folder. |
| `projects-create-cancel`, `projects-create-submit` | Window footer actions. |
| `projects-pause`, `projects-pause-text`, `projects-pause-workflow`, `projects-pause-cancel`, `projects-pause-stop`, `projects-pause-confirm` | Pause window and footer. |
| `projects-approval` | Shared approval question for a wide resume. |

Control ids derive from the component `uid`: `<uid>-search`, `<uid>-name`, `<uid>-key`,
`<uid>-description`, `<uid>-branch`, `<uid>-show-archived`, `<uid>-workspace-picker`, and
`<uid>-card-name-<id>`. Selected nav rows and the card hit area expose `aria-current="true"` on
their inner native buttons (`harnessInnerAria`); the grid keeps `role="list"`, the table is a native
semantic `<table>` inside a labelled focusable region, and windows go through
`ngx-decaf-harness-modal` with the footer in `<div dcfModalFooter>`.

## i18n key groups

Every rendered string is a key in `plugins/projects/src/ui/i18n/{en,pt}.json` under
`harness.projects.*` (`month`, `priceUnknown`, `restore`, `sidebar.*`, `tile.*`, `card.*`, `health.*`,
`reason.*`, `activity.*`, `table.*`, `inspector.*`, `folder.*`, `pause.*`, `resume.failed`) plus the
keys the page still uses from the application catalogue (`title`, `new`, `empty`,
`emptyFiltered`, `search`, `createTitle`, `card.*`, `table.*`, `health.*`, `inspector.*`, `field.*`,
`summary.blocked`, `visibility.*`) and `harness.common.cancel`. None is rendered raw.

## Gotchas

- **Month numbers are never summed in the browser.** The tiles, cards and inspector read `totals`
  and `projects` of the unfiltered reading; only the table reads the filtered one.
- **The mark colour is a palette tone.** `projectMarkTone(project)` returns one of the five
  `theme.markTones`; the mark, the sidebar/table dot and the avatar bind it with `[ngClass]`.
- **The dark palette comes from the media service.** Without the `IDecafComponent` effect the
  `dark:` utilities never match; the effect toggles `dcf-palette-dark` on the host (asserted by the
  spec).
- **The layout collapses in two steps.** Under 1280 px the inspector goes below; under 1024 px the
  sidebar goes on top as a wrapped row and the card grid becomes two columns (one under 640 px).
- **The card hit area is a sibling button, not a role button on the card** - it renders as an
  unstyled `ngx-decaf-button` whose inner native button receives `aria-labelledby` and `aria-current`
  through `harnessInnerAria`.
- **The disk folder field binds `[value]` and `(inputEvent)`, not `[formControl]`**: the shared
  folder field takes its control as a model input, and a `[formControl]` attribute resolves to the
  Angular forms directive, which asks for a value accessor this field does not provide.
- **Theme slots are complete class sets.** Modifier slots (`cardActive`, `navItemActive`) repeat
  their base; never stack a modifier over its base, the compiled Tailwind order decides otherwise.
- **Do not select old component classes.** The spec, the app spec and the story plays use the
  testids and `aria-current`; the theme keeps only the non-BEM `dcf-harness-projects-page` root
  hook.

## Spec

```bash
npm run test:frontend -- '../../../plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.spec.ts'
```

`harness-projects-page.component.spec.ts` proves the map and order, the server numbers and money,
pinned and archived rows, search, address and inspector, the New project window with registered and
disk folders, the key conflict, the pause window, the resume approval question, the activity
filters, the month-versus-filtered readings, the stale-answer guard, loading/failure/empty/no-result
states, axe in light and dark, and the `IDecafComponent` surface with the dark palette reaction.
