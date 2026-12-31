# DcfHarnessBoardColumnsComponent (`ngx-decaf-harness-board-columns`)

Rows of the board columns in Settings > Board (`/settings/board`), owned by the board plugin
(`plugins/board/src/ui/components/columns`, entry `@decaf-ts/harness-board/ui`). The title, the
refresh button, New column, the project selector and the count are the layout of
`BoardLayoutModel`; this component draws the settings card and, inside it, one row per column.

## What it draws

- `ngx-decaf-harness-settings-card`: the wait while reading and the failure with Retry; the rows
  are its content (`ngx-decaf-harness-settings-rows` with `ngx-decaf-harness-settings-item`).
- One row (`data-testid="board-column-row"`, `data-column`, `data-origin`): the title, the muted
  line `Holds: <status> · Receives the cards of <source> · <project>`, the helper
  `harness.board.settings.forced` when the column is `forced` (shown because no other column holds
  its status), the origin badge (`Base`, `Plugin`, `Yours`), the visible switch
  (`data-testid="board-column-toggle"`) and the `...` button (`data-testid="board-column-more"`)
  that opens one `ngx-decaf-harness-menu` (`testId="board-column-menu"`).
- Rows of that menu, with the moves disabled at the ends of the visible list: Move up, Move down,
  Edit, then Delete (a person column, asks first through `HARNESS_BOARD_COLUMN_CONFIRM`) or Back
  to the original (a base or plugin column, no question).
- The New and Edit window (`ngx-decaf-harness-modal`, size `small`): `BoardColumnForm` drawn by
  `ngx-decaf-renderer` (`data-testid="board-column-form"`), the general refusal in
  `data-testid="board-column-form-error"`, Cancel and Save in `dcfModalFooter`. An edit hides the
  status field and sends the revision it was read with as `expectedRevision`.
- The action failure over the list (`ngx-decaf-alert`, `data-testid="board-columns-alert"`), for
  example the `403` of a limited device or a conflict; a `409` also reads the list again.

## Contract

Selector `ngx-decaf-harness-board-columns`, no required inputs (`uid` names the ids of the form
controls, default `dcf-harness-board-columns`). On init it hands the service to
`BoardColumnsHandler` and calls `DcfHarnessBoardColumnsService.start(projectId, edit)` from the
query parameters `projectId` (scope) and `edit` (column whose window opens). It observes
`BOARD_UPDATES` through `HARNESS_PAGE_UPDATES` and reads the list again when the board changes.
Styling comes from `harnessBoardColumnsTheme` (`theme.ts`); the component is standalone, OnPush
and `@Dynamic()`.

## Texts

`harness.board.settings.*` in `plugins/board/src/ui/i18n/{en,pt}.json`.

## Words

board columns, column settings, columns of the board, colunas do quadro

## Not for

- The board itself with its column head menu: `HarnessBoardPage`
  (`plugins/board/src/ui/components/harness-board-page`).
- Changing the scope selector or heading: `BoardLayoutModel` and `BoardColumnsHandler`.
