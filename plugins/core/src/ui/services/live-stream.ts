/**
 * @module harness-core/ui/services/live-stream
 * @description Base class of every live stream of the screen.
 * @summary A class says the name of its stream and what it carries. Connecting, trying again, the
 * order and the errors belong to {@link DcfHarnessLiveService}; no screen opens a connection.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type { DcfHarnessLiveService, LiveHandle, LiveSink } from "./live.service";

/**
 * @description Base class of a live stream of the screen
 * @template P - what the stream asks for.
 * @template D - what one item carries.
 * @class DcfHarnessLiveStream
 * @category Harness UI
 */
export abstract class DcfHarnessLiveStream<P = void, D = unknown> {
  /** Name of the `LiveStream` of the server. */
  protected abstract readonly name: string;

  constructor(protected readonly live: DcfHarnessLiveService) {}

  /**
   * Opens the stream. The only door: it picks the carrier, so no caller knows which one runs.
   * @param {P} params - what the stream asks for.
   * @param {LiveSink<D>} sink - what to do with it.
   * @return {LiveHandle} closes it.
   * @method
   */
  open(params: P, sink: LiveSink<D>): LiveHandle {
    if (this.live.transport === "socket") return this.live.open(this.name, params, sink);
    const stop = new AbortController();
    const ready = new Promise<void>((resolve, reject) => {
      stop.signal.addEventListener("abort", () =>
        reject(new HarnessError(`The live stream "${this.name}" was closed`, "LiveClosedError", 499))
      );
      const carried: LiveSink<D> = {
        opened: (again, seq) => {
          resolve();
          sink.opened?.(again, seq);
        },
        item: (data, meta) => sink.item(data, meta),
        ended: (error) => {
          reject(error ?? new HarnessError(`The live stream "${this.name}" ended`, "LiveEndedError", 410));
          sink.ended?.(error);
        },
      };
      this.openSse(params, carried, stop.signal);
    });
    ready.catch(() => undefined);
    return { ready, close: () => stop.abort() };
  }

  /** Today's code of this stream, called as it is while `LIVE_TRANSPORT` is `"sse"`. */
  protected abstract openSse(params: P, sink: LiveSink<D>, signal: AbortSignal): void;
}

/**
 * @description Turns a failed stream into a {@link HarnessError} carrying its HTTP status when known
 * @param {unknown} error - the failure of today's reader.
 * @param {number} [fallback] - status used when the failure carries none.
 * @return {HarnessError} the error for the sink.
 * @function liveStreamError
 * @category Harness UI
 */
export function liveStreamError(error: unknown, fallback = 503): HarnessError {
  if (error instanceof HarnessError) return error;
  const status = (error as { status?: unknown } | null)?.status;
  const code =
    typeof status === "number" && status >= 400 && status <= 599 ? status : fallback;
  const message =
    error instanceof Error && error.message ? error.message : "The live stream failed";
  return new HarnessError(message, "LiveStreamError", code);
}
