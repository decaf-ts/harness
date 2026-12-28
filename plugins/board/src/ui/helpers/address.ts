/**
 * @module harness-board/ui/helpers/address
 * @description Reads the parts of an orchestration page address.
 */

/** Parts of an `/orchestration/<workspaceId>` address. */
export interface OrchestrationAddressParts {
  /** Workspace of the page, or `null` when the address names none. */
  readonly workspaceId: string | null;
  /** Conversation opened beside the views, or `null`. */
  readonly sessionId: string | null;
  /** Task whose card is opened, or `null`. */
  readonly task: string | null;
  /** View shown, or `null` for the default one. */
  readonly view: string | null;
}

/**
 * @description Reads the workspace, conversation, task and view from an address.
 * @param {string} url - the address of the page, with or without origin.
 * @return {OrchestrationAddressParts} the parts; a missing one is `null`.
 */
export function orchestrationAddress(url: string): OrchestrationAddressParts {
  const parsed = new URL(url || "/", "http://harness.local");
  const match = /^\/orchestration\/([^/]+)/.exec(parsed.pathname);
  let workspaceId: string | null = null;
  if (match) {
    try {
      workspaceId = decodeURIComponent(match[1]);
    } catch {
      workspaceId = match[1];
    }
  }
  return {
    workspaceId,
    sessionId: parsed.searchParams.get("sessionId"),
    task: parsed.searchParams.get("task"),
    view: parsed.searchParams.get("view"),
  };
}
