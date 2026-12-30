/**
 * @module harness-client/transport/session.follower
 * @description Follows one conversation through the updates entry, handing on each durable event once
 * and each text piece once, and going on after a cut with the last durable order.
 * @summary It observes the `Session` item from the updates entry with `hidden: true`. A read of
 * `GET /sessions/:id/history?after=<last seq>` follows each signal to read the present state; the
 * pieces that arrive meanwhile wait, then the events and the text the read did not cover are handed
 * on, in order.
 */
import { Injectable, inject } from "@angular/core";
import {
  HarnessError,
  SESSION_UPDATES,
  UPDATES_LIMITS,
  type SessionPartialText,
} from "@decaf-ts/harness/shared";
import { HARNESS_UPDATES, type HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import { HarnessApiClient, type HarnessSessionEvent } from "../services/harness-api.client";

/** One text piece of the running step: a `llm/stream` frame the page folds. */
export interface HarnessSessionPiece {
  readonly channel: "llm/stream";
  readonly data: Record<string, any>;
}

/** What the screen does with the followed conversation. */
export interface HarnessSessionFollowerHandlers {
  /** Each durable session event once, in ascending order (also after a cut). */
  onDurable?(event: HarnessSessionEvent): void;
  /** Each text piece once, in order: the live deltas and the text a read found written so far. */
  onPiece?(piece: HarnessSessionPiece): void;
  /** Called when each read of the history ended, so that the caller can ask whether the turn still runs. */
  onRead?(): void;
  /** A refusal (`400`, `401`, `403`, `404`) or an end that will not retry. */
  onError?(error: unknown): void;
}

/** What the follower opens with. */
export interface HarnessSessionFollowerOptions {
  /** Last durable order the page has: the read starts after it. Omitted: from the first event. */
  readonly after?: number;
}

/** One followed conversation. */
export interface HarnessSessionFollowerHandle {
  /** Ends when the first read of the history ended; rejects when refused or closed before. */
  readonly ready: Promise<void>;
  /** Last durable order handed on (or the initial cursor before the first one). */
  readonly cursor: number | undefined;
  /**
   * Reads the history once more.
   * @return {Promise<boolean>} resolves `true` after a read that started after this call, or `false`
   * when the follower is closed or ended first.
   */
  read(): Promise<boolean>;
  close(): void;
}

/** One piece the updates entry hands on for the `Session` item. */
interface SessionUpdate {
  readonly channel?: unknown;
  readonly data?: unknown;
}

/** HTTP statuses that end the follower: the server refused the conversation. */
const REFUSED_STATUSES = new Set([400, 401, 403, 404]);

/** Whether a read failure is a refusal that must not be retried. */
function isRefusal(error: unknown): boolean {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === "number" && REFUSED_STATUSES.has(code);
}

/**
 * @description Follower of one conversation
 * @summary It observes the `Session` item with `{ hidden: true }` and reads
 * `GET /sessions/:id/history?after=<last seq>`, page after page while `hasMore`, at each signal of
 * the entry. The read hands on the durable events above the last `seq`, then the text of `partial`
 * that was not handed on yet of that step (by the length of text and of reasoning already handed
 * on, remembering `pieces`), then what waited meanwhile: events above the last `seq`, pieces of the
 * step above `pieces`. A piece of a step that has its message is dropped; a step whose
 * `step/start` is before the cursor begins with its first piece. A signal during a read asks for one
 * more read after it, and a failed read keeps what arrives waiting until a read succeeds. A failed
 * read tries again (1 s, doubled up to 10 s); a refusal is told to the caller and ends it. It never
 * closes on a turn end, so a conversation left open while idle sees a turn started by another tab.
 * @class HarnessSessionFollower
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class HarnessSessionFollower {
  private readonly updates: HarnessUpdates = inject(HARNESS_UPDATES);
  private readonly api = inject(HarnessApiClient);

  /**
   * Follows one session from a cursor.
   * @param {string} sessionId - conversation to follow.
   * @param {HarnessSessionFollowerHandlers} handlers - callbacks for durable events, pieces and reads.
   * @param {HarnessSessionFollowerOptions} [options] - initial cursor.
   * @return {HarnessSessionFollowerHandle} closes the follower.
   * @method
   */
  follow(
    sessionId: string,
    handlers: HarnessSessionFollowerHandlers,
    options: HarnessSessionFollowerOptions = {}
  ): HarnessSessionFollowerHandle {
    let cursor = options.after ?? -1;
    let liveStep: unknown;
    const answeredSteps = new Set<string>();
    let pieces = 0;
    let shownText = 0;
    let shownReasoning = 0;
    let closed = false;
    let ended = false;
    let reading = false;
    let again = false;
    let queue: SessionUpdate[] = [];
    let readers: ((ok: boolean) => void)[] = [];
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryDelay: number = UPDATES_LIMITS.retryMinMs;
    let readySettled = false;
    let settleReady!: () => void;
    let failReady!: (error: unknown) => void;
    const ready = new Promise<void>((resolve, reject) => {
      settleReady = resolve;
      failReady = reject;
    });
    // A caller may never look at `ready`; closing early must not raise an unhandled rejection.
    ready.catch(() => undefined);
    let stopObserving: () => void = () => undefined;

    const settleReaders = (ok: boolean): void => {
      const waiting = readers;
      readers = [];
      for (const settle of waiting) settle(ok);
    };

    const durable = (raw: unknown): void => {
      const event = raw as Partial<HarnessSessionEvent> | undefined;
      if (
        !event ||
        typeof event !== "object" ||
        typeof event.seq !== "number" ||
        !Number.isSafeInteger(event.seq) ||
        event.seq < 0 ||
        typeof event.type !== "string"
      ) {
        return;
      }
      if (typeof event.sessionId === "string" && event.sessionId !== sessionId) return;
      if (event.seq <= cursor) return;
      cursor = event.seq;
      const full = event as HarnessSessionEvent;
      const payload = (full.payload ?? {}) as Record<string, unknown>;
      if (full.type === "assistant/message" && typeof payload["stepId"] === "string") {
        answeredSteps.add(payload["stepId"] as string);
      }
      if (full.type === "step/start") {
        liveStep = payload["stepId"];
        pieces = 0;
        shownText = 0;
        shownReasoning = 0;
      }
      // A reserve answers from the start: what the failed model wrote is no longer shown.
      if (full.type === "request/header") {
        shownText = 0;
        shownReasoning = 0;
      }
      handlers.onDurable?.(full);
    };

    const streamPiece = (raw: unknown): void => {
      const data = raw as Record<string, any> | undefined;
      if (!data || typeof data !== "object") return;
      const stepId = data["stepId"];
      // A step whose `step/start` is before the cursor is not known yet: the first piece names it.
      if (typeof stepId !== "string" || answeredSteps.has(stepId)) return;
      if (stepId !== liveStep) {
        liveStep = stepId;
        pieces = 0;
        shownText = 0;
        shownReasoning = 0;
      }
      const number =
        typeof data["piece"] === "number" && Number.isSafeInteger(data["piece"]) && data["piece"] > 0
          ? (data["piece"] as number)
          : undefined;
      if (number !== undefined && number <= pieces) return;
      pieces = number !== undefined ? number : pieces + 1;
      const chunk = data["chunk"];
      if (chunk && typeof chunk === "object") {
        if (chunk["type"] === "text-delta" && typeof chunk["text"] === "string") {
          shownText += chunk["text"].length;
        } else if (chunk["type"] === "reasoning-delta" && typeof chunk["text"] === "string") {
          shownReasoning += chunk["text"].length;
        }
      }
      handlers.onPiece?.({ channel: "llm/stream", data });
    };

    const take = (raw: unknown): void => {
      if (!raw || typeof raw !== "object") return;
      const update = raw as SessionUpdate;
      if (update.channel === "session/event") durable(update.data);
      else if (update.channel === "llm/stream") streamPiece(update.data);
    };

    const takePartial = (partial: SessionPartialText | undefined): void => {
      if (!partial || typeof partial !== "object") return;
      const stepId = partial.stepId;
      if (typeof stepId !== "string" || answeredSteps.has(stepId)) return;
      if (stepId !== liveStep) {
        liveStep = stepId;
        pieces = 0;
        shownText = 0;
        shownReasoning = 0;
      }
      const blocks = Array.isArray(partial.blocks) ? partial.blocks : [];
      let skipText = shownText;
      let skipReasoning = shownReasoning;
      let totalText = 0;
      let totalReasoning = 0;
      for (const block of blocks) {
        if (!block || typeof block.text !== "string") continue;
        if (block.type === "text") totalText += block.text.length;
        else if (block.type === "reasoning") totalReasoning += block.text.length;
      }
      for (const block of blocks) {
        if (closed || ended) return;
        if (!block || typeof block.text !== "string") continue;
        const type =
          block.type === "text"
            ? "text-delta"
            : block.type === "reasoning"
              ? "reasoning-delta"
              : undefined;
        if (!type) continue;
        const skip = block.type === "text" ? skipText : skipReasoning;
        if (skip >= block.text.length) {
          if (block.type === "text") skipText -= block.text.length;
          else skipReasoning -= block.text.length;
          continue;
        }
        const missing = block.text.slice(skip);
        if (block.type === "text") skipText = 0;
        else skipReasoning = 0;
        if (missing.length > 0) {
          handlers.onPiece?.({
            channel: "llm/stream",
            data: { stepId, chunk: { type, text: missing } },
          });
        }
      }
      shownText = totalText;
      shownReasoning = totalReasoning;
      if (typeof partial.pieces === "number" && Number.isFinite(partial.pieces)) {
        pieces = partial.pieces;
      }
    };

    const flush = (): void => {
      while (queue.length > 0 && !closed && !ended) {
        const waiting = queue;
        queue = [];
        for (const update of waiting) {
          take(update);
          if (closed || ended) return;
        }
      }
    };

    const readOnce = async (): Promise<void> => {
      let after = cursor;
      let partial: SessionPartialText | undefined;
      for (;;) {
        const page = await this.api.historyPage(sessionId, after);
        if (closed || ended) return;
        const records = Array.isArray(page?.records) ? page.records : [];
        for (const record of records) {
          durable(record);
          if (closed || ended) return;
        }
        if (page?.partial) partial = page.partial;
        if (!page?.hasMore) break;
        const last = records.length > 0 ? records[records.length - 1]!.seq : after;
        const next =
          typeof page.cursor === "number" && Number.isFinite(page.cursor) ? page.cursor : last;
        const advanced = Math.max(after, last, next);
        if (advanced <= after) break;
        after = advanced;
      }
      takePartial(partial);
      if (closed || ended) return;
      flush();
    };

    const startRead = (): void => {
      if (closed || ended || reading) return;
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      void runRead();
    };

    const runRead = async (): Promise<void> => {
      reading = true;
      while (!closed && !ended) {
        const waiting = readers;
        readers = [];
        again = false;
        try {
          await readOnce();
        } catch (error: unknown) {
          if (closed || ended) {
            for (const settle of waiting) settle(false);
            return;
          }
          if (isRefusal(error)) {
            for (const settle of waiting) settle(false);
            reading = false;
            end(error);
            return;
          }
          // The read is still owed: what arrived meanwhile waits for the retry.
          readers = waiting.concat(readers);
          retryTimer = setTimeout(() => {
            retryTimer = undefined;
            void runRead();
          }, retryDelay);
          retryDelay = Math.min(UPDATES_LIMITS.retryMaxMs, retryDelay * 2);
          return;
        }
        if (closed || ended) {
          for (const settle of waiting) settle(false);
          return;
        }
        retryDelay = UPDATES_LIMITS.retryMinMs;
        if (!readySettled) {
          readySettled = true;
          settleReady();
        }
        for (const settle of waiting) settle(true);
        handlers.onRead?.();
        if (closed || ended) return;
        if (!again) {
          reading = false;
          return;
        }
      }
    };

    const requestRead = (): void => {
      if (closed || ended) return;
      if (reading) {
        again = true;
        return;
      }
      startRead();
    };

    const end = (error: unknown): void => {
      if (ended || closed) return;
      ended = true;
      stopObserving();
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      queue = [];
      settleReaders(false);
      if (!readySettled) {
        readySettled = true;
        failReady(error);
      }
      handlers.onError?.(error);
    };

    stopObserving = this.updates.observe(
      SESSION_UPDATES,
      sessionId,
      (piece) => {
        if (closed || ended) return;
        if (piece === undefined) {
          requestRead();
          return;
        }
        if (reading) {
          queue.push(piece as SessionUpdate);
          return;
        }
        take(piece);
      },
      { hidden: true }
    );
    // The entry is silent about a refused item: the first read by its own route tells a refusal.
    requestRead();

    return {
      get ready() {
        return ready;
      },
      get cursor() {
        return cursor;
      },
      read() {
        if (closed || ended) return Promise.resolve(false);
        return new Promise<boolean>((resolve) => {
          readers.push(resolve);
          if (retryTimer !== undefined) {
            clearTimeout(retryTimer);
            retryTimer = undefined;
            void runRead();
          } else if (reading) {
            again = true;
          } else {
            startRead();
          }
        });
      },
      close() {
        if (closed) return;
        closed = true;
        stopObserving();
        if (retryTimer !== undefined) {
          clearTimeout(retryTimer);
          retryTimer = undefined;
        }
        queue = [];
        settleReaders(false);
        if (!readySettled) {
          readySettled = true;
          failReady(
            new HarnessError(
              `The follower of session "${sessionId}" was closed`,
              "LiveEndedError",
              410
            )
          );
        }
      },
    };
  }
}
