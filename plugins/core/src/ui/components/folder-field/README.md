# folder-field

`ngx-decaf-harness-folder-field` (`DcfHarnessFolderFieldComponent`): one form field that holds the
absolute path of a folder of the server. It does not know what the folder is for: the caller gives
the texts and decides what the path means. Exported by `@decaf-ts/harness-core/ui`.

## Consumer API

It is a form field like the other inputs of the library, extending `DcfFormFieldDirective`:

- `value` (model, string): path shown in the input; two-way binding or `formControl`.
- `label`, `placeholder`, `helperText`, `required`, `disabled`, `readonly`, `error`: the library
  field bindings; `helperText` and `placeholder` are translation keys.
- `formControl` (model, `FormControl`): when bound, the field writes the typed or chosen path to the
  control (dirty) and follows its value changes.
- `testId` (input, default `folder-field`): test id of the input; the other parts add `-choose`,
  `-helper` and `-error`.
- `browse` (input, default `true`): whether "Choose" is offered. Off leaves a typed path only.
- `startPath` (input, string): folder listed first when the browser opens; the value of the field
  when it is not given.
- `errorText` (input, string): already translated error shown under the field; it also marks the
  input `aria-invalid`. A validation error of `formControl` shows instead when `errorText` is empty.
- `browserOpen` (model, boolean): whether the folder browser is open; a two-way binding lets a host
  close it.
- `theme` (input, `Partial<IFolderFieldTheme>`): one-level override of the class map.
- Outputs: `inputEvent` on each typed value and on "Use this folder" (`{ value }`), `changeEvent`
  on commit and on "Use this folder" (`{ value }`).

## Behaviour contracts

- "Choose" toggles the shared folder browser (`ngx-decaf-harness-folder-browser`) below the row;
  "Use this folder" fills the input, closes the browser and moves the focus to the input. Escape
  closes the browser alone and gives the focus back to "Choose"; a host dialog Escape already
  handled (`defaultPrevented`) is left alone by the browser.
- The helper stays while the error shows; the rendered ids are wired in `aria-describedby` (error
  first, then helper) and every referenced id exists in the DOM.
- `browse` off never renders "Choose" nor the folder browser, and never changes the typed value.

## Layout

Label, input and "Choose" on one row at every width, then helper, error and the browser. Colours
come from the harness tokens; controls are styled by the kit through their own props.

## Tests

`folder-field.component.spec.ts` (`npm run test:frontend`): typing and choose, typed-only mode,
browser use/Escape and focus, error and helper wiring, `formControl`, theme slots and axe.
