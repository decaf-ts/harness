# DcfHarnessGitFileListComponent

`ngx-decaf-harness-git-file-list`: the left file column of the Changes panel with the collapsible
Commits section under it.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `files` | input | files of the current filter |
| `activePath` | input | current file path |
| `tree` | input | groups files by folder (folders fold locally and emit `expandFolder`) |
| `commits` | input | `GitLogEntry[]` of the branch, newest first |
| `commitCount` | input | total commits shown at the Commits heading with locale grouping |
| `hasMoreCommits`, `loadingMore` | input | draws and disables "Load more" |
| `commitSelection` | input | `branch`, `uncommitted` or `commit:<hashFull>` marks its row |
| `loading`, `failure` | input | empty loading text or read error |
| `emptyText`, `emptyLink` | input | empty text and optional button (for example staged files link) |
| `commitsOpen` | input | Commits section open state |
| `pickFile`, `pickCommit`, `pickAllChanges`, `pickUncommitted` | output | row or shortcut pressed |
| `fileMenu`, `commitMenu` | output | `{ file, point }` / `{ commit, point }` from the more button, contextmenu or `Shift+F10` |
| `expandFolder`, `commitsToggle` | output | folder or Commits heading toggled |
| `loadMore`, `emptyLinkClick` | output | Load more pressed; empty link pressed |

Rows show type icon, name, status letter and counts; commit rows show subject, then `hash · author · age`
with ref chips (`HEAD` highlighted). Context menus and the outline/focus rings follow the theme.

Spec: `file-list.component.spec.ts`.
