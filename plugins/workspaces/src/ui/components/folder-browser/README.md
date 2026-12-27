# folder-browser

`ngx-decaf-harness-workspaces-folder-browser`: the server-side folder browser of the workspaces
plugin. The new-workspace dialog and the onboarding workspace step draw this one component.

- `path` (input, string, default `""`): folder listed first; empty lets the server pick its root.
  Read once when the browser is mounted.
- `newFolderName` (model, string): name typed in the create row; cleared after the folder is created,
  so a host that resets it on open can bind it two-way.
- `useEvent` (output, string): "Use this folder" pressed; carries the listed absolute path. The host
  fills its field and unmounts the browser.
- `closeEvent` (output, void): Escape pressed while the browser is on screen. An Escape already
  handled by a host dialog (`defaultPrevented`) is left alone, so the dialog closes it once.

Shows folders only (`GET /workspaces/picker/list`), stays within 200 px before scrolling, can go up,
enter a folder and create one (`POST /workspaces/picker/create`). Tests select by `data-testid`
(`new-workspace-browser-*`), kept from the dialog so its spec did not change.

Contract spec: `folder-browser.component.spec.ts` (`npm run test:frontend`).
