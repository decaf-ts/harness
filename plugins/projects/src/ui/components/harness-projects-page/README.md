# HarnessProjectsPage (`ngx-decaf-harness-projects-page`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Projects page of the harness (`plugins/projects/src/ui/components/harness-projects-page`, entry
`@decaf-ts/harness-projects/ui`). It has one screen per address: the portfolio at `/projects`, the
lists of all projects at `/projects?view=tasks` and `/projects?view=attention`, and one project at
`/projects/:projectId` (`view=overview`, `view=tasks` or `view=settings`). It reads `HarnessUiApi.projectsOverview()`,
`projectDetail(id)` and `projectTasks({ view, page, limit, projectId })` and draws three regions:
the sidebar (Views rows, search, Pinned, All projects, optional Archived, foot count), the main
column (portfolio tiles/cards/activity, the task list card, the one-project overview: tiles,
Folders, Last tasks, Last conversations, Integrations, or `ngx-decaf-harness-project-settings` for
`view=settings`) and the inspector of the selected project
(chips, agents, monthly budget, Keys row leading to the settings, Defaults row, pause switch or
Restore, pin switch, Open project overview). One `#centreTable` template holds the only native
`<table>` and draws the activity, task list and last task rows. Two windows live in the same
component: New project, the Pause confirmation (the latter in one `#pauseDialog` template shared
with the project settings, also used by the bulk pause) and the Archive confirmation of the bulk
actions; a resume refused with `401` shows the shared approval question, asked once for a bulk
resume, and closing that question leaves the projects not yet resumed untouched and the bulk idle. On the portfolio the title line toggles a selection of the cards and exports the projects
the search shows as CSV (`harness-projects-<YYYY-MM>.csv`); while selecting, the bulk bar over the
cards counts the chosen projects and opens a menu with Pause, Resume and Archive, which run one
project after the other through the single-project routes and keep a failure alert naming the
projects not done and why. Styling comes from `harnessProjectsPageTheme`
(`theme.ts`); the component implements `IDecafComponent`, carries `@Dynamic()` and OnPush, and
follows the media service's dark palette. Every project identity colour is one of the five palette
tones of `theme.markTones`, chosen by a stable project-name hash.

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
| `pauseBatch` | `[]` | Projects paused together from the bulk menu; empty for the single switch. |
| `selecting` | `false` | Public signal; whether the cards show their selection boxes and the bulk bar is drawn. |
| `bulkSelected` | empty set | Public signal; ids of the chosen cards. The chosen ones are the projects the search still shows. |
| `bulkMenuOpen` / `bulkWorking` | `false` | Public signals; the actions menu over the cards and a bulk action in flight. |
| `bulkArchiveOpen` / `bulkArchiveTargets` | `false` / `[]` | Archive window state of the bulk menu. |
| `bulkError` | `null` | Failure alert of a bulk action: the projects not done, with their reasons. |
| `chosenProjects` / `exportLines` | computed | Chosen cards shown by the search and the projects the search shows, which Export writes. |
| `address` | `projectsAddress('/projects')` | Parsed address; re-read at each `NavigationEnd`. |
| `screen` | computed | `projectsScreen(address())`: `portfolio`, `tasks`, `attention`, `overview`, `project-tasks` or `project-settings`. |
| `detail` / `detailLoading` / `detailError` / `detailUnknown` | `null` / `false` | One-project reading (`projectDetail(id)`); a `404` sets `detailUnknown`. |
| `taskRows` / `taskTotal` / `taskLoading` / `taskError` / `taskMoreReason` / `taskMoreLoading` | `[]` / `0` / `false` / `null` | Task list reading (`projectTasks`), its total and Show more state. |
| `usageActive` / `boardActive` | computed | `isPluginActive('usage')` / `isPluginActive('board')`; they gate the spend row and task links. |
| `className` | `''` | Caller classes appended to the root theme slot. |
| `uid` | Generated | Unique `IDecafComponent` instance identifier. |
| `locale` | `''` | Shared `IDecafComponent` locale model. |
| `refreshing` | `false` | Shared `IDecafComponent` refresh model. |
| `elementClass` | Computed | Root slot plus caller classes. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

The public helpers `load`, `loadActivity`, `loadDetail`, `retryDetail`, `loadTasks`, `loadMoreTasks`,
`refreshTasks`, `onSearch`, `selectProject`, `selectView`, `isViewActive`, `openSpend`, `setProject`,
`selectProjectView`, `openProjectOverview`, `openProjectTasks`, `backToProjects`, `openFolder`,
`openConversation`, `canOpenTask`, `openTask`, `taskStatusColor`, `taskStatusKey`,
`detailBudgetLeft`, `detailBudgetNote`, `folderTitle`, `setShowArchived`, `setPeriod`,
`setAgent`, `openCreate`, `closeCreate`, `cancelCreate`, `removeFolder`, `addDiskFolder`, `create`,
`askPause`, `cancelPause`, `confirmPause`, `resume`, `restore`, `handlePauseToggle`, `handlePinToggle`,
`toggleSelecting`, `leaveSelection`, `isChosen`, `selectId`, `toggleChosen`, `toggleBulkMenu`,
`bulkMenuItems`, `runBulkAction`, `askBulkPause`, `exportProjects`, `askBulkArchive`,
`cancelBulkArchive`, `confirmBulkArchive`, `resumeChosen`,
`money`, `amount`, `budgetText`, `budgetPercent`, `agoText`, `healthTone`, `healthLabel`, `healthLine`,
`initials`, `projectMarkTone`, `cardNameId` and the `form`, `pickerControl`, `diskPath` members are
part of the template and test surface. The page takes no route input; it reads the router URL
(`projectsAddress(router.url)`) at start and at each `NavigationEnd` and writes the router URL on
selection when a router exists.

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

