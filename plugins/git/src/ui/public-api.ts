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
export { DcfHarnessGitCommitRowsComponent } from "./components/harness-git-commit-rows/harness-git-commit-rows.component";
export * from "./helpers/diff-target";
export * from "./helpers/session-operations";
export { DcfHarnessGitArtifactDiffComponent } from "./components/artifact-diff/artifact-diff.component";
export { DcfHarnessGitChangesTitleComponent } from "./components/changes-title/changes-title.component";
export { DcfHarnessGitDiffComponent } from "./components/harness-git-diff/harness-git-diff.component";
export { DcfHarnessGitSessionComponent } from "./components/harness-git-session/harness-git-session.component";
export { DcfHarnessGitChangesComponent } from "./components/harness-git-changes/harness-git-changes.component";
export * from "./helpers/session-count";
export * from "./helpers/error-copy";
export { DcfHarnessGitBranchComponent } from "./components/harness-git-branch/harness-git-branch.component";
export * from "./helpers/auto-isolation";
