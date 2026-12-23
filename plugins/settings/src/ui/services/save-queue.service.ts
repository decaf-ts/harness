/**
 * @module harness-settings/ui/services/save-queue.service
 * @description The one save queue of the settings sections.
 * @summary A settings section saves on its own: one request at a time per key, the newest values
 * last. The service outlives the screens, so leaving one does not lose a waiting save. Each request
 * is bounded, so one that is never answered does not stop the next ones.
 */
import { Injectable } from "@angular/core";
import { HarnessError } from "@decaf-ts/harness/shared";

/**
 * Longest wait for the answer of one settings request. The API client sets no limit, and a request
 * that never answers would keep the section busy.
 */
export const SETTINGS_REQUEST_LIMIT_MS = 30_000;

/**
 * @description Bounds the wait for a settings request
 * @summary The request itself is not cancelled; its late answer is ignored.
 * @param {Promise<T>} request - Pending request.
 * @return {Promise<T>} The answer of the request.
 * @throws {HarnessError} When the request takes longer than {@link SETTINGS_REQUEST_LIMIT_MS}.
 * @function withinLimit
 */
export function withinLimit<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new HarnessError(
            `The server did not answer in ${SETTINGS_REQUEST_LIMIT_MS / 1000} seconds.`
          )
        ),
      SETTINGS_REQUEST_LIMIT_MS
    );
  });
  return Promise.race([request, limit]).finally(() => clearTimeout(timer));
}

/** What a save does with what waits under a key. */
export interface IHarnessSaveOptions<T> {
  /** What waits next when something already waits; the newest value by default. */
  readonly merge?: (waiting: T, next: T) => T;
  /** Called once nothing is left to send; only the one of the push that started the queue. */
  readonly idle?: () => void;
}

interface Job {
  readonly value: unknown;
  readonly send: (value: never) => Promise<void>;
}

interface Queue {
  next?: Job;
  sending?: Job;
  done: Promise<void>;
}

/**
 * @description Save queue of the settings sections
 * @class DcfHarnessSettingsSaveQueueService
 * @category Harness UI
 * @example
 * queue.push("memory", values, (next) => api.save(next));
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessSettingsSaveQueueService {
  private readonly queues = new Map<string, Queue>();

  /**
   * @description Queue a save
   * @summary It is sent at once when nothing is being sent under the key, else after it.
   * @param {string} key - what is saved; one request at a time per key.
   * @param {T} value - what to send.
   * @param {Function} send - sends it; it handles its own failure.
   * @param {IHarnessSaveOptions<T>} [options] - merge and idle.
   * @return {Promise<void>} resolves once nothing is left to send under the key.
   * @method
   */
  push<T>(
    key: string,
    value: T,
    send: (value: T) => Promise<void>,
    options: IHarnessSaveOptions<T> = {}
  ): Promise<void> {
    const queue = this.queues.get(key);
    const waiting = queue?.next?.value as T | undefined;
    const job: Job = {
      value: waiting !== undefined && options.merge ? options.merge(waiting, value) : value,
      send,
    };
    if (queue) {
      queue.next = job;
      return queue.done;
    }
    const started = { next: job } as Queue;
    this.queues.set(key, started);
    started.done = this.drain(key, started, options.idle);
    return started.done;
  }

  /** What waits to be sent under a key. */
  waiting<T>(key: string): T | undefined {
    return this.queues.get(key)?.next?.value as T | undefined;
  }

  /** What is being sent under a key and not answered yet. */
  sending<T>(key: string): T | undefined {
    return this.queues.get(key)?.sending?.value as T | undefined;
  }

  /** The newest value of a key not answered yet: the waiting one, else the one being sent. */
  latest<T>(key: string): T | undefined {
    const queue = this.queues.get(key);
    return (queue?.next ?? queue?.sending)?.value as T | undefined;
  }

  /** Whether something of the key waits or is being sent. */
  busy(key: string): boolean {
    return this.queues.has(key);
  }

  /** Resolves once nothing is left to send under the key. */
  async settled(key: string): Promise<void> {
    await this.queues.get(key)?.done;
  }

  /** Forgets what waits under a key; the request already sent goes on. */
  drop(key: string): void {
    const queue = this.queues.get(key);
    if (queue) queue.next = undefined;
  }

  private async drain(key: string, queue: Queue, idle?: () => void): Promise<void> {
    // `done` is set by the caller after the first request has started.
    try {
      for (let job = queue.next; job; job = queue.next) {
        queue.next = undefined;
        queue.sending = job;
        await job.send(job.value as never);
      }
    } finally {
      this.queues.delete(key);
      idle?.();
    }
  }
}
