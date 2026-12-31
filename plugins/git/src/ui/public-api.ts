/**
 * @module harness-git/ui
 * @description Client entry of the git plugin (`@decaf-ts/harness-git/ui`).
 * @summary Re-exports the shared contracts, the transport and the components.
 * It never imports `backend/` or another plugin.
 */
export * from "../shared/index";
export * from "./transport/git.transport";
export * from "./transport/git.client";
export * from "./transport/git-host";
export { DcfHarnessGitCommitRowsComponent } from "./components/commit-rows/commit-rows.component";
export * from "./helpers/diff-target";
export * from "./helpers/session-operations";
export { DcfHarnessGitChangesTitleComponent } from "./components/changes-title/changes-title.component";
export { DcfHarnessGitDiffComponent } from "./components/diff/diff.component";
export { DcfHarnessGitSessionComponent } from "./components/session/session.component";
export { DcfHarnessGitChangesComponent } from "./components/changes/changes.component";
export * from "./helpers/session-count";
export * from "./helpers/error-copy";
export { DcfHarnessGitBranchComponent } from "./components/branch/branch.component";
export { DcfHarnessGitWorktreeToggleComponent } from "./components/worktree-toggle/worktree-toggle.component";
export * from "./helpers/auto-isolation";
export { DcfHarnessGitBranchLineComponent } from "./components/branch-line/branch-line.component";
export { DcfHarnessGitChangesSummaryComponent } from "./components/changes-summary/changes-summary.component";
export { DcfHarnessGitPullRequestButtonComponent } from "./components/pull-request-button/pull-request-button.component";
export { DcfHarnessGitPullRequestComponent } from "./components/pull-request/pull-request.component";
export { DcfHarnessGitWorktreesComponent } from "./components/worktrees/worktrees.component";
export { WorktreesLayoutModel } from "./layout/WorktreesLayoutModel";
export { DcfHarnessGitHeaderComponent } from "./components/header/header.component";
export { DcfHarnessGitFileListComponent } from "./components/file-list/file-list.component";
export { DcfHarnessGitFileRowComponent } from "./components/file-row/file-row.component";
export { DcfHarnessGitCommentBoxComponent } from "./components/comment-box/comment-box.component";
export { DcfHarnessGitFindBarComponent } from "./components/find-bar/find-bar.component";
export { DcfHarnessGitCommitDialogComponent } from "./components/commit-dialog/commit-dialog.component";
export { DcfHarnessGitGraphComponent } from "./components/graph/graph.component";
export * from "./helpers/git-panel";
export * from "./helpers/comments.service";
export * from "./helpers/open-in-app";
