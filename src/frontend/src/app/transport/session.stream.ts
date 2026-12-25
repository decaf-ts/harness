/**
 * @module harness-client/transport/session.stream
 * @description The durable events and live frames of one conversation, as a live stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import {
  DcfHarnessLiveService,
  DcfHarnessLiveStream,
  liveStreamError,
  type LiveSink,
} from "@decaf-ts/harness-core/ui/shell";
import { ReconnectingSseStream } from "../runtime/connection";
import { HarnessApiClient } from "../services/harness-api.client";

/** What the page asks the `session` stream for. */
export interface HarnessSessionStreamParams {
  readonly sessionId: string;
  /** Last durable order the page has: replay after it. Omitted: live from now. */
  readonly after?: number;
}

/** The durable event or live payload one item carries; `meta.event` names its channel. */
export type HarnessSessionStreamData = Record<string, unknown>;

const SESSION_EVENT_CHANNEL = "session/event";

/**
 * @description Events of one conversation (`session`)
 * @summary On the socket the base carries every stream and reopens it with the last durable order.
 * On the legacy carrier (`"sse"`) it calls today's code: with `after`, `ReconnectingSseStream` over
 * `openSessionStream` (the replay path); without it, `startEventStream` (the send path), with no
 * history read. Both carriers send the bearer token.
 * @class DcfHarnessSessionStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessSessionStream extends DcfHarnessLiveStream<
  HarnessSessionStreamParams,
  HarnessSessionStreamData
> {
  protected readonly name = "session";
  private readonly api = inject(HarnessApiClient);

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's session stream readers, used only while the carrier is SSE. */
  protected openSse(
    { sessionId, after }: HarnessSessionStreamParams,
    sink: LiveSink<HarnessSessionStreamData>,
    signal: AbortSignal
  ): void {
    if (after !== undefined) {
      let opened = false;
      let announced = false;
      let currentCursor: number | undefined = after;
      const announce = (cursor?: number): void => {
        if (announced) return;
        announced = true;
        const again = opened;
        opened = true;
        sink.opened?.(again, cursor ?? currentCursor);
      };
      const stream = new ReconnectingSseStream({
        initialCursor: after,
        open: ({ cursor, signal: generation }) => {
          currentCursor = cursor ?? after;
          announced = false;
          // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
          return this.api.openSessionStream(sessionId, cursor, generation);
        },
        onConnected: (cursor) => {
          currentCursor = cursor ?? currentCursor;
          announce(cursor);
        },
        onFrame: (frame) => {
          // A first frame can arrive before the controller's connected callback.
          announce();
          const data = (frame.data ?? {}) as HarnessSessionStreamData;
          const seq = this.seqOfFrame(frame.channel, data, frame.id);
          sink.item(data, {
            event: frame.channel,
            ...(seq !== undefined ? { seq } : {}),
          });
        },
        onError: (error) => {
          if (signal.aborted) return;
          const mapped = error instanceof HarnessError ? error : liveStreamError(error);
          if (mapped.code >= 400 && mapped.code < 500 && mapped.code !== 429) {
            stream.stop();
            sink.ended?.(mapped);
          }
        },
      });
      signal.addEventListener("abort", () => stream.stop(), { once: true });
      if (signal.aborted) return;
      stream.start();
      return;
    }
    let ended = false;
    const finish = (error: HarnessError): void => {
      if (ended || signal.aborted) return;
      ended = true;
      sink.ended?.(error);
    };
    // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
    const stream = this.api.startEventStream(sessionId, {
      onFrame: (frame) => {
        const data = (frame.data ?? {}) as HarnessSessionStreamData;
        const seq = this.seqOfFrame(frame.channel, data, frame.id);
        sink.item(data, {
          event: frame.channel,
          ...(seq !== undefined ? { seq } : {}),
        });
      },
      onError: (error) => finish(error instanceof HarnessError ? error : liveStreamError(error)),
      onClose: () =>
        finish(
          new HarnessError(
            "The harness event stream closed before the turn completed",
            "EventStreamClosedError",
            502
          )
        ),
    });
    void stream.ready.then(
      () => {
        if (!signal.aborted) sink.opened?.(false);
      },
      (error: unknown) => finish(error instanceof HarnessError ? error : liveStreamError(error))
    );
    signal.addEventListener("abort", () => stream.controller.abort(), { once: true });
    if (signal.aborted) stream.controller.abort();
  }

  /** Durable order of a `session/event` frame, from its data or its `${sessionId}:${seq}` id. */
  private seqOfFrame(
    event: string,
    data: Record<string, unknown> | undefined,
    id?: string
  ): number | undefined {
    if (event !== SESSION_EVENT_CHANNEL) return undefined;
    const raw = data?.["seq"];
    if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0) return raw;
    if (typeof id === "string") {
      const separator = id.lastIndexOf(":");
      const text = separator >= 0 ? id.slice(separator + 1) : id;
      if (/^\d+$/.test(text)) {
        const value = Number(text);
        if (Number.isSafeInteger(value)) return value;
      }
    }
    return undefined;
  }
}
