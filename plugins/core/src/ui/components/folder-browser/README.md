# folder-browser

`ngx-decaf-harness-folder-browser`: the shared server-side folder browser of the core plugin.
The folder field (`ngx-decaf-harness-folder-field`), the workspace onboarding step, the
new-workspace dialog and the global folder row draw it inside the form, not as a modal.

## Consumer API

- `path` (input, string, default `""`): folder listed first; empty lets the server pick its root.
  While the browser is on screen, changing it to an existing folder moves the list; a path that
  does not exist keeps the current listing without showing an error.
- `newFolderName` (model, string): name typed in the inline create row; cleared after creating or
  cancelling, so a host that resets it on open can bind it two-way.
- `useEvent` (output, string): "Use this folder" pressed; carries the listed absolute path. The host
  fills its field and unmounts the browser.
- `closeEvent` (output, void): Escape pressed while the browser is on screen. An Escape already
  handled by a host dialog (`defaultPrevented`) is left alone, so the dialog closes it once. The
  host closes the browser and gives the focus back to its "Choose"/"Browse" button.

## Layout and behaviour

- One bordered, rounded box in three parts divided by thin lines: top line, fixed-height scrolling
  list, bottom line.
- Top line: up icon button (off at the filesystem root), the path in the monospace token font as a
  breadcrumb (each part a button, last one stronger, `~` for the server home, middle cut with `…`
  when long), and the small filled "Use this folder" button.
- List: one whole-row button per visible directory, with folder icon (`folder-code` for a Git
  repository), name, a `Git` badge when `GET /workspaces/picker/list` reports `git: true`, and a
  chevron. Hidden folders are not shown. States: skeleton rows while loading, empty, refused with an
  alert, and a note when the server capped the list (`truncated`).
- Bottom line: "New folder" turns into an inline name field with "Create folder" and "Cancel";
  Enter in the name creates. A created folder reloads the listing at its path.
- Keyboard: ArrowUp/ArrowDown/Home/End move between rows, Enter clicks the focused row, Backspace
  goes up, Escape closes. The first row takes focus after the first listing.

## Server contract

`GET /workspaces/picker/list` keeps its allowed-root and forbidden-location checks unchanged; it
adds `git: true` on directory entries that hold a `.git` entry and returns the canonical `home`
directory for `~`. `POST /workspaces/picker/create` is unchanged.

Tests select by `data-testid` (`folder-browser-*`). Contract spec:
`folder-browser.component.spec.ts` (`npm run test:frontend`).
