/**
 * @module harness-browser/ui/helpers/reconnect-plan
 * @description Reconnect backoff rules for the browser panel stream (dsh `closePlan`).
 */
import { BROWSER_BUSY_RETRY_MS, BROWSER_RECONNECT_DELAYS_MS } from "../../shared/constants.js";

export { BROWSER_BUSY_RETRY_MS, BROWSER_RECONNECT_DELAYS_MS };

/** Planned action after a stream close. */
export type BrowserClosePlan =
  | { kind: "retry"; delayMs: number }
  | { kind: "stop"; notice: "gone" | "no-chrome" | "failed" }
  | { kind: "lost" };

/**
 * @description What the panel does when its stream closes with `code` on `attempt`-th reconnect (0 = first).
 * @param {number} code - close/status code.
 * @param {number} attempt - retry attempt index.
 * @returns {BrowserClosePlan} retry, stop notice or lost.
 * @function closePlan
 */
export function closePlan(code: number, attempt: number): BrowserClosePlan {
  if (code === 4404) return { kind: "stop", notice: "gone" };
  if (code === 4503) return { kind: "stop", notice: "no-chrome" };
  if (code === 1013) return { kind: "retry", delayMs: BROWSER_BUSY_RETRY_MS };
  if (code === 1012 || code === 1006 || code === 1001 || code === 1005) {
    const delayMs = BROWSER_RECONNECT_DELAYS_MS[attempt];
    return delayMs === undefined ? { kind: "lost" } : { kind: "retry", delayMs };
  }
  return { kind: "stop", notice: "failed" };
}
