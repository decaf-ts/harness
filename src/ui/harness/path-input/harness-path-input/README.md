# DcfHarnessPathInputComponent (`ngx-decaf-harness-path-input`)

Guide for LLM agents using this component. Read this before writing consumer code or touching the
component internals.

## What it is

A text field for a path, with a list under it to navigate folders and choose a folder or a file. The
component stores nothing and knows no endpoint: the caller passes the sources. Exported from
`@harness/ui`, with the types `IPathInputListing`, `IPathInputEntry`, `PathInputTarget` and
`PathInputPickMode`.

## Consumer API

```html
<ngx-decaf-harness-path-input
  [(value)]="path"
  [label]="'my.folder' | translate"
  [listEntries]="listEntries"
  [createFolder]="createFolder"
/>
```

```ts
readonly listEntries = (path?: string) => this.api.workspacePickerList(path);
readonly createFolder = (path: string, name: string) => this.api.workspacePickerCreate(path, name);
```

| Member | Kind | Contract |
| --- | --- | --- |
| `value` | model, `""` | Path typed or chosen. `valueChange` does not emit when the chosen path equals the current value. |
| `target` | input, `"folder"` | `folder` lists folders and offers "Use this folder"; `file` lists folders, then files. |
| `pickMode` | input, `"absolute"` | `relative` writes the path relative to `startDir`; without `startDir`, or outside it, the path stays absolute. |
| `startDir` | input | Folder the list never leaves, and the one it opens on without a value. |
| `listEntries` | input, required | `(path?) => Observable<{ path, entries }>`. Called without an argument to let the source choose its root. |
| `createFolder` | input | `(path, name) => Observable<string>`, answering the created absolute path. Unset hides the create row. |
| `pickPath` | input | `() => Promise<string \| null>`, the chooser of the host. Unset hides its button; a rejection hides it for good. |
| `label`, `placeholder` | input | Text already translated. |
| `required`, `error`, `ariaDescribedBy`, `disabled` | input | Forwarded to the kit input. The caller renders the error message. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | `IDecafComponent` | Standard surface; the host toggles the dark palette class from `NgxMediaService`. |

## Behaviour contracts (do not regress)

- A click on a folder enters it and never writes the value.
- The list opens on the value, else `startDir`, else the root of the source. With `target="file"` it
  opens on the parent folder of the value; a value ending in `/` names a folder and is listed as it is.
- Every listing goes through `list()`, which keeps the path inside `startDir` (whole segments, after
  `.` and `..`): anything outside lists `startDir`.
- Only the answer of the last request changes the list. Closing or destroying drops the pending one.
- The last good rows stay while a listing is pending and after it fails; "Use this folder" and create
  are disabled until a listing succeeds.
- Escape closes the list before the modal that holds the field, from any field of that modal. It is
  heard on the document in the capture phase, and only while the list is open.
- When a listing removes or disables the focused control, the list takes the focus. A choice or Escape
  returns it to the browse button, unless the user holds it outside the component.
- Names render as given (`normal-case`), never capitalized.
- A router navigation, or taking the field off the page, does not change the value (see Gotchas).
- A create answer that arrives after the user went to another folder does not move the list; back in the
  parent folder, it refreshes the rows.
- The clear button leaves the focus on its input, so Escape still closes the list before the modal.

## Gotchas

- `HarnessUiApi` methods need their `this`: pass an arrow function, not `api.workspacePickerList`.
- `startDir` limits the list, not the access: the user can type any path, and the source must check it.
- A source should answer with absolute POSIX paths. An answer outside `startDir` (a symlink resolved by
  the source) is replaced by the requested path.
- `ngx-decaf-input` drops its value (`undefined`) when a router navigation starts, when it is destroyed
  (BUG-21-12-2026-27 for both) and when its clear button is clicked, which emits no `inputEvent`.
  `undefined` is therefore never taken as a text: `syncText()` gives the kit its text back, and
  `handleClear()`, a capture-phase click listener, is the only thing that empties it.
- The app stylesheet hides the red border of an invalid field (BUG-21-12-2026-28): always render a
  message next to it.
- Closing the list while a folder is being created does not cancel it; its answer is ignored.

## Testids and translation keys

`path-input`, `path-input-field`, `-browse`, `-choose`, `-list`, `-up`, `-trail`, `-segment`, `-use`,
`-loading`, `-empty`, `-list-error`, `-rows`, `-row`, `-folder-name`, `-create`, `-create-error`.
Keys, owned by the app catalogue: `harness.pathInput.browse`, `loading`, `empty`, `up`, `useFolder`,
`newFolder`, `createFolder`, `chooseOnDisk`, and `harness.breadcrumb.label`.

## Spec

```bash
npm run test:frontend -- '../ui/harness/path-input/**/*.spec.ts'
```

`path-input-path.spec.ts` covers the path rules, `harness-path-input.component.spec.ts` the component.
