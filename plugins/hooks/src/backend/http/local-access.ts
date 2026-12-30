/**
 * @module harness-hooks/backend/http/local-access
 * @description Local-only access decision for the hooks HTTP routes.
 * @summary Copies the open-in-app loopback rule: only the socket peer address
 * counts (`127.0.0.0/8`, `::1`, `0:0:0:0:0:0:0:1`, `::ffff:127.0.0.1`); proxy
 * headers are never consulted. Absent addresses fail closed.
 */

/** Outcome of the local-only access decision. */
export interface HooksAccessDecision {
  /** Whether the caller may use the hooks routes. */
  readonly allowed: boolean;
  /** Reason reported when denied. */
  readonly reason?: string;
}

/**
 * @description Decide whether a peer socket address may use the hooks routes
 * @param {string | null | undefined} remoteAddress - the request peer socket address.
 * @return {HooksAccessDecision} the decision and denial reason.
 * @function decideHooksAccess
 * @category Plugins
 */
export function decideHooksAccess(
  remoteAddress: string | null | undefined
): HooksAccessDecision {
  const normalized = String(remoteAddress ?? "").trim().toLowerCase();
  const allowed =
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized === "::ffff:127.0.0.1" ||
    normalized.startsWith("127.");
  return allowed
    ? { allowed: true }
    : {
        allowed: false,
        reason: "Hooks settings are only available from the local machine",
      };
}
