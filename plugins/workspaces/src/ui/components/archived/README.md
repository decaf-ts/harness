# archived

`DcfHarnessWorkspacesArchivedComponent` (`ngx-decaf-harness-workspaces-archived`): the groups of the Archived
conversations section of the settings (key `archived`, group `data`), one core settings card for each workspace that has an
archived conversation, the one of the most recent conversation first. `ArchivedLayoutModel` draws what is over them: the
title with Delete all and Refresh, the card with the settings of the subject, and one filter line (workspace, count, search).

- **First row of a card:** a button as wide as the card, inside a heading, with the name of the workspace, "11 archived" at
  the right and `aria-expanded`/`aria-controls`. Every group is closed at first, and then only names and totals were read.
- **Open group:** its first 10 conversations and "Show more"; pressing it turns on the endless list of that group: the end of
  its rows coming into view asks for the next 60. Each group has its own end, so two open groups never mix.
- **Search or chosen workspace:** the groups found show open, and a group reads its rows when it comes into view. Closing one
  by hand works; without the filter the groups are as they were left.
- **Row:** title, last activity (`time` with `datetime`) and a menu with Open, Restore and Delete.
- **Delete all** (title line) takes the ids from the server: those of the chosen workspace, or all of them, also the ones never
  read; the search never narrows it. The question says the real number and the server refuses one restored meanwhile.
- **Deleting off** (`WorkspaceSettings.deleteConversations`, the switch over the list): no Delete in the menu, and Delete all is
  hidden by its own class, which looks for `data-delete-off` of this component in the section.

## Owners

| What | Who |
| --- | --- |
| Totals, filter, which groups are open, Delete all | `services/archived.store.ts`, which extends the store of the side menu: actions, questions and notices are the same |
| The rows of one group: 10, 60, reading again after a change, the failure of a page | `services/session-pages.ts`, one for each group |
| Search, order, count | the server: `GET /sessions/archived/groups`, `GET /sessions/archived`, `GET /sessions/archived/ids` |
| Title, buttons, settings, filter line | `layout/ArchivedLayoutModel.ts` with `handlers/archived-section.handler.ts` and `handlers/archived-settings.handler.ts` |

**Do not regress:** a change (a row restored or deleted here, a notice of another tab) is applied at once and 300 ms later the
totals and the open groups are read again in one request each: without it the next page skips or repeats a row.

Test ids: `archived-list`, `archived-group-<workspace>` (`none` without one), `archived-toggle`, `archived-row`,
`archived-menu-button`, `archived-menu-<id>`, `archived-show-more`, `archived-more-loading`, `archived-more-error`,
`archived-more-retry`, `archived-empty`, `archived-no-results`.
Specs: `archived.component.spec.ts`, `../../layout/ArchivedLayoutModel.spec.ts`.
