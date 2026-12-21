# Library components on the workspace screen keep Tailwind grays

`@decaf-ts/for-angular` components (card, tab, button, label, text area, file input, searchbar text, menu) carry `gray-*` and `white` utilities in their own class maps, so the harness class maps cannot replace them. `global.scss` overrides only the split-pane surface and the right-panel search field background.

Deferred: a library theming hook, or a scoped remap of the Tailwind gray variables to the harness tokens (needs an owner decision, because gray steps mean both text and surface).
