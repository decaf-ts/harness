/**
 * @module ui/harness/workspaces/workspace-new-session.registry
 * @description Target asked before a new session starts.
 * @summary The git plugin registers a target here to open a new session of a repository in a fresh
 * worktree. `WorkspaceService.newSession` asks the registered target first: a workspace id it
 * resolves starts the session there; anything else (no target, a rejection or an empty answer)
 * keeps the present workspace.
 */

/** Resolves the workspace a new session starts in, or `null`/`undefined` to keep the present one. */
export type NewSessionTarget = (
  workspaceId: string
) => Promise<string | null | undefined>;

let target: NewSessionTarget | null = null;

/**
 * @description Registers the target asked when a new session starts
 * @param {NewSessionTarget} next - resolver returning the target workspace id.
 * @returns {() => void} disposer that restores the previous target.
 * @function registerNewSessionTarget
 */
export function registerNewSessionTarget(next: NewSessionTarget): () => void {
  const previous = target;
  target = next;
  return () => {
    if (target === next) target = previous;
  };
}

/**
 * @description Current new-session target, if one is registered
 * @returns {NewSessionTarget | null} the registered target, or `null`.
 * @function currentNewSessionTarget
 */
export function currentNewSessionTarget(): NewSessionTarget | null {
  return target;
}
