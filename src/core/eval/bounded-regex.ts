/**
 * @description Bounded execution for client-supplied eval regex graders.
 * @summary Runs every user pattern in a dedicated worker thread with a hard
 * per-test timeout, so no pattern shape (sequential quantifiers included) can
 * block the Node event loop. The worker source is inline and evaluated, so the
 * same compiled module resolves from both the ESM and CJS `lib` outputs without
 * a separate worker file. A timed-out or failed worker is terminated and
 * replaced on the next call, so teardown restores a usable executor.
 */

import { Worker } from "node:worker_threads";

/** Hard per-test wall-clock budget for one user regex test, in milliseconds. */
export const REGEX_TIMEOUT_MS = 50;

/**
 * @description Outcome of one bounded regex test.
 * @summary `timedOut` is the deterministic hard-timeout signal; `error` is
 * populated when the pattern is not a valid regular expression; `matched` is
 * only meaningful when neither is set.
 * @interface BoundedRegexResult
 * @category Evals
 */
export interface BoundedRegexResult {
  matched: boolean;
  timedOut: boolean;
  error?: string;
  elapsedMs: number;
}

/**
 * Inline worker body. It loads `worker_threads` with a dynamic `import`, which
 * runs in both an ESM `eval` worker (the harness package is `type: module`) and
 * a CommonJS one, so the ESM server and the CJS build share the same source.
 */
const REGEX_WORKER_SOURCE = `
import("node:worker_threads").then(({ parentPort }) => {
  parentPort.on("message", (message) => {
    try {
      const matched = new RegExp(message.pattern).test(message.text);
      parentPort.postMessage({ id: message.id, matched, timedOut: false });
    } catch (error) {
      parentPort.postMessage({
        id: message.id,
        matched: false,
        timedOut: false,
        error: error && error.message ? error.message : String(error),
      });
    }
  });
  parentPort.postMessage({ id: 0, ready: true });
});
`;

/**
 * @description Message shape posted back by the inline regex worker.
 * @summary `id` correlates a reply with its in-flight request; `matched` and
 * `timedOut` are absent from the readiness handshake, and `error` is populated
 * when the worker rejects an invalid pattern.
 * @interface WorkerReply
 * @category Evals
 */
interface WorkerReply {
  id: number;
  ready?: boolean;
  matched?: boolean;
  timedOut?: boolean;
  error?: string;
}

/**
 * @description Serialize user regex tests onto one reusable worker thread.
 * @summary Calls are queued so a single worker handles one pattern at a time;
 * a timeout terminates the worker and the next call lazily spawns a fresh one.
 * The worker is `unref`ed so an idle executor never keeps the process alive.
 * @class BoundedRegexExecutor
 * @category Evals
 * @example
 * ```typescript
 * const executor = new BoundedRegexExecutor();
 * const result = await executor.test("^a*a*a*a*$", "aaaa!");
 * if (result.timedOut) rejectUnsafe();
 * ```
 */
export class BoundedRegexExecutor {
  private worker?: Worker;
  private workerReady?: Promise<void>;
  private nextId = 0;
  private tail: Promise<void> = Promise.resolve();

  /**
   * @description Test one user-supplied pattern against one capped input.
   * @param {string} pattern The user regex source.
   * @param {string} text The already-capped candidate text.
   * @param {number} [timeoutMs] Hard per-test budget; defaults to
   * {@link REGEX_TIMEOUT_MS}.
   * @return {Promise<BoundedRegexResult>} the bounded test outcome.
   */
  test(
    pattern: string,
    text: string,
    timeoutMs: number = REGEX_TIMEOUT_MS
  ): Promise<BoundedRegexResult> {
    const result = this.tail.then(() =>
      this.executeOne(pattern, text, timeoutMs)
    );
    this.tail = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(REGEX_WORKER_SOURCE, { eval: true });
    worker.unref();
    this.worker = worker;
    // Worker startup (isolate + inline module evaluation) is not part of the
    // per-test regex budget. Under a loaded test runner a cold thread can take
    // longer than the budget to come up, which must not read as a catastrophic
    // pattern. Resolve readiness from the worker's handshake before the timer
    // starts; the caller still bounds startup through this rejection path.
    this.workerReady = new Promise<void>((resolveReady, rejectReady) => {
      const cleanup = (): void => {
        worker.off("message", onReady);
        worker.off("error", onError);
        worker.off("exit", onExit);
      };
      const onReady = (reply: WorkerReply): void => {
        if (reply && reply.id === 0 && reply.ready === true) {
          cleanup();
          resolveReady();
        }
      };
      const onError = (error: Error): void => {
        cleanup();
        rejectReady(error);
      };
      const onExit = (code: number): void => {
        cleanup();
        rejectReady(new Error(`regex worker exited with code ${code}`));
      };
      worker.on("message", onReady);
      worker.on("error", onError);
      worker.on("exit", onExit);
    });
    // The executor is serialized via `tail`, so an unconsumed readiness
    // rejection between calls must not surface as an unhandled rejection.
    this.workerReady.catch(() => undefined);
    return worker;
  }

  private dropWorker(worker: Worker): void {
    if (this.worker === worker) {
      this.worker = undefined;
      this.workerReady = undefined;
    }
    worker.removeAllListeners();
    void worker.terminate().catch(() => undefined);
  }

  private async executeOne(
    pattern: string,
    text: string,
    timeoutMs: number
  ): Promise<BoundedRegexResult> {
    const startedAt = Date.now();
    const elapsed = (): number => Date.now() - startedAt;
    let worker: Worker;
    try {
      worker = this.ensureWorker();
    } catch (error: unknown) {
      return {
        matched: false,
        timedOut: false,
        error: error instanceof Error ? error.message : String(error),
        elapsedMs: elapsed(),
      };
    }

    try {
      await this.workerReady;
    } catch (error: unknown) {
      this.dropWorker(worker);
      return {
        matched: false,
        timedOut: false,
        error: error instanceof Error ? error.message : String(error),
        elapsedMs: elapsed(),
      };
    }

    const id = (this.nextId += 1);
    return new Promise<BoundedRegexResult>((resolveResult) => {
      let settled = false;
      const timer = setTimeout(() => {
        finish({
          matched: false,
          timedOut: true,
          elapsedMs: elapsed(),
        });
        this.dropWorker(worker);
      }, timeoutMs);

      const finish = (result: BoundedRegexResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.off("message", onMessage);
        worker.off("error", onError);
        worker.off("exit", onExit);
        resolveResult(result);
      };
      const onMessage = (reply: WorkerReply): void => {
        if (!reply || reply.id !== id) return;
        finish({
          matched: reply.matched === true,
          timedOut: reply.timedOut === true,
          error: reply.error,
          elapsedMs: elapsed(),
        });
      };
      const onError = (error: Error): void => {
        finish({
          matched: false,
          timedOut: false,
          error: error instanceof Error ? error.message : String(error),
          elapsedMs: elapsed(),
        });
        this.dropWorker(worker);
      };
      const onExit = (code: number): void => {
        finish({
          matched: false,
          timedOut: false,
          error: `regex worker exited with code ${code}`,
          elapsedMs: elapsed(),
        });
        this.dropWorker(worker);
      };

      worker.on("message", onMessage);
      worker.on("error", onError);
      worker.on("exit", onExit);
      try {
        worker.postMessage({ id, pattern, text });
      } catch (error: unknown) {
        finish({
          matched: false,
          timedOut: false,
          error: error instanceof Error ? error.message : String(error),
          elapsedMs: elapsed(),
        });
        this.dropWorker(worker);
      }
    });
  }
}
