# DcfHarnessWorkspacesPanesComponent

Selector `ngx-decaf-harness-workspaces-panes`. Draws the conversations of the Workspace page: one alone, where every
wrapper is `display: contents`, or two side by side with a heading for each and a `ShellResizeHandleComponent` divider.

- The chat of a pane is always in the same place of the template, tracked by the id of the pane: opening or closing the
  other never makes it again.
- `DcfHarnessPanesService` says which panes there are and which one rests; this component only tells it whether the region
  has room for two (721 px). The width is the one of the inner element: the host has no box and measures 0.
- Until the region is measured each pane takes half. The least for each is 360 px.
- The body of each pane is positioned (`relative`), so the absolutely placed chat fills its own pane alone; one pane
  keeps the `contents` wrappers and the chat fills the page region as before. With two panes the region itself is
  `absolute inset-0` in the positioned page (`.dcf-page`): the library page wrappers between the card and the slot have
  no height, so a `h-full` chain collapses to 0 and only the headings show.
- The pointer and the keyboard give a pane the focus on the capture phase. The close-pane shortcut of Settings >
  Keyboard shortcuts (`Ctrl+Alt+W`, or Control+Command+W (⌃+⌘+W) on a Mac by default) closes the one with the focus, and the composer
  that stays takes the keyboard.
- Choosing Split view on the conversation open in the only pane moves it to the second pane with the focus, keeping its
  unsent text, and opens a new conversation of the same workspace in the first; with two panes it only takes the focus.
- The same panes serve the orchestration page (`/orchestration/<workspaceId>`): the one writer of the address keeps the
  page on screen (`/orchestration`, with its `view` query parameter, never `task`) and the conversation object is the same
  as the Workspace one.

Specs: `one-pane.spec.ts` and `panes.component.spec.ts`, over the real services, chats, router and page stack of `testing.ts`.