Bulk actions (`runBulkAction`, over the chosen cards the search still shows):

- **Pause** opens the shared `#pauseDialog` with the title `bulk.pauseTitle` and the sum of the
  chosen projects' running tasks; the footer offers "Pause and stop what runs" while that sum is
  above zero. Confirm repeats `pauseProject(id, true | undefined)` one project after the other.
- **Resume** repeats `resumeProject(id, headers)` one project after the other; a `401` asks through
  `DcfHarnessApprovalService` once and the retry carries the same PIN or credential for the rest.
- **Archive** opens the bulk Archive window (`bulk.archiveTitle`, `archive.text` and the running
  and blocked count) and repeats `archiveProject(id)` one project after the other.
- Failures are collected as `<name> (<reason>)` and shown in one `ngx-decaf-alert`
  (`bulk.failed`), while the projects that succeeded stay done; the overview is read again once at
  the end.
- `toggleSelecting()` enters the selection and "Done" or Escape (with no window open) leaves it,
  dropping the chosen ids and closing the menu. Changing the search hides the cards it filters out,
  so `chosenProjects()` leaves them out too.
- `exportProjects()` downloads `projectsCsv(exportLines())` as `harness-projects-<YYYY-MM>.csv`
  through `downloadProjectsCsv`; Export is disabled with no project line.

A refused action keeps the page and shows the mapped `harnessErrorMessage` in the alert.

Addresses (`projectsAddress(router.url)`, re-read on each `NavigationEnd`):

- `/projects` — portfolio; choosing a project selects it in the inspector (`?project`, replaced).
- `/projects?view=tasks` and `/projects?view=attention` — the task list of all projects; choosing a
  project filters the list (`?project`, replaced) and choosing the same one again clears it. A task
  with a folder opens `/orchestration/<folder>?task=<id>` when the `board` plugin is active;
  otherwise there is no button, and a task without a folder shows `tasks.noFolder` beside the title.
- `/projects/:projectId` with `view=overview` (absent is the same), `view=tasks` or `view=settings` — one project;
  choosing a project in the title line goes to that project with the same view, and the view group
  switches `overview`/`tasks`/`settings` keeping the project. `view=settings` draws
  `ngx-decaf-harness-project-settings` in the centre; its pause and resume events use the page's
  one pause window and resume flow, and a saved change reloads the overview and the detail.
- An unknown `view` is the default of its address form. The task list reads `projectTasks({ view,
  page: 1, limit: 50, projectId })` (then `page: 2` ...), first 50 then Show more (rows deduped by id; a failed next page
  keeps rows and shows `moreFailed` with the reason). A `Board` update re-reads the list in one
  request with `limit` = rows on screen, at most 100 (50 when the list is empty), replacing the rows;
  the rest is dropped. A `Project` update reloads the overview and the open detail.
- `/projects/:projectId` reads `projectDetail(id)`; a `404` shows the unknown card with See all
  projects, another failure the card with Retry. The overview reads its four tiles, Folders (link to
  `/workspace/<id>`, `gone` warning, main mark), Last tasks (8 rows, no project column, See all to
  `view=tasks`), Last conversations (opens `/workspace/<folder>?sessionId=<id>`) and Integrations
  badges; every card has its own empty text. The inspector offers Open project overview on
  `/projects` only.

## data-testid contract (do not regress)

