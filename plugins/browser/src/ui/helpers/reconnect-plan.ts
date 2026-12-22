/**
 * @module harness-browser/ui/helpers/reconnect-plan
 * @description Reconnect backoff rules for the browser panel stream (dsh `closePlan`).
 */
import { BROWSER_BUSY_RETRY_MS, BROWSER_RECONNECT_DELAYS_MS } from "../../shared/constants.js";

export { BROWSER_BUSY_RETRY_MS, BROWSER_RECONNECT_DELAYS_MS };

/** Planned action after a stream close. */
export type BrowserClosePlan =
  | { kind: "retry"; delayMs: number }
  | { kind: "stop"; notice: "gone" | "no-chrome" | "failed" | "unavailable" | "unauthorized" }
  | { kind: "lost" };

/**
 * @description What the panel does when its stream closes with `code` on `attempt`-th reconnect (0 = first).
 * @summary 4504 stops with the `unavailable` notice (missing backend route); 4401
 * with `unauthorized` (refused token); 4404 (`gone`), 4503
 * (`no-chrome`) and unknown codes stop with their notices; 1013 retries with the busy delay;
 * 1012/1006/1001/1005 back off and then report `lost`.
 * @param {number} code - close/status code.
 * @param {number} attempt - retry attempt index.
 * @returns {BrowserClosePlan} retry, stop notice or lost.
 * @function closePlan
 */
export function closePlan(code: number, attempt: number): BrowserClosePlan {
  if (code === 4401) return { kind: "stop", notice: "unauthorized" };
  if (code === 4504) return { kind: "stop", notice: "unavailable" };
  if (code === 4404) return { kind: "stop", notice: "gone" };
  if (code === 4503) return { kind: "stop", notice: "no-chrome" };
  if (code === 1013) return { kind: "retry", delayMs: BROWSER_BUSY_RETRY_MS };
  if (code === 1012 || code === 1006 || code === 1001 || code === 1005) {
    const delayMs = BROWSER_RECONNECT_DELAYS_MS[attempt];
    return delayMs === undefined ? { kind: "lost" } : { kind: "retry", delayMs };
  }
  return { kind: "stop", notice: "failed" };
}
