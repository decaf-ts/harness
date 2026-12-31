# DcfHarnessBoardSourcesComponent (`ngx-decaf-harness-board-sources`)

The sources of the board in Settings > Board sources (`/settings/board-sources`), owned by the
board plugin (`plugins/board/src/ui/components/sources`, entry `@decaf-ts/harness-board/ui`). The
title, Test connection, Save changes, the last sync line and the project selector are the layout
of `BoardSourcesLayoutModel`; this component draws the list of integrations (`part="list"`) and the
cards of the open source (`part="cards"`).

## What it draws

- The list (`part="list"`): a search input (`data-testid="board-source-search"`, placeholder
  `harness.board.sources.search`) that filters the source names, the sources grouped in
  `ngx-decaf-harness-settings-card` per group (`data-testid="board-source-group"`,
  `data-group` `tickets` / `code` / `other`, title `harness.board.sources.group.*`), each source a
  `ngx-decaf-harness-settings-item` with its state badge (`data-testid="board-source-row-state"`)
  and helper line (`helperText`: host of the address or project path, else
  `harness.board.sources.notConnectedShort`). The open source is marked `aria-current="true"`
  (`data-testid="board-source-row-<id>"`); a search with no match shows
  `ngx-decaf-harness-settings-empty` (`data-testid="board-source-search-none"`).
- The cards (`part="cards"`): loading and failure with Retry in the first card
  (`data-testid="board-sources-first"`). The open source is `state.activeSource()`, chosen from the
  address (`?source=<id>`) else the first connected source, else the first; another row asks
  `harness.board.sources.unsavedQuestion` through `HARNESS_BOARD_CONFIRM` while the open source has
  unsaved changes, then keeps `?source=<id>` in the address.
- Card "Connection" (`harness.board.sources.connection`): the state row (`Connected` / `Off` /
  `Failing` badge, `data-testid="board-source-state"`, and the switch
  `data-testid="board-source-enabled"`), the connection form (`BoardJiraConnectionForm`,
  `BoardGithubConnectionForm`, `BoardGitlabConnectionForm`, `BoardLinearConnectionForm` with its
  `teamKeys` field or `BoardZendeskConnectionForm` with `baseUrl` and `username`, drawn by
  `ngx-decaf-renderer`; Jira, GitHub and GitLab end with the `network` switch,
  `harness.board.sources.network` / `networkHelp`), the key row
  (`data-testid="board-source-key-row"`: `keySaved` and Replace, or the password field
  `data-testid="board-source-key"`), and the danger button Remove the connection
  (`data-testid="board-source-forget"`, asks first through `HARNESS_BOARD_CONFIRM`).
- Card "Reading rules" (`harness.board.sources.rules`): `BoardSourceRulesForm` (Jira, with
  project keys and JQL), `BoardGithubRulesForm` (GitHub and GitLab, first field `onlyLabels`
  with `harness.board.sources.onlyLabels` / `onlyLabelsHelp`, names separated by commas),
  `BoardLinearRulesForm` (the common switches only) or `BoardZendeskRulesForm` (first field
  `zendeskQuery` with `harness.board.sources.zendeskQuery`, and the write evidence help
  `harness.board.sources.writeEvidenceZendesk`, the note of the team) drawn by
  `ngx-decaf-renderer`; all have the write status, write evidence and write change
  switches. With the direction `pull` the write switches are disabled and the card says
  `harness.board.sources.writeOff` (`data-testid="board-source-write-off"`); the write
  change switch is also disabled while the write evidence switch is off.
