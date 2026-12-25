/**
 * @module harness-plugin-sdk/live
 * @description Base class of every live stream of the server
 * @summary A plugin says the name of its stream, checks what the page sent and connects its source.
 * The connection, the order, the slow reader and the errors belong to the harness: one WebSocket per
 * browser tab carries all the streams, and no plugin opens a connection of its own. Registered with
 * `ctx.registerLive(new MyStream())`.
 */
import { PluginError } from "@decaf-ts/ui-decorators/plugin";

/** The end of one open stream, given to {@link LiveStream.connect}. */
export interface LiveLink<D> {
  /** Order of the last item the page has. */
  readonly after?: number;
  /** Port of the server the page is connected to. */
  readonly localPort?: number;
  /** Tells the page that the source is connected; sent by itself after `connect()` when not called. */
  opened(seq?: number): void;
  /** Sends one item; `false` when the page is behind. */
  send(data: D, meta?: { event?: string; seq?: number }): boolean;
  /** Calls the listener once the page caught up; returns its disposer. */
  onDrain(listener: () => void): () => void;
  /** Calls the listener once nothing leaves for `ms`; returns its disposer. */
  watchStall(ms: number, listener: () => void): () => void;
  /** This stream ended, whoever ended it. */
  onClose(listener: () => void): void;
  /** The connection of the browser tab ended. */
  onPageGone(listener: () => void): void;
  /** Ends the stream after what is queued. */
  end(): void;
  /** Drops the queue of this stream, never the connection of the tab; the page opens it again. */
  destroy(): void;
}

/** One value of a {@link LiveSource}, as Nest writes it in an event stream. */
export interface LiveMessage<D> {
  readonly data: D;
  readonly type?: string;
  readonly id?: string;
}

/** What {@link LiveStream.follow} reads: an `Observable`, without depending on rxjs. */
export interface LiveSource<D> {
  subscribe(observer: {
    next: (message: LiveMessage<D>) => void;
    error: (error: unknown) => void;
    complete: () => void;
  }): { unsubscribe(): void };
}

/**
 * @description Base class of a live stream of the server
 * @template P - what the page sends to open it.
 * @template D - what one item carries.
 * @class LiveStream
 * @memberOf module:harness-plugin-sdk/live
 * @example
 * ```typescript
 * export class ClockStream extends LiveStream<{ zone: string }, string> {
 *   readonly name = "clock";
 *   params(raw: unknown) { return { zone: requiredText(raw, "zone") }; }
 *   connect({ zone }: { zone: string }, link: LiveLink<string>) { return clock.watch(zone, (now) => link.send(now)); }
 * }
 * // bundle.ts
 * ctx.effect(ctx.registerLive(new ClockStream()));
 * ```
 */
export abstract class LiveStream<P = void, D = unknown> {
  /** Name the screen asks for, for example `terminal`. */
  abstract readonly name: string;

  /** What the server catalogue says of the stream; shown in the plugin's generated list. */
  readonly description?: string;

  /** Checks what the page sent; throws a 4xx error to refuse. */
  abstract params(raw: unknown): P | Promise<P>;

  /** Connects the source. What it returns runs when the stream closes. */
  abstract connect(
    params: P,
    link: LiveLink<D>,
    ...args: unknown[]
  ): void | (() => void) | Promise<void | (() => void)>;

  /**
   * @description Sends every value of an Observable
   * @summary Its end ends the stream. A failure drops the stream, and the page opens it again.
   * A message the page already has, by {@link seqOf}, is not sent.
   * @param {LiveSource} source - the Observable.
   * @param {LiveLink} link - the open stream.
   * @return {function(): void} stops following.
   */
  protected follow(source: LiveSource<D>, link: LiveLink<D>): () => void {
    let last = link.after;
    const subscription = source.subscribe({
      next: (message) => {
        const seq = this.seqOf(message);
        if (seq !== undefined) {
          if (last !== undefined && seq <= last) return;
          last = seq;
        }
        link.send(message.data, { event: message.type, seq });
      },
      error: () => link.destroy(),
      complete: () => link.end(),
    });
    return () => subscription.unsubscribe();
  }

  /** Order of an item, only for a stream that can replay; none by default. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected seqOf(message: LiveMessage<D>): number | undefined {
    return undefined;
  }
}

/**
 * @description Reads one required text of what the page sent
 * @param {unknown} raw - the parameters as they came.
 * @param {string} field - name of the text.
 * @return {string} the text.
 * @throws {PluginError} 400 when it is missing or empty.
 * @function requiredText
 * @memberOf module:harness-plugin-sdk/live
 */
export function requiredText(raw: unknown, field: string): string {
  const value = (raw as Record<string, unknown> | null | undefined)?.[field];
  if (typeof value !== "string" || !value.trim()) {
    throw new PluginError(`"${field}" is required`);
  }
  return value;
}
