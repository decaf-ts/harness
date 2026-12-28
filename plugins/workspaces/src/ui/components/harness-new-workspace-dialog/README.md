# DcfHarnessNewWorkspaceDialogComponent (`ngx-decaf-harness-new-workspace-dialog`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Modal form that registers a folder on disk as a harness workspace. Extracted from
`HarnessWorkspacesPage` so the home list (`HarnessWorkspacesList`, toolbar "New workspace") and
the page share one dialog. It owns the whole create flow: path, optional name, optional project,
the shared server-side folder browser (breadcrumb, list, Git badge, up, use, create folder) and
the `POST /workspaces` call.
Hosts only open it and react to the result. Exported from `@decaf-ts/harness-workspaces/ui`.

## Consumer API

```html
<ngx-decaf-harness-new-workspace-dialog
  [(open)]="createOpen"                 <!-- model<boolean>; true renders the dialog -->
  (createdEvent)="onCreated($event)"    <!-- WorkspaceView of the created workspace -->
  (closeEvent)="onClosed()"             <!-- closed without creating -->
/>
```

| Member | Kind | Contract |
| --- | --- | --- |
| `open` | model, `false` | Opening resets the form, loads `projects()` and focuses the dialog. The dialog writes `false` when it closes. |
| `createdEvent` | output | Emits the created `WorkspaceView` after `createWorkspace` (and `assignProjectWorkspace` when a project is chosen); the dialog is closed first. |
| `closeEvent` | output | Emits on Cancel, Escape and a backdrop click. |
| `uid`, `locale`, `refreshing`, `className`, `enableDarkMode` | `IDecafComponent` | Standard surface; the host toggles the dark palette class from `NgxMediaService`. |

## API flow

Reads `HarnessUiApi.projects()` (on each open; a failure leaves only "No project") and
`workspacePickerList(path)`. Writes through `createWorkspace({ path, title? })`,
`assignProjectWorkspace(projectId, workspaceId)` and `workspacePickerCreate(path, name)`.
A create failure stays in the dialog as `role="alert"` text. When the project assignment fails
the workspace exists: the dialog closes and emits `createdEvent` (behaviour kept from the page).

## Behaviour contracts (do not regress)

- `role="dialog"`, `aria-modal="true"`, `aria-labelledby` = `<uid>-new-workspace-title`.
- The overlay is a `popover="manual"` element shown with `showPopover()` after render, so it sits
  in the top layer and covers the viewport even inside the Ionic page, a card or a transformed
  ancestor. Where the Popover API is missing (jsdom) it stays a `fixed inset-0` overlay.
- Focus moves to the dialog on open and returns to the element that had it on close.
- Browse opens the shared folder browser directly under the path field and closes it when pressed
  again. Escape closes the folder browser first and returns focus to Browse, then the dialog. A
  backdrop click closes the dialog; a click inside does not.
- Submit with an empty path does not call the API: it shows `harness.workspaces.field.pathRequired`
  under the path input (`role="alert"`, id `<uid>-new-workspace-path-error`, referenced by the
  input `aria-describedby`, input `aria-invalid`). Typing or choosing a folder clears it.
- Footer: "Create workspace" first, then "Cancel", aligned to the start. Neither is `disabled`
  while a request runs (the kit's disabled style fails AA contrast); both handlers ignore clicks
  while `creating()` and the submit host carries `aria-busy="true"`.
- The browser lists visible directories only; entry names render as typed (`normal-case!`).

## Styling

Kit controls are styled by their own props only: `ngx-decaf-button` `color`/`fill`/`size`,
`ngx-decaf-input` and `ngx-decaf-select` with no `className`. `theme.ts` holds layout utilities
plus the overlay scrim and the dialog surface from the harness tokens
(`--dcf-harness-alias-surface-scrim`, `--dcf-harness-color-bg-elevated`,
`--dcf-harness-color-border`, `--dcf-harness-fg`, `--dcf-harness-fg-muted`,
`--dcf-harness-color-text-danger`), the same tokens as the rewind confirm dialog.

## Gotchas

- `ngx-decaf-select` applies its `className` to its internal label as well as the trigger: a
  bordered class string draws a box around the "Project" label. Do not pass `className` to it.
- The kit button forces `text-transform: capitalize` in its scoped SCSS; only an important
  utility (`normal-case!`) undoes it. Keep it on folder entries, where the name is data.

## Testids and translation keys

`new-workspace-form`, `-error`, `-path`, `-path-error`, `-browse`, `-title`, `-project`,
`-browser`, `-browser-up`, `-browser-use`, `-browser-crumb-<i>`, `-browser-entry-<name>`,
`-browser-folder-name`, `-browser-new`, `-browser-create`, `-browser-cancel-create`, `-submit`,
`-cancel`.
Keys: `harness.workspaces.createTitle`, `createHint`, `loading`, `filesEmpty`, `field.*`
(`titlePlaceholder` and `pathRequired` live in `src/frontend/src/assets/i18n/{en,pt}.json`) and
`harness.common.cancel`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/workspaces/src/ui/components/harness-new-workspace-dialog/*.spec.ts'
```

`harness-new-workspace-dialog.component.spec.ts` proves open/close, reset, project catalog,
create with and without a project, failures, the empty-path error, footer order and in-flight
guards, cancel/Escape/backdrop, the folder browser, every theme slot through the DOM, focus,
the `IDecafComponent` surface and the dark palette.
