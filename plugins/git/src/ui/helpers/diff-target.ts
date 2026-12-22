/**
 * @module harness-git/ui/helpers/diff-target
 * @description What the diff pane shows and how its tab is named.
 */
import type { GitDiffRef } from "../transport/git-host";
import type { GitFileOp } from "./session-operations";

/** One change previewed in the changes tab. */
export type GitDiffTarget =
  | { readonly kind: "git"; readonly ref: GitDiffRef }
  | { readonly kind: "op"; readonly op: GitFileOp; readonly prior?: string };

/**
 * @description The tab key and title of a change
 * @summary The same change always gives the same key, so it is activated instead of opened twice.
 * @param {GitDiffRef} ref - the change.
 * @returns {{ key: string; title: string, tooltip?: string }} key, title and, for a file, its path.
 */
export function diffTabOf(ref: GitDiffRef): { key: string; title: string; tooltip?: string } {
  const worktree = encodeURIComponent(ref.worktree ?? "");
  if (ref.kind === "worktree") {
    return {
      key: `w:${worktree}:${ref.staged ? "s" : "u"}:${ref.path}`,
      title: ref.path.slice(ref.path.lastIndexOf("/") + 1),
      tooltip: ref.path,
    };
  }
  return { key: `c:${worktree}:${ref.hashFull}`, title: `${ref.hash} ${ref.subject}` };
}

/** Identity of a previewed change. */
export function diffTargetKey(target: GitDiffTarget): string {
  return target.kind === "op" ? `op:${target.op.id}` : diffTabOf(target.ref).key;
}
