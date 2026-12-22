/**
 * @module harness-browser/backend/browser/lifetime
 * @description Waits that end with their owner.
 * @summary A session, an install job, a discovery and the plugin itself may end while something
 * waits on their behalf. Each owner has an `AbortSignal`; what waits checks it, or waits through
 * {@link untilAborted}, before it starts anything that would outlive the owner.
 */

/**
 * @description Wait for an operation, but not longer than its owner lives.
 * @param {Promise<T>} operation - what is waited for; it may go on by itself.
 * @param {AbortSignal} signal - aborted when the owner ends.
 * @returns {Promise<T>} the result of the operation.
 * @throws the reason of the signal, as soon as it is aborted.
 * @function untilAborted
 */
export async function untilAborted<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([operation, aborted]);
  } finally {
    if (onAbort !== undefined) signal.removeEventListener("abort", onAbort);
  }
}
