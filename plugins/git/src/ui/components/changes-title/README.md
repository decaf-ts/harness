# DcfHarnessGitChangesTitleComponent

`ngx-decaf-harness-git-changes-title`: the count beside the title of the changes tab, contributed to the slot
`sidebar.right.pane.tab.title` by `panels.ts`. It has no inputs: it reads `gitSessionBadge`, which the changes tab
writes while it reads its session.

- It draws nothing at `0`, and its host has no box: the tab keeps the width it has without a count.
- It never imports the full `/ui` entry: drawing a number must not download the Git screens.

Spec: `changes-title.component.spec.ts`.
