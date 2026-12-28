import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { BaseError } from "@decaf-ts/db-decorators";
import { Observable, Subject } from "rxjs";
import { hasHarnessContext, withHarnessContext } from "../context";
import { asHarnessError, HarnessError } from "../../../shared/errors";

/**
 * @description The five Cordis-compatible event dispatch modes
 * @summary - `emit` and `parallel` observe the event; handler return values are
 *   ignored.
 * - `serial` runs handlers in order and each handler may rewrite the payload.
 * - `waterfall` wraps the payload as around-middleware; each handler decides
 *   whether to continue through `next(...)`.
 * - `bail` stops at the first handler that returns a decision.
 * @typedef DispatchMode
 * @category EventBus
 */
export type DispatchMode = "emit" | "parallel" | "serial" | "waterfall" | "bail";

/**
 * @description Continuation passed to event handlers
 * @summary For `serial`/`emit`/`parallel` it simply forwards the next value (or
 * the current payload when omitted); for `waterfall` it invokes the next
 * registered handler in the chain.
 * @param {C} [value] - optional replacement payload.
 * @return {C | Promise<C>} the payload produced by the remaining handlers.
 * @typedef NextHandler
 * @category EventBus
 */
export type NextHandler<C> = (value?: C) => C | Promise<C>;

/**
 * @description Handler signature accepted by {@link EventBus.register}
 * @summary A handler receives the current payload and a continuation. Handlers
 * used in observe modes may return nothing; rewrite modes return the next
 * payload.
 * @typedef EventHandler
 * @category EventBus
 */
export type EventHandler<C> = (
  payload: C,
  next: NextHandler<C>
) => C | void | Promise<C | void>;

type EventChannel<C = any> = {
  mode: DispatchMode;
  handlers: EventHandler<C>[];
};

/**
 * @description Live event name published whenever a session event is appended
 * @summary The SSE bridge and other live consumers subscribe to this channel.
 * @const SESSION_EVENT_CHANNEL
 * @category EventBus
 */
export const SESSION_EVENT_CHANNEL = "session/event";

/**
 * @description Live event name published whenever a session row is created, changed or archived
 * @summary The notice stream maps it to short notices; it carries no session data beyond the id and
 * what changed. Unlike {@link SESSION_EVENT_CHANNEL} it is not a durable log event.
 * @const SESSION_CHANGE_CHANNEL
 * @category EventBus
 */
export const SESSION_CHANGE_CHANNEL = "session/change";

/**
 * @description Payload of one {@link SESSION_CHANGE_CHANNEL} dispatch
 * @summary `created` and `restored` put a session back in the list, `removed` takes it out
 * (an archive), `deleted` says it was deleted for good, and `updated` with `titleChanged` says
 * the title moved. The optional scope fields let a notice reader skip reading a child session or
 * a session of another workspace without asking the server.
 * @interface SessionChange
 * @category EventBus
 */
export interface SessionChange {
  readonly type: "created" | "updated" | "removed" | "restored" | "deleted";
  readonly sessionId: string;
  readonly titleChanged?: boolean;
  /** Workspace the session row belongs to, when known. */
  readonly workspaceId?: string;
  /** Source session when this row is a fork, rewind or child session. */
  readonly parentSessionId?: string;
  /** Creation origin of the row, for example `fork`, `rewind` or `subagent`. */
  readonly origin?: string;
}

/**
 * @description Cordis-style event bus for the harness runtime
 * @summary Replaces Cordis' five dispatch modes with a decaf service. Every
 * registration is a reversible effect: `register(...)` returns a disposer that
 * unwinds exactly that handler, and an emptied channel is discarded so the
 * event can later be bound to a different mode.
 * @class EventBus
 * @category EventBus
 * @example
 * ```typescript
 * const bus = new EventBus();
 * const dispose = bus.register("agent/request", "serial", (request) => ({
 *   ...request,
 *   temperature: 0,
 * }));
 * await bus.dispatch("agent/request", request);
 * dispose();
 * ```
 */
@service("harness-event-bus")
export class EventBus extends Service {
  private readonly channels = new Map<string, EventChannel>();
  private readonly subjects = new Map<string, Subject<unknown>>();
  private readonly inFlight = new Set<Promise<unknown>>();

  constructor() {
    super();
  }

  /**
   * @description Register a handler for an event
   * @summary Attaches a reversible effect to an event channel. All handlers of
   * one event share the mode declared by the first registration; mixing modes
   * raises a {@link HarnessError}.
   * @param {string} event - the event name (e.g. `tools/pre-execute`).
   * @param {DispatchMode} mode - the dispatch mode for the whole channel.
   * @param {EventHandler<C>} handler - the handler to attach.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer that removes only this handler.
   * @method
   * @memberOf EventBus
   */
  register<C>(
    event: string,
    mode: DispatchMode,
    handler: EventHandler<C>,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.register);
    if (!event) {
      throw new HarnessError("Cannot register a handler without an event name");
    }
    if (typeof handler !== "function") {
      throw new HarnessError(
        `Cannot register a non-function handler for event "${event}"`
      );
    }

