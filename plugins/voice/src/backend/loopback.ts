/**
 * @module harness-voice/backend/loopback
 * @description Local-only recording access decision.
 * @summary `decideVoiceAccess` allows loopback socket addresses (`127.0.0.0/8`, `::1`,
 * `0:0:0:0:0:0:0:1`, `::ffff:127.0.0.1`) and denies every other or absent address. The socket
 * peer address is the only input; proxy headers are never consulted. Opening the microphone
 * of the machine is a machine action: start, stop and cancel answer it only from the machine
 * itself, with the same rule as `plugins/open-in-app/src/backend/loopback.ts`.
 */

/** Outcome of the local-only access decision. */
export interface VoiceAccessDecision {
  /** Whether the caller may record, stop or cancel. */
  readonly allowed: boolean;
  /** Reason reported when denied. */
  readonly reason?: string;
}

/**
 * @description Decide whether a peer socket address may use the microphone of the machine
 * @param {string} [remoteAddress] - the request peer socket address.
 * @return {VoiceAccessDecision} the decision and denial reason.
 * @function decideVoiceAccess
 */
export function decideVoiceAccess(
  remoteAddress: string | null | undefined
): VoiceAccessDecision {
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
        reason: "Recording is only allowed from the local machine",
      };
}
