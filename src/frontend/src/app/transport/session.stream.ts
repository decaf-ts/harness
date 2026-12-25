/**
 * @module harness-client/transport/session.stream
 * @description The durable events and live frames of one conversation, as a live stream of the tab.
 */
import { Injectable, inject } from "@angular/core";
import { LIVE_LIMITS } from "@decaf-ts/harness/shared";
import {
  DcfHarnessLiveService,
  DcfHarnessLiveStream,
  liveStreamError,
  type LiveSink,
} from "@decaf-ts/harness-core/ui/shell";
import { readSseStream } from "@decaf-ts/harness-plugin-sdk/sse";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type { HarnessError } from "@decaf-ts/harness/shared";

/** What the page asks the `session` stream for. */
export interface HarnessSessionStreamParams {
  readonly sessionId: string;
  /** Last durable order the page has: replay after it. Omitted: live from now. */
  readonly after?: number;
}

/** The durable event or live payload one item carries; `meta.event` names its channel. */
export type HarnessSessionStreamData = Record<string, unknown>;

const SESSION_EVENT_CHANNEL = "session/event";

/** Wait before a reconnection try, doubling to the live-channel maximum with a fifth earlier at most. */
function pause(tries: number): number {
  const full = Math.min(LIVE_LIMITS.retryMaxMs, LIVE_LIMITS.retryMinMs * 2 ** Math.min(tries, 10));
  return full * (1 - Math.random() * 0.2);
}

/** Whether a refusal will not change by trying again. */
function fatal(error: HarnessError): boolean {
  return error.code >= 400 && error.code < 500 && error.code !== 429;
}

/**
 * @description Events of one conversation (`session`)
 * @summary On the socket the base carries every stream and reopens it with the last durable order.
 * On the legacy carrier it opens `GET /sessions/:id/stream?after=` (replaying after `after`), or,
 * without `after`, reads the present tail and starts live from there, and reconnects after a cut
 * from the last durable order with the same backoff. Both carriers send the bearer token.
 * @class DcfHarnessSessionStream
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessSessionStream extends DcfHarnessLiveStream<
  HarnessSessionStreamParams,
  HarnessSessionStreamData
> {
  protected readonly name = "session";
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  constructor() {
    super(inject(DcfHarnessLiveService));
  }

  /** Today's session stream reader with reconnection, used only while the carrier is SSE. */
  protected openSse(
    params: HarnessSessionStreamParams,
    sink: LiveSink<HarnessSessionStreamData>,
    signal: AbortSignal
  ): void {
    void this.runSse(params, sink, signal);
  }

  private async runSse(
    params: HarnessSessionStreamParams,
    sink: LiveSink<HarnessSessionStreamData>,
    signal: AbortSignal
  ): Promise<void> {
    const sessionId = params.sessionId;
    const base = this.baseUrl.replace(/\/+$/u, "");
    const token = this.token?.();
    const headers: Record<string, string> = {
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    let cursor = params.after;
    let opened = false;
    let attempts = 0;
    while (!signal.aborted) {
      if (cursor === undefined) {
        try {
          cursor = await this.tailOf(base, sessionId, token, signal);
        } catch (error) {
          if (signal.aborted) return;
          const mapped = liveStreamError(error);
          if (fatal(mapped)) {
            sink.ended?.(mapped);
            return;
          }
          await this.wait(signal, pause(attempts));
          attempts += 1;
          continue;
        }
      }
      if (signal.aborted) return;
      const query = cursor === undefined ? "" : `?after=${encodeURIComponent(String(cursor))}`;
      const url = `${base}/sessions/${encodeURIComponent(sessionId)}/stream${query}`;
      let failure: HarnessError | undefined;
      let connected = false;
      // PERSISTENT-CONNECTION: legacy SSE carrier of a DcfHarnessLiveStream; removed in phase 5.
      await readSseStream(url, {
        signal,
        headers,
        onOpen: () => {
          connected = true;
          const again = opened;
          opened = true;
          attempts = 0;
          sink.opened?.(again, cursor);
        },
        onFrame: (frame) => {
          const seq = this.seqOfFrame(frame.event, frame.data, frame.id);
          if (seq !== undefined) cursor = cursor === undefined ? seq : Math.max(cursor, seq);
          sink.item((frame.data ?? {}) as HarnessSessionStreamData, {
            event: frame.event,
            ...(seq !== undefined ? { seq } : {}),
          });
        },
        onError: (error) => {
          if (!signal.aborted) failure = liveStreamError(error);
        },
      });
      if (signal.aborted) return;
      if (failure && fatal(failure)) {
        sink.ended?.(failure);
        return;
      }
      if (connected) attempts = 0;
      await this.wait(signal, pause(attempts));
      if (!connected) attempts += 1;
    }
  }

  /** Durable tail of the session for the live-from-now start of the legacy carrier. */
  private async tailOf(
    base: string,
    sessionId: string,
    token: string | undefined,
    signal: AbortSignal
  ): Promise<number> {
    const url = `${base}/sessions/${encodeURIComponent(sessionId)}/events`;
    // PERSISTENT-CONNECTION: reads the present durable tail once before the legacy session SSE.
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal,
      cache: "no-store",
    });
    if (!response.ok) {
      throw Object.assign(new Error(`Session history rejected with status ${response.status}`), {
        status: response.status,
      });
    }
    const events = (await response.json().catch(() => [])) as Record<string, unknown>[];
    let tail = -1;
    if (Array.isArray(events)) {
      for (const event of events) {
        const seq = Number(event?.["seq"]);
        if (Number.isSafeInteger(seq) && seq > tail) tail = seq;
      }
    }
    return tail;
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
      if (/^\d+$/u.test(text)) {
        const value = Number(text);
        if (Number.isSafeInteger(value)) return value;
      }
    }
    return undefined;
  }

  /** Waits before a reconnection try, ending early when the stream closes. */
  private wait(signal: AbortSignal, ms: number): Promise<void> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      const done = (): void => {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener("abort", done, { once: true });
    });
  }
}
