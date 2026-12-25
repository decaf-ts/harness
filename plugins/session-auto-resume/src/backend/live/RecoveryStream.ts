import { Service } from "@decaf-ts/core";
import {
  LiveStream,
  type LiveLink,
  type LiveSource,
} from "@decaf-ts/harness-plugin-sdk/backend";
import {
  SESSION_AUTO_RESUME_BUS_KEY,
  SESSION_AUTO_RESUME_EVENT_CHANNEL,
  type SessionAutoResumeView,
} from "../../contracts";

/** What the base class reads: any Observable of values. */
interface ObservableLike<T> {
  subscribe(observer: {
    next: (value: T) => void;
    error: (error: unknown) => void;
    complete: () => void;
  }): { unsubscribe(): void };
}

/** The event bus surface the recovery stream reads. */
interface ObservableBus {
  observable<C>(event: string): ObservableLike<C>;
}

/**
 * @description The recovery views of this run (`recovery`)
 * @summary The same whole-view frames as `GET /session-auto-resume/stream`. Every item is a whole
 * view, so a missed one is recovered from the next; the card reads the view on `opened` first.
 * @class RecoveryStream
 * @category Plugins
 * @memberOf module:harness-session-auto-resume
 */
export class RecoveryStream extends LiveStream<void, SessionAutoResumeView> {
  readonly name = "recovery";
  override readonly description = "Live status of sessions interrupted by a crash or a restart.";

  params(): void {
    return undefined;
  }

  connect(_: void, link: LiveLink<SessionAutoResumeView>): () => void {
    const bus = Service.get(SESSION_AUTO_RESUME_BUS_KEY) as unknown as ObservableBus;
    return this.follow(messagesOf(bus.observable<SessionAutoResumeView>(SESSION_AUTO_RESUME_EVENT_CHANNEL)), link);
  }
}

/** Turns an Observable of values into the message shape the base class follows. */
function messagesOf<T>(source: ObservableLike<T>): LiveSource<T> {
  return {
    subscribe(observer) {
      return source.subscribe({
        next: (value) => observer.next({ data: value }),
        error: (error) => observer.error(error),
        complete: () => observer.complete(),
      });
    },
  };
}
