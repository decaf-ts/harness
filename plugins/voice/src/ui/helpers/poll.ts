/**
 * @module harness-voice/ui/helpers/poll
 * @description Reads a state of the server, and again once a second while something runs.
 */
import { signal } from "@angular/core";

/** Time between two reads while something runs. */
const EVERY_MS = 1000;

/**
 * @description A value of the server followed while an install runs
 * @summary One timer at most; `stop` ends it for good.
 * @class VoicePoll
 */
export class VoicePoll<T> {
  readonly value = signal<T | null>(null);
  readonly error = signal("");
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private waiting = false;
  private stopped = false;

  /**
   * @param {function(): Promise<T>} read - the request.
   * @param {function(T): boolean} isRunning - whether the answer says something still runs.
   * @param {function(): void} [ended] - called once when what ran, or what waited, is over.
   * @param {function(T): boolean} [isWaiting] - whether something waits to happen: read again too.
   */
  constructor(
    private readonly read: () => Promise<T>,
    private readonly isRunning: (value: T) => boolean,
    private readonly ended?: () => void,
    private readonly isWaiting?: (value: T) => boolean
  ) {}

  /** Reads now, and keeps reading while something runs or waits. */
  async refresh(): Promise<void> {
    clearTimeout(this.timer);
    if (this.stopped) return;
    try {
      const value = await this.read();
      if (this.stopped) return;
      this.value.set(value);
      this.error.set("");
      const running = this.isRunning(value);
      const waiting = this.isWaiting?.(value) ?? false;
      if ((this.running && !running) || (this.waiting && !waiting)) this.ended?.();
      this.running = running;
      this.waiting = waiting;
    } catch (error: unknown) {
      if (this.stopped) return;
      this.error.set(error instanceof Error ? error.message : String(error));
    }
    clearTimeout(this.timer);
    if (this.running || this.waiting) this.timer = setTimeout(() => void this.refresh(), EVERY_MS);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}
