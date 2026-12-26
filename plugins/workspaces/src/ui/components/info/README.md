# info

`DcfHarnessWorkspacesInfoComponent` (`ngx-decaf-harness-workspaces-info`): the icon of the `actions` region of the top bar
and its floating box. `info.registry.ts` keeps what plugins give to it (`workspace.info.group`,
`workspace.info.environment`).

- Off, with no conversation with a first message: `aria-disabled`, so it stays in the tab order. The icon is a native
  `button` because `ngx-decaf-button` has no `aria-disabled`: a wish for the library.
- Open: `role="dialog"` with the focus inside, placed by `[dcfOverlayPanel]`. Escape and the icon close it and give the
  focus back; a click outside or Tab out close it and leave the focus where the person put it. A control that removes
  itself (Show more, Try again) hands the focus back to the box, and a `focusin` outside closes it.
- **Do not regress:** another conversation draws new entries, so a late answer of the old one is never drawn.

Spec: `info.component.spec.ts`.
