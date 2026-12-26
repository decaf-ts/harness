# changes-summary

`DcfHarnessGitChangesSummaryComponent` (`ngx-decaf-harness-git-changes-summary`): the Changes group of the session info
box: number of files, lines added and removed (staged and unstaged), "No changes" as a row when clean ("more than" when
the status was cut) and the pull-request button (`ngx-decaf-harness-git-pull-request-button`) beside them. The clean text
is a row, not the `empty` input of the group: the group does not draw projected content while `empty` is set, and the
button still has to show with a clean tree. Outside a repository it draws nothing; before the first read it says it is
waiting. One read, shared with `branch-line` (`helpers/info.service.ts`), again when git says the workspace changed.

Spec: `changes-summary.component.spec.ts`.
