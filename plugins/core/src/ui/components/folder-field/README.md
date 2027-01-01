# folder-field

`ngx-decaf-harness-folder-field` (`DcfHarnessFolderFieldComponent`): one form field that holds the
path of a folder, or of a file with `kind="file"`, of the server. It does not know what the path is
for: the caller gives the texts and decides what the path means. Exported by
`@decaf-ts/harness-core/ui`.

It wraps the library `ngx-decaf-folder-input` (label, text field, folder tree, create folder row and
the computer chooser button) and registers its handlers over the host directory routes: `listFolders`
and `createFolder` over `GET /host/directory/list` and `POST /host/directory/create` (the listing
falls back to the nearest existing ancestor when the typed folder does not exist yet), and
`pickFolder` over `GET`/`POST /host/directory/pick` when the server reports the computer chooser
available to the person at this computer. The library owns the tree, its keyboard model and its
Escape handling; texts come from `component.folder_input.*` in the core plugin i18n.

## Consumer API

It is a form field like the other inputs of the library, extending `DcfFormFieldDirective`:

- `value` (model, string): path shown in the input; two-way binding or `formControl`.
- `label`, `placeholder`, `helperText`, `required`, `disabled`, `readonly`, `error`: the library
  field bindings; `helperText` and `placeholder` are translation keys.
- `formControl` (model, `FormControl`): when bound, the field writes the typed or chosen path to the
  control (dirty) and follows its value changes.
- `testId` (input, default `folder-field`): test id of the `ngx-decaf-folder-input` host.
- `browse` (input, default `true`): whether the folder tree and the computer chooser are offered.
  Off leaves a typed path only and asks no chooser availability.
- `kind` (input, `"folder"` default, or `"file"`): what the field holds. A file field has only the
  computer chooser button (asked and posted as `kind: "file"`), no tree and no new folder row.
- `startPath` (input, string): folder the tree opens at; the value of the field when it is an
  absolute folder inside `rootPath`, else `rootPath`.
- `rootPath` (input, string): folder the tree starts at and cannot go above; a listing outside it
  opens at `rootPath` instead. It is a screen bound only: the server still refuses a choice outside
  its own folder (shows its refusal).
- `errorText` (input, string): already translated error shown under the field; it also marks the
  input `aria-invalid`. A validation error of `formControl` shows instead when `errorText` is empty.
- `theme` (input, `Partial<IFolderFieldTheme>`): one-level override of the class map. The only slot
  is `root`.
- Outputs: `inputEvent` on each typed value and on a folder chosen from the tree or the chooser
  (`{ value }`), `changeEvent` on commit and on a chosen folder (`{ value }`).

## Behaviour contracts

- The computer chooser button is shown only when `GET /host/directory/pick` (with the field's
  `kind`) answers `{ available: true }`. While it is not available the wrapper hides the library button and the
  space it reserves through the library `theme` (`pickHost`, `pickButton` hidden, `controlPick`
  empty) and registers no `pickFolder` handler, so the library never falls back to the browser
  folder chooser (which gives a name, not a path). The folder tree still works.
- `pickFolder` sends the typed path as start only when it looks absolute, else `rootPath` when
  that is absolute; a `400` retries once without a start. A cancelled chooser (`{ path: null }`)
  keeps the typed value. What the person types is kept exactly (a relative path or a placeholder
  such as `~` is not rewritten); a chosen path is absolute.
- The folder tree opens at an absolute folder inside `rootPath`, else `rootPath`, else the server's
  default folder (workspace or home) when the typed value is not an absolute folder; a folder
  listing outside `rootPath` is asked at `rootPath`.
- The helper stays while the error shows; the error renders in the field's `role="alert"` line and
  both ids are wired in `aria-describedby` (error first, then helper) with every referenced id in
  the DOM. The error line is the library `handlerError` signal written by the wrapper.
- `browse` off renders no tree chevron and no chooser button, and never changes the typed value.

## Gotchas

- The library still draws its chooser button when `window.showDirectoryPicker` exists and no
  `pickFolder` handler is registered; the hidden-theme rule above is what keeps it out of the
  screen. Remove it only when the library gains an input to hide the chooser.
- The library folder input names its chooser button and panel with folder words
  (`component.folder_input.pick`/`browse`) and draws `folder-open` also for a `kind="file"` field; the library lacks
  a kind, icon or label input (`workdocs/ai/artifacts/TICKET-31-12-2026-05-folder-input-offers-no-file-icon-or-labe.md`).
- The library exports no type for its theme map, so the wrapper's hiding override is an object
  literal, not a typed constant.

## Tests

`folder-field.component.spec.ts` (`npm run test:frontend`): typing, tree listing/enter/up/create/use
and Escape over the host directory routes, nearest ancestor fallback, the chooser available and
unavailable (button hidden when the browser fallback would appear), the `file` kind (chooser only)
and `rootPath` (tree starts there and never goes above), error and helper wiring, `formControl`,
theme slots and axe.