- Card "Status mapping" (`harness.board.sources.statusMap`), only while connected: one row per
  line (`data-testid="board-source-status-row"`) with the two selects (column, action) and a
  `...` menu with Remove; under them the input (`data-testid="board-source-status-input"`) and
  Add, then the statuses the server saw (`source.statuses`) as a list of buttons
  (`data-testid="board-source-status-suggestions"`, one `board-source-status-suggestion` each)
  that put the status into the input; a status not in the list can still be typed. The help is
  `harness.board.sources.statusMapHelp`. With `writeStatus` on, for Jira, GitHub, GitLab, Linear
  and Zendesk, the card shows `harness.board.sources.statusBackHelp` and one `settings-item` for
  each visible column (`data-testid="board-source-status-back-row"`, `data-column` the column id),
  labelled with the column and carrying a `ngx-decaf-input` (`data-testid="board-source-status-back"`,
  name `statusBack-<columnId>`, placeholder `harness.board.sources.statusBack`) for Jira and
  Linear, or a `ngx-decaf-select` of the same test id and name for GitHub, GitLab and Zendesk
  with the options Do nothing (`""`), Open (`open`) and Closed (`closed`) from
  `state.statusBackOptions()`, plus Not planned (`not planned`) for GitHub only, and Pending
  (`pending`), On hold (`hold`) and Solved (`solved`) for Zendesk only; either stores the name
  in the source for that column.
- Card "Field mapping" (`harness.board.sources.fieldMap`), only Jira and while connected:
  `BoardFieldMapForm` drawn by `ngx-decaf-renderer`.
- Card "What was done lately" (`harness.board.sources.log`), only while connected: a paged
  `ngx-decaf-harness-settings-rows` (`total`, `moreError`, `moreEvent` reads the next page) with
  the outcome badge and the relative time of each row, or
  `ngx-decaf-harness-settings-empty icon="history"` when it is empty.
- A source whose plugin is off draws only the first card, says `harness.board.sources.pluginOff`,
  and its switch turns the plugin on through `DcfHarnessNoticesService.setPluginEnabled` with
  `source.plugin` when the server gave it (else `@decaf-ts/harness-board-<sourceId>`).
- A source with no saved key says `harness.board.sources.notConnected` and draws no status
  mapping, field mapping or log card.

## Contract

Selector `ngx-decaf-harness-board-sources`, input `part` (`list` or `cards`, default `cards`;
`uid` names the controls). The `cards` instance hands the service to `BoardSourcesHandler` and
calls `DcfHarnessBoardSourcesService.start(projectId, sourceId)` with the `projectId` and `source`
query parameters; the `list` instance draws the grouping and search of the same service. The three
renderer forms are watched after every render: each new `ownedSession.formGroup` writes its
values into the open draft, so the layout's Save button knows when something changed.

## Saving

One Save sends the whole config in one `PUT /board/sources/:sourceId/settings`: Jira sends its
connection and field map fields; GitHub sends `owner`, `repo`, `labels` (split by commas from
`onlyLabels`) and keeps a saved `state`; GitLab sends `projectPath`, `labels` and keeps a saved
`state`; Linear sends `teamKeys` (split by commas); Zendesk sends `baseUrl`, `username` and
`query` from `zendeskQuery`. Jira, GitHub and GitLab also send `baseUrl` and `network`; all send
the direction, interval, create-tasks, status-map, status-back and write switches; a field of
another source is never sent. The write switches are
sent as `writeStatus`, `writeEvidence` and `writeChange` (true only while `writeEvidence` is on);
`statusBack` is the trimmed non-empty names of the visible columns. The typed key leaves the page memory after the
answer. A refused save keeps what was typed and shows the reason under the field the server names
(the control of the renderer form, or an inline `data-testid="board-source-field-error"` under
the key, status map, field map or first card); the alert over the cards
(`data-testid="board-sources-alert"`) is for a `403` of a limited device and for failures that
name no field. Test and Save answers appear in a closable `ngx-decaf-alert`
(`data-testid="board-sources-notice"`). A quiet read (a plugin turned on, a connection removed,
a reload in the background) keeps what was typed in a tab that has unsaved edits.

## Texts

`harness.board.sources.*`, `harness.board.settings.*` and `harness.board.column.*` in
`plugins/board/src/ui/i18n/{en,pt}.json`.

## Words

board sources, integrations, Jira, GitHub, GitLab, Linear, Zendesk, origens do quadro, integrações

## Not for

- The bar of the board with Sync and Bring by address: `HarnessBoardPage`.
- Changing the project selector or the heading: `BoardSourcesLayoutModel` and `BoardSourcesHandler`.

Spec: `sources.component.spec.ts` (`npm run test:frontend -- '../../../plugins/board/src/ui/components/sources/*.spec.ts'`).
