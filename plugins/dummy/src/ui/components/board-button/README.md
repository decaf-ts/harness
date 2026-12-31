# board-button

`DcfHarnessDummyBoardButtonComponent` (`ngx-decaf-harness-dummy-board-button`): the example button another plugin adds to the
bar of the board through the slot `board.toolbar`. It shows the id of the project of the board in the title of its
`ngx-decaf-button` and its text in `dummy.boardButton.label`.

| Input | Value |
| --- | --- |
| `projectId` | project of the board; shown in the `title` of the button |
| `workspaceId` | workspace of the board |
| `sessionId` | conversation of the board |
| `className` | classes on the button |

It goes to the bar through `DummyBoardButtonPanel` (`../../panels.ts`), which declares the three inputs in `props.hostInputs`.
Spec: `board-button.component.spec.ts`.
