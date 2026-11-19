/**
 * Creates a promise that stays pending until `resolve` or `reject` is called.
 * Used to prove that concurrent dispatch modes really run handlers in parallel:
 * a sequential implementation would deadlock on the gate.
 */
export function deferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * Awaits a promise that is expected to reject and returns the rejection value
 * so the caller can inspect its type and code without `try`/`catch` noise.
 */
export async function captureRejection(
  promise: Promise<unknown>
): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("Expected the promise to reject, but it resolved");
    },
    (error: unknown) => error
  );
}

/** Waits for queued microtasks/timers (used for fire-and-forget bus events). */
export function nextTick(ms = 0): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
