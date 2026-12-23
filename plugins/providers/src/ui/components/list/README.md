# list

`DcfHarnessProvidersListComponent` (`ngx-decaf-harness-providers-list`): the providers, the left position of
the providers section. It only lists. Inputs: `theme`, `className`, `uid`.

- One `ngx-decaf-button` (unstyled) per provider, made a tab by `harnessInnerAria`: arrows, Home and End move,
  only the selected one is in the Tab order. A status dot (ready, needs setup, off) with a text for screen
  readers.
- Loading, load error with retry, and no provider yet.
- Drawn, it reads the providers; destroyed, it saves what was typed and discards a draft.

The library `ngx-decaf-tab` has no place for the dot, `ngx-decaf-menu` navigates by route and
`ngx-decaf-list` is fed by a repository and has no selected item.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
