# DcfHarnessGitHeaderComponent

`ngx-decaf-harness-git-header`: the one-line header of the Changes panel. It draws the controls in
the fixed order file list, graph, branch, filter, Commit and more, and owns the branch and filter menus.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `branch` | input | current branch, or `HEAD` when detached |
| `base` | input | `{ name, hash }` when a base exists and differs from the current branch |
| `upstream`, `ahead`, `behind` | input | upstream name and counts; `↑n ↓m` is drawn when upstream exists and a count is above zero |
| `branches` | input | local branches of the searchable branch menu, current one checked |
| `filterKey`, `filterLabel` | input | chosen filter and its already translated label |
| `fileListOpen` | input | pressed state of the file-list toggle |
| `large` | input | shows the "Large diff" chip (hidden below 390 px by theme) |
| `commitDisabled` | input | disables Commit (no workspace or repository) |
| `toggleFileList`, `openGraph`, `openCommit` | output | header button pressed |
| `chooseBranch` | output | chosen branch name (not emitted for the current branch) |
| `chooseFilter` | output | one of the four header filters; `branch` is disabled with title when there is no base |
| `openMore` | output | panel-menu anchor (the `⋯` button) |

The header never wraps. The branch label, base, arrow, branch name, ahead/behind and chip have theme
classes in `theme.ts`; below 480 px the Commit label is `sr-only` and the button becomes icon only.
Menus are `ngx-decaf-harness-menu` panels (`git-branch-menu`, `git-filter-menu`) anchored to their button.
The branch button truncates inside its `max-w-[16rem]` host: the host is `overflow-hidden` and
shrinks its inner wrapper (`[&>div]:min-w-0`), and the inner button is `max-w-full`, so the button
never paints over the neighbouring filter control. Below 480 px of the panel (`@container` of
`git-changes`) the base branch and arrow are hidden so only the current branch name uses the
width; the base stays in the button `title` and `aria-label` (`base → branch`, plus upstream).

Icon-only buttons (file list, graph and more) name themselves with the kit tooltip
`[ngx-decaf-tooltip]` and keep their `aria-label`; they carry no native `title`. The branch button is not
icon only and keeps its `title`/`aria-label` with `base → branch`.

Spec: `header.component.spec.ts`.
