# DcfHarnessNewWorkspaceDialogComponent (`ngx-decaf-harness-new-workspace-dialog`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Modal form that registers a folder on disk as a harness workspace. It is drawn in the shared
`ngx-decaf-harness-modal` (`@decaf-ts/harness-core/ui/common`), which owns the overlay, surface,
title, description, close button, focus trap, Tab order, Escape, backdrop, focus return and the
`dcfModalFooter` footer. The dialog owns the create flow: path, optional name, optional project,
the shared core folder field (`ngx-decaf-harness-folder-field`) with its folder tree and computer
chooser, and the `POST /workspaces` call. Hosts only open it and react to the result. Exported from
`@decaf-ts/harness-workspaces/ui`.

## Consumer API

```html
<ngx-decaf-harness-new-workspace-dialog
  [(open)]="createOpen"                 <!-- model<boolean>; true renders the modal -->
  (createdEvent)="onCreated($event)"    <!-- WorkspaceView of the created workspace -->
  (closeEvent)="onClosed()"             <!-- closed without creating -->
/>
```

| Member | Kind | Contract |
| --- | --- | --- |
| `open` | model, `false` | Opening resets the form and loads `projects()`. The modal writes `false` and emits `closeEvent` through the component's Cancel; the close button, Escape and a backdrop click emit `closeEvent` too. |
| `createdEvent` | output | Emits the created `WorkspaceView` after `createWorkspace` (the project choice travels in its `projectId`); the dialog is closed first. |
| `closeEvent` | output | Emits on Cancel, the modal close button, Escape and a backdrop click (never while `creating()`). |
| `uid`, `locale`, `refreshing`, `className`, `enableDarkMode` | `IDecafComponent` | Standard surface; the host toggles the dark palette class from `NgxMediaService`. |

## API flow

Reads `HarnessUiApi.projects()` (on each open; a failure leaves only "No project"). Opening preselects Default
(`id: "default"`, under its present name) when the catalog has it not archived; an archived
Default or an unreadable catalog leaves "No project". The shared folder
field reads the host directory routes (`hostDirectoryList`, `hostDirectoryCreate`,
`hostDirectoryPickAvailable`, `hostDirectoryPick`). When the path is committed (typed and left, or
chosen from the tree or the chooser) the dialog calls `projectSuggestion(path)`
(`GET /host/directory/project-suggest`), fills the project select with the suggested project
unless the person already chose one by hand, and shows under the select why: "Its folder is inside
{name}" or "Same repository owner as {name}" (`role="status"`, read by a screen reader). A
`default` suggestion selects Default with no reason line. A late answer for an older path is
dropped; a later folder with no match, a `null` answer or a failed request returns the select to
Default unless a project was chosen by hand. The dialog writes through `createWorkspace({ path,
title?, projectId? })`: `projectId` is sent only when the person chose a project by hand (`null`
for "No project") or a `folder` or `repository` suggestion is shown; otherwise it is omitted and
the server applies the rule. Create waits for no suggestion. A create failure stays in the dialog
as `role="alert"` text.

## Behaviour contracts (do not regress)

- The modal renders the dialog with `ngx-decaf-harness-modal`: title, description, close button
  and a footer aligned to the end with Cancel (outline) first, then Create Workspace (solid,
  primary). Neither footer button is `disabled` while a request runs; their handlers ignore clicks
  while `creating()` and the submit host carries `aria-busy="true"`; the modal close button and
  Escape are disabled while `creating()`.
- Submit with an empty path does not call the API: the folder field shows
  `harness.workspaces.field.pathRequired` under the input (`role="alert"`, referenced by the input
  `aria-describedby`, input `aria-invalid`). Typing or choosing a folder clears it.
- The folder field uses the library folder tree (host directory routes, `data-folder-*` hooks) and
  asks the host for the computer chooser availability; the chooser button appears only when the
  server reports it available.
- Escape closes the open project select list or the open folder tree alone; a second Escape closes
  the modal. The component listens on its host in the capture and bubble phases to keep the modal
  from closing when an inner list is open.
- The project suggestion fills the select only while the person has not picked a project by hand
  (`handleProjectChange`); after a manual choice no suggestion request is made and the suggestion
  line is cleared. A later path with no suggestion (or a failed request) clears the line and goes
  back to Default when the selection came from a suggestion.
- Default is preselected from the catalog only when its id is `default` and it is not archived.
  Create omits `projectId` unless the project was chosen by hand or a `folder`/`repository`
  suggestion is shown; a `default` suggestion or the early selection omits it so the server
  applies the rule.

## Styling

Kit controls are styled by their own props only: `ngx-decaf-button` `color`/`fill`, `ngx-decaf-input`
and `ngx-decaf-select` with no `className`. `theme.ts` holds only the form column, the field column
and the error line from the harness tokens (`--dcf-harness-fg`, `--dcf-harness-color-text-danger`).
The modal owns overlay and surface.

## Gotchas

- `ngx-decaf-select` applies its `className` to its internal label as well as the trigger: do not
  pass `className` to it.
- The library folder-input hides its chooser button through the wrapper's theme; see the
  `folder-field` README.

## Testids and translation keys

`modal-dialog`, `modal-close`, `modal-footer`, `new-workspace-form`, `-error`, `new-workspace-path`
(the folder input host; the library tree uses `data-folder-toggle`, `data-folder-panel`,
`data-folder-row`, `data-folder-enter`, `data-folder-up`, `data-folder-new`, `data-folder-create`,
`data-folder-use`, `data-folder-pick`), `-title`, `-project`, `-project-note` (the suggestion line),
`-submit`, `-cancel`.
Keys: `harness.workspaces.createTitle`, `createHint`, `field.projectInsideFolder`,
`field.projectSameOwner`, `field.*`, `component.folder_input.*` (core plugin) and
`harness.common.cancel`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/workspaces/src/ui/components/harness-new-workspace-dialog/*.spec.ts'
```

`harness-new-workspace-dialog.component.spec.ts` proves open/close through the modal, reset, project
catalog, create with and without a project, the project suggestion (fills the select, says why,
respects a manual choice, drops a late answer for an older path), failures, the empty-path error,
footer order and in-flight guards, Cancel/close/Escape/backdrop, Escape closing the folder tree and
the project list alone, the folder tree, every theme slot through the DOM, focus, the
`IDecafComponent` surface and the dark palette.
