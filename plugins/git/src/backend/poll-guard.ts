/**
 * @module harness-git/backend/poll-guard
 * @description One bounded refresh loop that never overlaps itself, backs off
 * on consecutive failures and stops at a deadline.
 */

/** Timer injection seam; defaults to global setTimeout/clearTimeout. */
export interface PollTimers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const DEFAULT_TIMERS: PollTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

/** Options of one poll loop. */
export interface PollGuardOptions {
  /** Base interval between runs. */
  intervalMs: number;
  /** Runs stop entirely once this much wall time passed since start(). */
  deadlineMs: number;
  /** Cap for the failure backoff. */
  maxBackoffMs: number;
  /** Optional timer seam for tests. */
  timers?: PollTimers;
  /** Invoked once when the deadline fires. */
  onDeadline?: () => void;
  /** Invoked after a run settles with the consecutive-failure count. */
  onSettled?: (consecutiveFailures: number) => void;
  /** The task each tick runs; a rejection counts as failure. */
  onRun: () => Promise<void>;
}

/**
 * @description Owns one bounded poll loop
 * @class PollGuard
 */
export class PollGuard {
  private readonly options: Required<PollGuardOptions>;
  private handle: unknown;
  private running = false;
  private startedAt = 0;
  private stopped = false;
  private failures = 0;

  constructor(options: PollGuardOptions) {
    this.options = {
      timers: DEFAULT_TIMERS,
      onDeadline: () => {},
      onSettled: () => {},
      ...options,
    };
  }

  /**
   * @description Start the loop; later calls are ignored
   * @return {void}
   * @method
   */
  start(): void {
    if (this.startedAt !== 0) return;
    this.startedAt = Date.now();
    this.schedule(this.options.intervalMs);
  }

  /**
   * @description Stop the loop permanently and drop any pending tick
   * @return {void}
   * @method
   */
  stop(): void {
    this.stopped = true;
    this.options.timers.clear(this.handle);
    this.handle = undefined;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.handle = this.options.timers.set(() => {
      void this.tick();
    }, delayMs);
  }

  private delay(): number {
    const backoff = this.options.intervalMs * 2 ** Math.min(this.failures, 8);
    return Math.min(backoff, this.options.maxBackoffMs);
  }

  private async tick(): Promise<void> {
    if (this.stopped) return;
    if (this.running) return;
    if (Date.now() - this.startedAt >= this.options.deadlineMs) {
      this.stopped = true;
      this.options.onDeadline();
      return;
    }
    this.running = true;
    try {
      await this.options.onRun();
      this.failures = 0;
    } catch {
      this.failures += 1;
    } finally {
      this.running = false;
      this.options.onSettled(this.failures);
      this.schedule(this.delay());
    }
  }
}
