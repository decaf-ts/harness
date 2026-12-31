# DcfHarnessGitFileListComponent

`ngx-decaf-harness-git-file-list`: the left file column of the Changes panel with the collapsible
Commits section under it.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `files` | input | files of the current filter |
| `activePath` | input | current file path |
| `tree` | input | groups files by folder (folders fold locally) |
| `commits` | input | `GitLogEntry[]` of the branch, newest first |
| `commitCount` | input | total commits shown at the Commits heading with locale grouping |
| `hasMoreCommits`, `loadingMore`, `commitsError` | input | infinite scroll state: asks for the next page, shows the loading row, and the error row with Retry |
| `commitSelection` | input | `branch`, `uncommitted` or `commit:<hashFull>` marks its row |
| `loading`, `failure` | input | empty loading text or read error |
| `emptyText`, `emptyLink` | input | empty text and optional button (for example staged files link) |
| `commitsOpen` | input | Commits section open state |
| `allChangesDisabled` | input | disables the All changes row when there is no base branch (title says why) |
| `pickFile`, `pickCommit`, `pickAllChanges`, `pickUncommitted` | output | row or shortcut pressed |
| `fileMenu`, `commitMenu` | output | `{ file, point }` / `{ commit, point }` from the more button, contextmenu or `Shift+F10` |
| `commitsToggle` | output | Commits heading toggled, with the next open state |
| `loadMore`, `emptyLinkClick` | output | next commits page asked (scroll near the bottom, first page not filling the section, or Retry); empty link pressed |

Rows show type icon, name, status letter and counts; commit rows show subject, then `hash · author · age`
with ref chips (`HEAD` highlighted). Context menus and the outline/focus rings follow the theme.
Both scroll sections are windowed with the library virtual list (`*dcfVirtualFor`): only the rows
around the viewport are drawn, with spacer divs; row heights are measured as they render, and the
estimates are 28 px (file/folder row) and 40 px (commit row). Each list is given its scroll section
explicitly (`scroller`), keys are the row path/folder key and the commit full hash, and a focused
row stays drawn while the window scrolls away.

The Commits list is infinite: there is no Load more button. `loadMore` is emitted when its scroll
section comes within 80 px of the bottom, when the first page does not fill it (once per commits
list, keyed by length and first/last hash), and from the Retry button of an error row (`commitsError`). One request at a time while
`loadingMore`; a loading row is shown under the list; an error stops the requests and shows the
message and Retry.

Spec: `file-list.component.spec.ts`.
