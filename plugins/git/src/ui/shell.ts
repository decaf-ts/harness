/**
 * @module harness-git/ui/shell
 * @description What the application needs from the git plugin at start
 * (`@decaf-ts/harness-git/ui/shell`).
 * @summary The full entry (`/ui`) carries the panel components; anything imported statically from it
 * lands in the first load of the client. Nothing here may import a component.
 */
export { GIT_HOST, type IGitHost } from "./transport/git-host";
export { GitClient } from "./transport/git.client";
export { autoIsolationTarget } from "./helpers/auto-isolation";
export { diffTabOf } from "./helpers/diff-target";
export { gitSessionBadge } from "./helpers/session-count";
