import { Service } from "@decaf-ts/core";
import {
  LiveStream,
  requiredText,
  type LiveLink,
} from "@decaf-ts/harness-plugin-sdk/backend";
import { HarnessError } from "../../../shared/errors";
import { SESSION_EVENT_CHANNEL } from "../../core/events/EventBus";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { SseBridgeService } from "../events/sse";

/** One frame of the bridge as the live channel carries it. */
interface FrameLike {
  readonly id?: string;
  readonly type?: string;
  readonly data: Record<string, any>;
}

/** The subset of an RxJS Observable the stream follows. */
interface ObservableLike<T> {
  subscribe(observer: {
    next: (value: T) => void;
    error: (error: unknown) => void;
    complete: () => void;
  }): { unsubscribe(): void };
}

/** What the page asks for: one session, and optionally a cursor to replay after. */
export interface SessionStreamParams {
  readonly sessionId: string;
  readonly after?: number;
}

/**
 * @description The live events of one conversation (`session`)
 * @summary With `after` (also `-1` for the whole durable log) it replays the session's
 * durable events after that sequence and follows live frames, each durable order once, over
 * the same source as `GET /sessions/:id/stream`. Without `after` it starts live from now over
 * the same source as `GET /events/stream`, and `opened.seq` carries the durable tail at that
 * point (`-1` for an empty log).
 * @class SessionStream
 * @category Server
 */
export class SessionStream extends LiveStream<SessionStreamParams, Record<string, any>> {
  readonly name = "session";
  override readonly description = "Live events of one conversation as its turn runs.";

  constructor(private readonly bridge: SseBridgeService) {
    super();
  }

  params(raw: unknown): SessionStreamParams {
    const sessionId = requiredText(raw, "sessionId");
    const value = (raw as Record<string, unknown> | null | undefined)?.after;
    if (value === undefined) return { sessionId };
    if (typeof value !== "number" || !Number.isInteger(value) || value < -1) {
      throw new HarnessError(
        "Invalid session stream cursor; expected an integer >= -1",
        "ValidationError",
        400
      );
    }
    return { sessionId, after: value };
  }

  async connect(
    { sessionId, after: requested }: SessionStreamParams,
    link: LiveLink<Record<string, any>>,
    ...args: unknown[]
  ): Promise<() => void> {
    const sessions = Service.get<SessionLogService>("harness-sessions");
    const context = args as any[];
    const cursor = link.after ?? requested;
    if (cursor !== undefined) {
      await sessions.getSession(sessionId, ...context);
      const source = this.bridge.sessionStream(
        sessionId,
        cursor,
        ...context
      ) as unknown as ObservableLike<FrameLike>;
      return this.followFrames(source, link, cursor);
    }
    // Live from now: subscribe first, then read the durable tail as the baseline.
    const source = this.bridge.stream(
      sessionId,
      ...context
    ) as unknown as ObservableLike<FrameLike>;
    const buffered: FrameLike[] = [];
    let replaying = true;
    let closed = false;
    let failed = false;
    let failure: unknown;
    let last: number | undefined;
    const send = (frame: FrameLike): void => {
      const seq = this.seqOfFrame(frame);
      if (seq !== undefined) {
        if (last !== undefined && seq <= last) return;
        last = seq;
      }
      link.send(frame.data, {
        ...(frame.type ? { event: frame.type } : {}),
        ...(seq !== undefined ? { seq } : {}),
      });
    };
    const subscription = source.subscribe({
      next: (frame) => {
        if (replaying) buffered.push(frame);
        else if (!closed) send(frame);
      },
      error: (error: unknown) => {
        failure = error;
        failed = true;
        if (!replaying && !closed) link.destroy();
      },
      complete: () => {
        if (!replaying && !closed) link.end();
      },
    });
    try {
      await sessions.getSession(sessionId, ...context);
      const tail = await sessions.flush(sessionId, ...context);
      if (closed) {
        subscription.unsubscribe();
        return () => undefined;
      }
      if (failed) throw failure ?? new HarnessError("The session stream failed", "LiveStreamError", 503);
      last = tail;
      link.opened(tail);
      replaying = false;
      for (const frame of buffered.splice(0)) {
        const seq = this.seqOfFrame(frame);
        if (seq !== undefined && seq <= tail) continue;
        send(frame);
      }
    } catch (error) {
      replaying = false;
      closed = true;
      subscription.unsubscribe();
      buffered.length = 0;
      throw error;
    }
    return () => {
      closed = true;
      replaying = false;
      subscription.unsubscribe();
      buffered.length = 0;
    };
  }

  /** Follows a replaying source, dropping an order the page already has. */
  private followFrames(
    source: ObservableLike<FrameLike>,
    link: LiveLink<Record<string, any>>,
    after?: number
  ): () => void {
    let last = after;
    const subscription = source.subscribe({
      next: (frame) => {
        const seq = this.seqOfFrame(frame);
        if (seq !== undefined) {
          if (last !== undefined && seq <= last) return;
          last = seq;
        }
        link.send(frame.data, {
          ...(frame.type ? { event: frame.type } : {}),
          ...(seq !== undefined ? { seq } : {}),
        });
      },
      error: () => link.destroy(),
      complete: () => link.end(),
    });
    return () => subscription.unsubscribe();
  }

  /** Durable order of a `session/event` frame; `undefined` for live-only agent frames. */
  private seqOfFrame(frame: FrameLike): number | undefined {
    if (frame.type !== SESSION_EVENT_CHANNEL) return undefined;
    const seq = frame.data?.seq;
    return typeof seq === "number" && Number.isSafeInteger(seq) && seq >= 0 ? seq : undefined;
  }
}
