/**
 * @module harness-webhook/backend/http/local-access
 * @description Local-only access decision for the webhook settings route.
 * @summary Mirrors the open-in-app loopback rule: only the socket peer address
 * counts (`127.0.0.0/8`, `::1`, `0:0:0:0:0:0:0:1`, `::ffff:127.0.0.1`); proxy
 * headers are never consulted. Absent addresses fail closed.
 */

/** Outcome of the local-only access decision. */
export interface WebhookAccessDecision {
  /** Whether the caller may use the webhook settings route. */
  readonly allowed: boolean;
  /** Reason reported when denied. */
  readonly reason?: string;
}

/**
 * @description Decide whether a peer socket address may use the webhook settings route
 * @param {string | null | undefined} remoteAddress - the request peer socket address.
 * @return {WebhookAccessDecision} the decision and denial reason.
 * @function decideWebhookAccess
 * @category Plugins
 */
export function decideWebhookAccess(
  remoteAddress: string | null | undefined
): WebhookAccessDecision {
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
        reason: "Webhook settings are only available from the local machine",
      };
}