| testid | Element |
| --- | --- |
| `harness-projects-page` | Root section (`aria-busy`). |
| `projects-header`, `projects-new` | Header row, month subtitle and create action. |
| `projects-select-toggle`, `projects-export` | Selection toggle (`ariaPressed`) and CSV export button, on the portfolio only. |
| `projects-bulk`, `projects-bulk-count`, `projects-bulk-actions` | Bulk bar over the cards, its count and its actions menu button. |
| `projects-bulk-menu-<pause\|resume\|archive>` | Rows of the actions menu (`ngx-decaf-harness-menu`, testId `projects-bulk-menu`). |
| `project-select-<id>` | Selection checkbox of a card while selecting, in place of the state badge. |
| `projects-bulk-error` | Failure alert of a bulk action. |
| `projects-bulk-archive` | Bulk Archive window, `projects-bulk-archive-text`, `-running`, `-cancel` and `-confirm`. |
| `projects-project-field`, `projects-project-select`, `projects-view-group`, `projects-tab-overview`, `projects-tab-tasks`, `projects-tab-settings` | One-project title line and view group. |
| `projects-views`, `projects-view-portfolio`, `projects-view-spend`, `projects-view-tasks`, `projects-view-attention`, `projects-attention-count` | Sidebar Views section, its four rows (spend only while `usage` is active) and attention count. |
| `projects-tasks-card`, `projects-tasks-head`, `projects-tasks-total`, `projects-tasks-empty`, `projects-tasks-more`, `projects-tasks-more-error` | Task list card, title, total badge, empty text, Show more and its failure text. |
| `projects-task-row-<id>`, `projects-task-title-<id>`, `projects-task-no-folder-<id>` | Task row, title button and no-folder text. |
| `projects-detail-loading`, `projects-detail-error`, `projects-detail-unknown`, `projects-detail-back` | Detail loading, failure, unknown project card and See all projects button. |
| `projects-detail-tiles`, `projects-detail-summary`, `project-tile-open`, `project-tile-waiting`, `project-tile-spend`, `project-tile-left` | One-project four tiles. |
| `projects-detail-folders`, `project-folder-<id>`, `project-folder-open-<id>`, `project-folder-main-<id>`, `project-folder-gone-<id>` | Folders card and its rows. |
| `projects-detail-tasks`, `projects-detail-all` | Last tasks card and See all. |
| `projects-detail-conversations`, `project-conversation-<id>`, `project-conversation-open-<id>` | Last conversations card and rows. |
| `projects-detail-integrations`, `project-integration-<provider>` | Integrations card and badges. |
| `projects-inspector-open` | Open project overview button (only on `/projects`). |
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
| `projects-inspector`, `projects-inspector-chips`, `projects-inspector-members`, `projects-budget`, `projects-keys-row`, `projects-open-keys`, `projects-defaults-row` | Inspector aside and its blocks. |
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
`harness.projects.*` (`month`, `priceUnknown`, `export`, `bulk.*`, `restore`, `more`, `moreFailed`, `sidebar.*`, `view.*`,
`tile.*`, `card.*`, `health.*`, `reason.*`, `activity.*`, `table.*`, `tasks.*`, `attention.none`,
`detail.*`, `inspector.*`, `folder.*`, `pause.*`, `resume.failed`, `settings.*`, `archive.*`,
`changes.*`) plus the
keys the page still uses from the application catalogue (`title`, `new`, `empty`,
`emptyFiltered`, `search`, `createTitle`, `card.*`, `table.*`, `health.*`, `inspector.*`, `field.*`,
`summary.blocked`) and `harness.common.cancel`. None is rendered raw.

## Gotchas

- **One native table in the template (do not regress).** `#centreTable` holds the only
  `<table [class]="theme.table" data-testid="projects-table">` line the b2 standard allows; activity,
  task list and last tasks all come from that template (context
  `{ kind, rows, showProject, titleKey }`; `titleKey` labels the region and the caption). A
  new column or row goes inside its branch, never a second `<table>`.
- **Task links need both a folder and the board plugin.** Without a folder, or while `board` is
  off, the title is plain text (no button); `tasks.noFolder` shows only when the task has no folder,
  so a task with a folder keeps its title with no extra text while `board` is off. The
  orchestration page is not reachable from here.
- **A `Board` update never grows the list past what is on screen.** `refreshTasks()` asks for one
  page with `limit` = current rows (at most 100, 50 when empty) and recomputes `taskPage` from the
  merged rows; the rest is dropped until Show more.
- **An unknown project must stay visible on an empty overview.** The top gate skips its empty
  branch while `onProject()` is set, so the `404` detail card shows even with no projects; the
  path project wins in `selectedProject` only when the overview lists it, so the inspector stays
  hidden for an unknown id.
- **The view group slot `group` mirrors `harnessUsageAttributionTheme`.** The two buttons set
  `fill` solid when active and outline otherwise, with `ariaPressed` and `role="group"`.
- **`?project` on a task list is a filter, not a selection.** It toggles on the same row and is
  written with `replaceUrl`; on `/projects` the same query keeps selecting the inspector.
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
pinned and archived rows, search, address and inspector, the Views rows and spend gate, the task
lists and `?project` filter, a task opening its orchestration page or showing noFolder, Show more
and the board refresh limit, the one-project overview cards and their empty texts, unknown project
and detail failure, the view group and project select keeping the view, the New project window with
registered and disk folders, the key conflict, the pause window, the resume approval question, the
activity filters, the month-versus-filtered readings, the stale-answer guard, loading/failure/empty/
no-result states, the bulk selection, search filtering, Escape, the bulk pause, resume with one
PIN prompt and archive failures, the CSV export, axe in light and dark (also while selecting), and
the `IDecafComponent` surface with the dark palette reaction. `helpers/address.spec.ts` proves the
two forms of address and an unknown view; `helpers/export.spec.ts` proves the projects CSV: one
line for each currency, formula protection and quoting of quotes, commas and line breaks.
