/**
 * @module harness-client/transport/session.follower
 * @description Follows one conversation through its `session` stream, folding durable events and live
 * text into run envelopes and going on after a cut with the last durable order.
 */
import { Injectable, inject } from "@angular/core";
import type { GraphRunEventEnvelope } from "@decaf-ts/as-graph/shared";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { LiveHandle, LiveSink } from "@decaf-ts/harness-core/ui/shell";
import type { HarnessSessionEvent } from "../services/harness-api.client";
import { HarnessTurnFolder, type HarnessFoldResult } from "./harness-event-mapping";
import { DcfHarnessSessionStream, type HarnessSessionStreamData } from "./session.stream";

/** What the screen does with the followed conversation. */
export interface HarnessSessionFollowerHandlers {
  /** Each durable session event once, in ascending order (also after a reconnection). */
  onDurable?(event: HarnessSessionEvent): void;
  /** Each run envelope the events and live text fold to. */
  onEvent?(envelope: GraphRunEventEnvelope): void;
  /** The terminal envelope of a turn; the follower stays open for the next one. */
  onTerminal?(envelope: GraphRunEventEnvelope): void;
  /** The source is connected, and again after a cut. */
  onOpened?(again: boolean, seq?: number): void;
  /** A refusal or an end that will not retry. */
  onError?(error: unknown): void;
}

/** What the follower opens with. */
export interface HarnessSessionFollowerOptions {
  /** Last durable order the page has: replay after it. Omitted: live from now. */
  readonly after?: number;
  /** Run id of the envelopes; one per follower by default. */
  readonly runId?: string;
}

/** One followed conversation. */
export interface HarnessSessionFollowerHandle {
  /** Ends when the source is connected for the first time; rejects when refused or closed before. */
  readonly ready: Promise<void>;
  /** Last durable order received (or the replay cursor before the first one). */
  readonly cursor: number | undefined;
  close(): void;
}

/**
 * @description Follower of one conversation
 * @summary Opens the `session` stream with `after` (replaying durable events after the cursor) or
 * without it (live from now, using `opened.seq` as the baseline), folds each durable event once and
 * the live text chunks of a step that began live, and keeps going after a cut: the stream reopens
 * from the last durable order and drops what the page already has. It never closes on a turn end,
 * so a conversation left open while idle sees a turn started by another tab or by auto-resume.
 * @class HarnessSessionFollower
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class HarnessSessionFollower {
  private readonly stream = inject(DcfHarnessSessionStream);

  /**
   * Follows one session from now or from a cursor.
   * @param {string} sessionId - conversation to follow.
   * @param {HarnessSessionFollowerHandlers} handlers - callbacks for durable events and envelopes.
   * @param {HarnessSessionFollowerOptions} [options] - initial cursor and run id.
   * @return {HarnessSessionFollowerHandle} closes the follower.
   * @method
   */
  follow(
    sessionId: string,
    handlers: HarnessSessionFollowerHandlers,
    options: HarnessSessionFollowerOptions = {}
  ): HarnessSessionFollowerHandle {
    const folder = new HarnessTurnFolder(options.runId ?? `harness:${sessionId}:live`);
    let cursor = options.after;
    let floor = options.after;
    let liveStep: unknown;
    let answeredStep: unknown;
    let turnId: unknown;
    let closed = false;
    const seen = new Set<number>();

    const emit = (folded: HarnessFoldResult): void => {
      for (const envelope of folded.envelopes) {
        if (closed) break;
        handlers.onEvent?.(envelope);
        if (folded.terminal === envelope) handlers.onTerminal?.(envelope);
      }
    };

    const durable = (event: HarnessSessionEvent): void => {
      if (
        !event ||
        typeof event.seq !== "number" ||
        !Number.isSafeInteger(event.seq) ||
        event.seq < 0 ||
        typeof event.type !== "string"
      ) {
        return;
      }
      if (floor !== undefined && event.seq <= floor) return;
      if (seen.has(event.seq)) return;
      seen.add(event.seq);
      cursor = cursor === undefined ? event.seq : Math.max(cursor, event.seq);
      handlers.onDurable?.(event);
      if (event.type === "turn/start") turnId = event.payload?.["turnId"];
      if (event.type === "assistant/message") answeredStep = event.payload?.["stepId"];
      emit(folder.foldSessionEvent(event));
    };

    const sink: LiveSink<HarnessSessionStreamData> = {
      opened: (again, seq) => {
        // A live frame of the old connection says nothing about this one.
        liveStep = undefined;
        if (typeof seq === "number" && Number.isFinite(seq)) {
          if (floor === undefined) floor = seq;
          cursor = cursor === undefined ? seq : Math.max(cursor, seq);
        }
        handlers.onOpened?.(again, seq);
      },
      item: (data, meta) => {
        if (closed) return;
        const channel = meta.event ?? "message";
        if (channel === "session/event") {
          durable(data as unknown as HarnessSessionEvent);
          return;
        }
        if (channel === "step/start") {
          liveStep = data?.["stepId"];
          return;
        }
        if (
          channel === "llm/stream" &&
          turnId !== undefined &&
          data?.["stepId"] === liveStep &&
          data?.["stepId"] !== answeredStep
        ) {
          emit(folder.foldFrame({ channel, data: (data ?? {}) as never }));
        }
      },
      ended: (error) => {
        if (closed) return;
        handlers.onError?.(
          error ?? new HarnessError(`The session stream "${sessionId}" ended`, "LiveEndedError", 410)
        );
      },
    };

    const opened: LiveHandle = this.stream.open(
      { sessionId, ...(options.after !== undefined ? { after: options.after } : {}) },
      sink
    );
    return {
      get ready() {
        return opened.ready;
      },
      get cursor() {
        return cursor;
      },
      close() {
        if (closed) return;
        closed = true;
        opened.close();
      },
    };
  }
}
