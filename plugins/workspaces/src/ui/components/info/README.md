# info

`DcfHarnessWorkspacesInfoComponent` (`ngx-decaf-harness-workspaces-info`): the icon of the `actions` region of the top bar
and its floating box. `info.registry.ts` keeps what plugins give to it (`workspace.info.group`,
`workspace.info.environment`).

- Off, with no conversation with a first message: the native `disabled`, with no tooltip and no other text. With one,
  the button shows its name as the kit tooltip (`[ngx-decaf-tooltip]`, with `limit: 0`) instead of a native `title`.
- Open: `role="dialog"` with the focus inside, placed by `[dcfOverlayPanel]`. Escape and the icon close it and give the
  focus back; a click outside or Tab out close it and leave the focus where the person put it. A control that removes
  itself (Show more, Try again) hands the focus back to the box, and a `focusin` outside closes it.
- **Do not regress:** another conversation draws new entries, so a late answer of the old one is never drawn.

Spec: `info.component.spec.ts`.
