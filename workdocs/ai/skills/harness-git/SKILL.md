---
name: harness-git
description: Use the git plugin screens in the harness UI: Changes panel, header, file list and rows, embedded diff, comment box, commit dialog, graph, session history and worktrees. Use when changing a git component, wiring a change action (open file, comment, line range, viewed mark), or checking the git panel look and tooltips. Do NOT use for git backend services, routes, parsers or tools (skill harness-plugin), for shared harness components (harness-ui), or for settings pages (harness-settings).
---

# Harness git components

The git plugin UI lives in `plugins/git/src/ui/components/`, imported as
`@decaf-ts/harness-git/ui`. The plugin's rules are in `plugins/git/AGENTS.md`;
each component has its own `README.md` with the full binding table and behaviour.

Load `harness-plugin`, `harness-ui-components` and the matching `decaf-*` skills
before changing one of them, and read `references/decorators.md` first.

## Components

| Folder | Selector / class | What it is |
|:--|:--|:--|
| `changes/` | `ngx-decaf-harness-git-changes` (`DcfHarnessGitChangesComponent`) | The Changes panel: header, filters, file list, inline diff list, find bar, commit/graph/file modals, session history. Owns the state and reads the git transport. |
| `header/` | `ngx-decaf-harness-git-header` | One-line header: file-list toggle, graph, branch menu, filter menu, large-diff chip, Commit and more. |
| `file-list/` | `ngx-decaf-harness-git-file-list` | The file list column (flat or tree) and the Commits section, windowed. |
| `file-row/` | `ngx-decaf-harness-git-file-row` | Header row of one file in the diff list: chevron, icon, name, folder, rename origin, tag, counts, comment, viewed, open and menu. |
| `diff/` | `ngx-decaf-harness-git-diff` | One change's diff: preview, diff tab or embedded inline; folds, find highlight, line comments, redaction and reading views. |
| `comment-box/` | `ngx-decaf-harness-git-comment-box` | The box under a line, range or file to tell the agent what to change. |
| `find-bar/` | `ngx-decaf-harness-git-find-bar` | Find in changes bar (query, count, previous/next, close). |
| `commit-dialog/` | `ngx-decaf-harness-git-commit-dialog` | Framed modal to commit chosen files and optionally push. |
| `graph/` | `ngx-decaf-harness-git-graph` | Git Graph table, infinite list up to the 1000-commit backend cap; also read-only in the branch selector. |
| `session/` | `ngx-decaf-harness-git-session` | Session history list and operations for the Last turn preview. |
| `branch/` | `ngx-decaf-harness-git-branch-selector` | Branch selector with its dialogs (worktrees, graph, create/merge). |
| `branch-line/`, `changes-summary/`, `changes-title/`, `commit-rows/`, `pull-request/`, `pull-request-button/`, `worktree-toggle/`, `worktrees/` | see each README | Branch line, totals, title, commit rows, pull-request dialog/button, new-conversation worktree toggle and the Worktrees settings section. |
| `artifact-diff` (core) | `ngx-decaf-harness-git-artifact-diff` in `plugins/core/src/ui/components/artifact-diff` | The generic inline diff used by the git diff and gen-ui. |

The screens are host-agnostic: `GIT_HOST` (`src/ui/transport/git-host.ts`) gives what
needs the application (`openDiff`, `openFile` presence, `openSessionAt`,
`forgetWorkspace`). Never import `helpers/host.service.ts` from a component.

## Behaviours to keep

### Icon-only buttons use the kit tooltip

Every icon-only button of the git panel (file row actions and chevron, header icons,
diff fold arrows, refresh/open/close, comment-box actions, commit Generate, find-bar
buttons, graph refresh, worktrees menu) uses `[ngx-decaf-tooltip]` with
`{ text: ..., limit: 0, position: 'bottom' }` and keeps its `aria-label`. No native
`title` on an icon-only button and no `title` on an ancestor of one (the native
tooltip would show on top of the kit balloon). The directive removes its balloon when
the host is destroyed, so rows leaving a virtualised window leave none behind.
Rule and test: `harness-ui-components`, "Icon-only buttons and tooltips";
`tests/unit/structure/icon-button-tooltips.test.ts`.

```html
<ngx-decaf-button
  type="button"
  [unstyled]="true"
  [ariaLabel]="'harness.git.fileMenu.openFile' | translate"
  [ngx-decaf-tooltip]="{ text: ('harness.git.fileMenu.openFile' | translate), limit: 0, position: 'bottom' }"
  (clickEvent)="openFile.emit()"
>
  <ngx-decaf-icon name="arrow-up-right" [size]="13" aria-hidden="true" />
</ngx-decaf-button>
```

### Line marking in the diff

Where the diff has comment support (`lineFooter` set in
`ngx-decaf-harness-git-artifact-diff`, which the git diff passes for embedded diffs
with `comments !== false`):

- Each line number is a button ("Mark line {n}", `component.agent.artifact_diff.mark_line`)
  with `aria-pressed` while marked. Clicking it marks that line without opening the box.
- Shift+click (or Shift+Enter / Shift+Space) on another line number on the same side marks
  the range above or below; Shift on the other side starts a new single-line mark there.
- Enter or Space on a focused line number marks it; Escape clears the mark.
- Marks carry `data-line-selected="true"` and the `lineRange` ring (brand token, light and
  dark). Pressing `+` on a marked line opens the comment box already showing "Lines n–m".
- The old way keeps working: `+` opens a line, Shift+click/Shift+Enter on another `+`
  extends the range.
- Without `lineFooter` line numbers stay plain spans and nothing changes.

The git diff keeps comment drafts and marked lines (`markAnchor`/`markEnd`) in `helpers/diff-state.ts` across windowed rows;
closing a box clears the draft on the anchor line change as before.

### Open file from Changes in a modal

The row Open arrow and the file menu "Open file" open `ngx-decaf-harness-modal`
(`size="large"`, resizable, fullscreen toggle, no fixed height, title = workspace-relative path) with the Files viewer
(`ngx-decaf-harness-workspace-files-tab`) and an `openRequest` for the path. Reuse that
viewer; never write a second file viewer. Closing asks the viewer `canClose()`; when it
refuses (unsaved text with the files setting `askUnsaved` on) the modal opens again on
the same file with a new request token. With `askUnsaved` off the unsaved text stays in
the shared page buffer, so closing never drops it silently.
The modal uses `bodySize="blank"` and passes `hiddenControls="['path', 'tree']"` to the files tab:
the title already names the file, and no tree or search shows.

### Changes list look

The diff list is flat: `file-row` has no divider border and highlights on hover and
focus-within with the interactive-hover token; focus outlines of its controls stay
visible (brand primary). An expanded block is separated from the rows around it by
its top and bottom border and a small vertical margin (`data-expanded="true"` on
`fileBlock` of `changes/theme.ts`). Tokens only, light and dark.

### Lists, state and tests

- Diff rows and file-list rows are windowed with the library `*dcfVirtualFor` directive; keep per-row
  state in the panel's store (`helpers/diff-state.ts`), not in a component that
  unmounts when scrolled out.
- All texts live in `src/ui/i18n/{en,pt}.json`, the same keys in both.
- Specs sit beside the components (`*.component.spec.ts`):
  `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`.
- Changed components update their `README.md` and this skill in the same change.

## Not for

- Git backend services, controllers, parsers, tools or settings (skill
  `harness-plugin`; `plugins/git/AGENTS.md`).
- Generic harness components and the menu/component contract: `harness-ui-components`,
  `harness-ui`.
- The git settings page and its worktrees layout: `harness-settings`.
