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
  private stopped = false;

  /**
   * @param {function(): Promise<T>} read - the request.
   * @param {function(T): boolean} isRunning - whether the answer says something still runs.
   * @param {function(): void} [ended] - called once when what ran is over.
   */
  constructor(
    private readonly read: () => Promise<T>,
    private readonly isRunning: (value: T) => boolean,
    private readonly ended?: () => void
  ) {}

  /** Reads now, and keeps reading while something runs. */
  async refresh(): Promise<void> {
    clearTimeout(this.timer);
    if (this.stopped) return;
    try {
      const value = await this.read();
      if (this.stopped) return;
      this.value.set(value);
      this.error.set("");
      const running = this.isRunning(value);
      if (this.running && !running) this.ended?.();
      this.running = running;
    } catch (error: unknown) {
      if (this.stopped) return;
      this.error.set(error instanceof Error ? error.message : String(error));
    }
    clearTimeout(this.timer);
    if (this.running) this.timer = setTimeout(() => void this.refresh(), EVERY_MS);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}
