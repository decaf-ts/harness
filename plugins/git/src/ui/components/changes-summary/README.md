# changes-summary

`DcfHarnessGitChangesSummaryComponent` (`ngx-decaf-harness-git-changes-summary`): the Changes group of the session info
box: number of files, lines added and removed (staged and unstaged), "No changes" when clean, "more than" when the status
was cut. Outside a repository it draws nothing; before the first read it says it is waiting. One read, shared with
`branch-line` (`helpers/info.service.ts`), again when git says the workspace changed.

Spec: `changes-summary.component.spec.ts`.