    const existing = this.channels.get(event);
    let channel: EventChannel<C>;
    if (existing) {
      if (existing.mode !== mode) {
        throw new HarnessError(
          `Event "${event}" is bound to mode "${existing.mode}" and cannot accept a "${mode}" handler`
        );
      }
      channel = existing as EventChannel<C>;
    } else {
      channel = { mode, handlers: [] };
      this.channels.set(event, channel);
    }
    channel.handlers.push(handler);
    log.debug(`Registered ${mode} handler for "${event}"`, {
      handlers: channel.handlers.length,
    });

    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      const index = channel.handlers.indexOf(handler);
      if (index >= 0) {
        channel.handlers.splice(index, 1);
      }
      if (channel.handlers.length === 0 && this.channels.get(event) === channel) {
        this.channels.delete(event);
      }
    };
    return dispose;
  }

  /**
   * @description Dispatch an event through its registered handlers
   * @summary Applies the channel mode exactly: observe modes await every
   * handler concurrently and ignore their results, `serial` folds the payload
   * through handlers in registration order, `waterfall` runs around-middleware
   * with `next(...)`, and `bail` returns the first handler decision. Dispatching
   * an unbound event is a no-op that returns the payload unchanged.
   * @param {string} event - the event name to dispatch.
   * @param {C} payload - the initial payload.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<C>} the payload produced by the mode.
   * @method
   * @memberOf EventBus
   */
  dispatch<C>(
    event: string,
    payload: C,
    ...args: MaybeContextualArg<any>
  ): Promise<C> {
    const run = this.dispatchNow(event, payload, ...args);
    this.inFlight.add(run);
    void run.then(
      () => this.inFlight.delete(run),
      () => this.inFlight.delete(run)
    );
    return run;
  }

  /**
   * @description Wait, up to a bound, for every dispatch already running
   * @summary A handler started by an unawaited `bus.dispatch(...)` is still
   * work of the caller. `close()` waits here, after the doors and watchers
   * stopped and before services and plugins are torn down, so no handler keeps
   * using the persistence layer after shutdown answered. A dispatch that
   * starts while waiting is waited for too, until the deadline.
   * @param {number} [timeoutMs] - longest wait in milliseconds.
   * @return {Promise<boolean>} true when no dispatch is in flight, false on the deadline.
   * @method
   * @memberOf EventBus
   */
  async whenIdle(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + Math.max(0, timeoutMs);
    while (this.inFlight.size > 0) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const settled = await Promise.race([
          Promise.allSettled([...this.inFlight]).then(() => true),
          new Promise<boolean>((resolve) => {
            timer = setTimeout(() => resolve(false), remaining);
            (timer as { unref?: () => void }).unref?.();
          }),
        ]);
        if (!settled) return false;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    return true;
  }

  /**
   * @description Number of dispatches currently running
   * @return {number} the in-flight dispatch count.
   * @method
   * @memberOf EventBus
   */
  pendingDispatches(): number {
    return this.inFlight.size;
  }

  private async dispatchNow<C>(
    event: string,
    payload: C,
    ...args: MaybeContextualArg<any>
  ): Promise<C> {
    const { log } = (
      await (hasHarnessContext(args)
        ? this.logCtx(args, "dispatch", false)
        : this.logCtx(args, "dispatch", true))
    ).for(this.dispatch);
    const channel = this.channels.get(event);
    this.publish(event, payload);

    if (!channel || channel.handlers.length === 0) {
      log.debug(`No handlers bound to "${event}"`);
      return payload;
    }

    const handlers = [...channel.handlers];
    log.verbose(
      `Dispatching "${event}" with mode "${channel.mode}" (${handlers.length} handler(s))`
    );
    log.debug(`"${event}" payload keys`, { keys: Object.keys(payload ?? {}) });

    try {
      switch (channel.mode) {
        case "emit":
        case "parallel": {
          await Promise.all(
            handlers.map((handler) =>
              handler(payload, (value) => value ?? payload)
            )
          );
          return payload;
        }
        case "serial": {
          let current = payload;
          for (const handler of handlers) {
            const next: NextHandler<C> = (value) => value ?? current;
            const result = await handler(current, next);
            if (result !== undefined) {
              current = result as C;
            }
          }
          return current;
        }
        case "waterfall": {
          let index = 0;
          const run = async (value: C): Promise<C> => {
            if (index >= handlers.length) return value;
            const handler = handlers[index++];
            let continued = false;
            const next: NextHandler<C> = (nextValue) => {
              if (continued) {
                throw new HarnessError(
                  `Handler for "${event}" called next() more than once`
                );
              }
              continued = true;
              return run(nextValue ?? value);
            };
            const result = await handler(value, next);
            return (result ?? value) as C;
          };
          return await run(payload);
        }
        case "bail": {
          for (const handler of handlers) {
            const result = await handler(payload, (value) => value ?? payload);
            if (result !== undefined && result !== payload) {
              log.verbose(`"${event}" decided by bail handler`);
              return result as C;
            }
          }
          return payload;
        }
        default: {
          throw new HarnessError(
            `Unsupported dispatch mode "${channel.mode}" for event "${event}"`
          );
        }
      }
    } catch (error) {
      const failure = asHarnessError(
        error,
        `Event "${event}" dispatch failed`,
        "EventDispatchError"
      );
      log.error(`Event "${event}" dispatch failed`, failure);
      throw failure;
    }
  }

  /**
   * @description Observe every dispatch of an event
   * @summary Returns a live stream of the payloads passed to
   * {@link EventBus.dispatch}. The stream is created lazily per event and is
   * completed by {@link EventBus.clear}. The SSE bridge uses it to republish
   * `session/event` and `agent/*` frames.
   * @param {string} event - the event name to observe.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Observable<C>} a cold subscription over the event's live stream.
   * @method
   * @memberOf EventBus
   */
  observable<C>(
    event: string,
    ...args: MaybeContextualArg<any>
  ): Observable<C> {
    const { log } = this.logCtx(withHarnessContext(args), this.observable);
    log.debug(`Observing event "${event}"`);
    return this.subject(event).asObservable() as Observable<C>;
  }

  /**
   * @description Number of live observers currently subscribed to an event stream
   * @summary Counts the subscriptions of `observable(event)`, so a caller that streams an
   * event can prove its subscription was released when its reader leaves.
   * @param {string} event - the event name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {number} the live observer count.
   * @method
   * @memberOf EventBus
   */
  observerCount(event: string, ...args: MaybeContextualArg<any>): number {
    void this.logCtx(withHarnessContext(args), this.observerCount);
    const subject = this.subjects.get(event) as
      | { observers?: unknown[] }
      | undefined;
    return Array.isArray(subject?.observers) ? subject.observers.length : 0;
  }

  /**
   * @description Number of handlers currently bound to an event
   * @param {string} event - the event name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {number} the registered handler count.
   * @method
   * @memberOf EventBus
   */
  handlerCount(event: string, ...args: MaybeContextualArg<any>): number {
    const { log } = this.logCtx(withHarnessContext(args), this.handlerCount);
    const count = this.channels.get(event)?.handlers.length ?? 0;
    log.debug(`Event "${event}" has ${count} handler(s)`);
    return count;
  }

  /**
   * @description Snapshot every bound event channel
   * @summary Read-only inspection surface used by `harness_inspect`. Results
   * are sorted by event name and carry the dispatch mode and handler count.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Array<Object>} one entry per bound event channel.
   * @method
   * @memberOf EventBus
   */
  listChannels(...args: MaybeContextualArg<any>): Array<{
    event: string;
    mode: DispatchMode;
    handlers: number;
  }> {
    const { log } = this.logCtx(withHarnessContext(args), this.listChannels);
    const channels = [...this.channels.entries()]
      .map(([event, channel]) => ({
        event,
        mode: channel.mode,
        handlers: channel.handlers.length,
      }))
      .sort((left, right) => left.event.localeCompare(right.event));
    log.debug(`Listing ${channels.length} event channel(s)`);
    return channels;
  }

  /**
   * @description The mode an event channel is bound to
   * @param {string} event - the event name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {DispatchMode | undefined} the bound mode, if any.
   * @method
   * @memberOf EventBus
   */
  modeOf(event: string, ...args: MaybeContextualArg<any>): DispatchMode | undefined {
    const { log } = this.logCtx(withHarnessContext(args), this.modeOf);
    const mode = this.channels.get(event)?.mode;
    log.debug(`Event "${event}" mode is ${mode ?? "unbound"}`);
    return mode;
  }

  /**
   * @description Unwind every registration and complete live streams
   * @summary Test and shutdown helper: removes all channels and completes all
   * observation subjects.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @method
   * @memberOf EventBus
   */
  clear(...args: MaybeContextualArg<any>): void {
    const { log } = this.logCtx(withHarnessContext(args), this.clear);
    const channels = this.channels.size;
    this.channels.clear();
    for (const subject of this.subjects.values()) subject.complete();
    this.subjects.clear();
    log.debug(`Cleared ${channels} event channel(s)`);
  }

  private subject<C>(event: string): Subject<C> {
    let subject = this.subjects.get(event) as Subject<C> | undefined;
    if (!subject) {
      subject = new Subject<C>();
      this.subjects.set(event, subject as Subject<unknown>);
    }
    return subject;
  }

  private publish<C>(event: string, payload: C): void {
    const subject = this.subjects.get(event) as Subject<C> | undefined;
    if (subject) subject.next(payload);
  }
}

/**
 * @description Whether a value is a decaf {@link BaseError}
 * @summary Convenience guard used by consumers that need to distinguish
 * harness failures from arbitrary exceptions.
 * @param {unknown} error - the value to inspect.
 * @return {boolean} true when the value belongs to the decaf error hierarchy.
 * @function isHarnessBaseError
 * @category EventBus
 */
export function isHarnessBaseError(error: unknown): error is BaseError {
  return error instanceof BaseError;
}
