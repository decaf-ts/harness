# DcfHarnessWorkspacesPanesComponent

Selector `ngx-decaf-harness-workspaces-panes`. Draws the conversations of the Workspace page,
one with `display: contents` alone or two side by side with a heading strip, close buttons and a
`ShellResizeHandleComponent` divider. Below 721 px only the focused pane is drawn and its heading
offers the other one. The pointer and keyboard focus give a pane the focus on capture. The
component tells `DcfHarnessPanesService` which panes are drawn so a resting pane keeps no injector,
no follower and no timer. It owns `HARNESS_PANES_CHAT`, defaulting to
`DcfHarnessWorkspacesChatComponent`, so a test may replace the chat drawn in each pane.
