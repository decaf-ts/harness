/**
 * @module harness-git/ui/helpers/error-copy
 * @description Readable copy of a refused git operation.
 * @summary Maps each stable `GitErrorCode` to its dictionary key under `harness.git.selector.error.`,
 * naming at most the listed files and the count of the rest.
 */
import type { GitOperationError } from "../../shared/index";

/** Translation lookup: key plus optional interpolation parameters. */
export type GitTranslate = (
  key: string,
  params?: Record<string, unknown>
) => string;

/** Error keys of the operation rejections, by stable code. */
const CODE_KEYS: Readonly<Record<string, string>> = {
  "conflicts-present": "conflictsPresent",
  "operation-in-progress": "operationInProgress",
  "branch-in-other-worktree": "branchInOtherWorktree",
  "target-branch-not-found": "targetBranchNotFound",
  "invalid-branch-name": "invalidBranchName",
  "branch-already-exists": "branchAlreadyExists",
  "workspace-unknown": "workspaceUnknown",
  "invalid-worktree-name": "invalidWorktreeName",
  "worktree-already-exists": "worktreeAlreadyExists",
  "worktree-dirty": "worktreeDirty",
  "worktree-not-found": "worktreeNotFound",
  "worktree-is-main": "worktreeIsMain",
  "base-ref-not-found": "baseRefNotFound",
};

/** The blocked-file sentence tail: quoted paths plus the overflow count. */
function pathsText(error: GitOperationError, t: GitTranslate): string {
  const separator = t("harness.git.selector.error.pathsSeparator");
  const listed = (error.paths ?? []).map((path) => `"${path}"`).join(separator);
  const more =
    error.moreFiles !== undefined && error.moreFiles > 0
      ? ` ${t("harness.git.selector.error.moreFiles", { count: error.moreFiles })}`
      : "";
  return `${listed}${more}`;
}

/**
 * @description One readable message for a refused git operation
 * @param {GitOperationError} error - the refusal with its stable code.
 * @param {GitTranslate} t - translation lookup.
 * @returns {string} the sentence shown to the user.
 * @function gitErrorMessage
 */
export function gitErrorMessage(
  error: GitOperationError,
  t: GitTranslate
): string {
  if (error.code === "tracked-changes-would-be-overwritten") {
    return t("harness.git.selector.error.trackedOverwrite", {
      paths: pathsText(error, t),
    });
  }
  if (error.code === "untracked-changes-would-be-overwritten") {
    return t("harness.git.selector.error.untrackedOverwrite", {
      paths: pathsText(error, t),
    });
  }
  const key = CODE_KEYS[error.code];
  if (key) return t(`harness.git.selector.error.${key}`);
  return t("harness.git.selector.error.requestFailed", { error: error.message });
}

/**
 * @description The text of a failed request without the error class tags
 * @param {unknown} error - the caught value.
 * @returns {string} the message the server or the browser gave.
 */
export function gitFailureText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/^(?:\[\w+\]\[\d+\]\s*)+/, "");
}
