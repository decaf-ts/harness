/**
 * @module harness-open-with/backend/loopback
 * @description Local-only launch access decision.
 * @summary `decideOpenWithAccess` allows loopback socket addresses
 * (`127.0.0.0/8`, `::1`, `0:0:0:0:0:0:0:1`, `::ffff:127.0.0.1`) and denies
 * every other or absent address. The socket peer address is the only input;
 * proxy headers are never consulted.
 */

/** Outcome of the local-only access decision. */
export interface OpenWithAccessDecision {
  /** Whether the caller may launch applications. */
  readonly allowed: boolean;
  /** Reason reported when denied. */
  readonly reason?: string;
}

/**
 * @description Decide whether a peer socket address may launch applications
 * @param {string} [remoteAddress] - the request peer socket address.
 * @return {OpenWithAccessDecision} the decision and denial reason.
 * @function decideOpenWithAccess
 */
export function decideOpenWithAccess(
  remoteAddress: string | null | undefined
): OpenWithAccessDecision {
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
        reason: "Opening applications is only allowed from the local machine",
      };
}
