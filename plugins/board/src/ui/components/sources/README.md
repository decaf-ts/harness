# DcfHarnessBoardSourcesComponent (`ngx-decaf-harness-board-sources`)

The sources of the board in Settings > Board sources (`/settings/board-sources`), owned by the
board plugin (`plugins/board/src/ui/components/sources`, entry `@decaf-ts/harness-board/ui`). The
title, Test connection, Save changes, the last sync line and the project selector are the layout
of `BoardSourcesLayoutModel`; this component draws the tabs of the sources and their cards.

## What it draws

- Loading and failure with Retry in the first card (`data-testid="board-sources-first"`).
- One tab per source (`ngx-decaf-tab`, items `state.tabs()`), the open tab in
  `DcfHarnessBoardSourcesService.activeIndex`.
- Card "Connection" (`harness.board.sources.connection`): the state row (`Connected` / `Off` /
  `Failing` badge, `data-testid="board-source-state"`, and the switch
  `data-testid="board-source-enabled"`), the connection form (`BoardJiraConnectionForm` or
  `BoardGithubConnectionForm` drawn by `ngx-decaf-renderer`), the key row
  (`data-testid="board-source-key-row"`: `keySaved` and Replace, or the password field
  `data-testid="board-source-key"`), and the danger button Remove the connection
  (`data-testid="board-source-forget"`, asks first through `HARNESS_BOARD_CONFIRM`).
- Card "Reading rules" (`harness.board.sources.rules`): `BoardSourceRulesForm` (Jira, with
  project keys and JQL) or `BoardGithubRulesForm` (GitHub) drawn by `ngx-decaf-renderer`.
- Card "Status mapping" (`harness.board.sources.statusMap`), only while connected: one row per
  line (`data-testid="board-source-status-row"`) with the two selects (column, action) and a
  `...` menu with Remove; under them the input (`data-testid="board-source-status-input"`) and
  Add. The help is `harness.board.sources.statusMapHelp`.
- Card "Field mapping" (`harness.board.sources.fieldMap`), only Jira and while connected:
  `BoardFieldMapForm` drawn by `ngx-decaf-renderer`.
- Card "What was done lately" (`harness.board.sources.log`), only while connected: a paged
  `ngx-decaf-harness-settings-rows` (`total`, `moreError`, `moreEvent` reads the next page) with
  the outcome badge and the relative time of each row, or
  `ngx-decaf-harness-settings-empty icon="history"` when it is empty.
- A source whose plugin is off draws only the first card, says `harness.board.sources.pluginOff`,
  and its switch turns the plugin on through `DcfHarnessNoticesService.setPluginEnabled`.
- A source with no saved key says `harness.board.sources.notConnected` and draws no status
  mapping, field mapping or log card.

## Contract

Selector `ngx-decaf-harness-board-sources`, no required inputs (`uid` names the controls). On
init it hands the service to `BoardSourcesHandler` and calls
`DcfHarnessBoardSourcesService.start(projectId)` with the `projectId` query parameter. The three
renderer forms are watched after every render: each new `ownedSession.formGroup` writes its
values into the open draft, so the layout's Save button knows when something changed.

## Saving

One Save sends the whole config in one `PUT /board/sources/:sourceId/settings`: the values of the
four forms and the status mapping are laid over the config that was read, so fields this screen
does not draw (write back, evidence) are kept. The typed key leaves the page memory after the
answer. A refused save keeps what was typed and shows the reason; a `403` shows the reason of the
limited device in the alert over the cards. Test and Save answers appear in a closable
`ngx-decaf-alert` (`data-testid="board-sources-notice"`).

## Texts

`harness.board.sources.*`, `harness.board.settings.*` and `harness.board.column.*` in
`plugins/board/src/ui/i18n/{en,pt}.json`.

## Words

board sources, integrations, Jira, GitHub, origens do quadro, integrações

## Not for

- The bar of the board with Sync and Bring by address: `HarnessBoardPage`.
- Changing the project selector or the heading: `BoardSourcesLayoutModel` and `BoardSourcesHandler`.

Spec: `sources.component.spec.ts` (`npm run test:frontend -- '../../../plugins/board/src/ui/components/sources/*.spec.ts'`).
