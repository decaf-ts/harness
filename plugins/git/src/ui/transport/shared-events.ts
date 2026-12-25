/**
 * @module harness-git/ui/transport/shared-events
 * @description Cross-tab leader relay for one SSE endpoint.
 * @summary Keeps at most one stream per server-sent-events URL across every browser tab: tabs
 * elect a leader through the Web Locks API (the lock releases when the leader tab closes or
 * navigates), the leader pushes every event over a `BroadcastChannel`, and followers listen to the
 * broadcast instead of opening their own stream. The stream is read with `fetch` (through
 * {@link readSseStream}) because `EventSource` cannot send the bearer token; a stream that ends or
 * fails is opened again after a pause that doubles up to 30 s. The browser releases the lock of a
 * page that goes away.
 */
import { readSseStream } from "@decaf-ts/harness-plugin-sdk/sse";

/** One stream event delivered to a subscriber: the SSE event name and its data payload. */
export interface SharedEvent {
  readonly name: string;
  readonly data: string;
}

/** Overrides that let tests drive the relay without a browser. */
export interface SharedEventSeams {
  /** Constructor/namespace overrides; default to the browser globals. */
  broadcastChannel?: typeof BroadcastChannel;
  locks?: Pick<LockManager, "request">;
  /** Opens the stream and calls `onEvent` for every frame; defaults to `readSseStream`. */
  open?: (
    url: string,
    headers: Readonly<Record<string, string>>,
    signal: AbortSignal,
    onEvent: (event: SharedEvent) => void,
    onReconnect: () => void
  ) => void;
  /** Live relays of the tab; a test gives one map to each tab it simulates. */
  relays?: Map<string, Relay>;
}

/** First and longest pause before a closed stream is opened again (ms). */
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;

interface Relay {
  readonly listeners: Set<(event: SharedEvent) => void>;
  destroy(): void;
}

/** Live relays keyed by event name + URL (one per tab, ref-counted by listeners). */
const tabRelays = new Map<string, Relay>();

/** Resolves after `ms`, or at once when the signal aborts. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

/** Default stream opener: `readSseStream` of the plugin SDK, opened again while wanted. */
function openStream(
  url: string,
  headers: Readonly<Record<string, string>>,
  signal: AbortSignal,
  onEvent: (event: SharedEvent) => void,
  onReconnect: () => void
): void {
  let wait = RETRY_MIN_MS;
  const run = async (): Promise<void> => {
    for (let again = false; !signal.aborted; again = true) {
            // PERSISTENT-CONNECTION: one shared git events stream per workspace, only while a component listens.
      await readSseStream(url, {
        signal,
        headers,
        // Read again only once the stream is really back: the server may still be down.
        onOpen: () => {
          if (again) onReconnect();
        },
        onFrame: (frame) => {
          wait = RETRY_MIN_MS;
          onEvent({
            name: frame.event,
            data: JSON.stringify(frame.data ?? {}),
          });
        },
      });
      if (signal.aborted) return;
      await pause(wait, signal);
      wait = Math.min(wait * 2, RETRY_MAX_MS);
    }
  };
  void run();
}

/**
 * @description Subscribe to one event name of a server-sent-events URL shared across tabs
 * @param {string} url - absolute or same-origin stream URL with its query string.
 * @param {string} eventName - SSE event name to listen for, for example `change`.
 * @param {Record<string, string>} headers - request headers (the bearer token).
 * @param {(event: SharedEvent) => void} onEvent - called for every matching frame.
 * @param {SharedEventSeams} [seams] - test overrides.
 * @returns {() => void} disposer; the last local subscriber tears the relay down.
 * @function subscribeSharedEvents
 */
export function subscribeSharedEvents(
  url: string,
  eventName: string,
  headers: Readonly<Record<string, string>>,
  onEvent: (event: SharedEvent) => void,
  seams: SharedEventSeams = {}
): () => void {
  const relays = seams.relays ?? tabRelays;
  const key = `${eventName} ${url}`;
  let relay = relays.get(key);
  if (!relay) {
    relay = createRelay(key, url, eventName, headers, seams);
    relays.set(key, relay);
  }
  relay.listeners.add(onEvent);
  return () => {
    const current = relays.get(key);
    if (!current) return;
    current.listeners.delete(onEvent);
    if (current.listeners.size === 0) {
      current.destroy();
      relays.delete(key);
    }
  };
}

function createRelay(
  key: string,
  url: string,
  eventName: string,
  headers: Readonly<Record<string, string>>,
  seams: SharedEventSeams
): Relay {
  const listeners = new Set<(event: SharedEvent) => void>();
  const dispatch = (event: SharedEvent): void => {
    if (event.name !== eventName) return;
    for (const listener of [...listeners]) listener(event);
  };
  const ChannelImpl =
    seams.broadcastChannel ??
    (typeof BroadcastChannel === "undefined" ? undefined : BroadcastChannel);
  const locks =
    seams.locks ??
    (typeof navigator === "undefined" || !navigator.locks
      ? undefined
      : navigator.locks);
  const open = seams.open ?? openStream;
  const abort = new AbortController();

  // Degraded path: without cross-tab machinery every subscriber opens its own stream.
  if (!ChannelImpl || !locks) {
    open(url, headers, abort.signal, dispatch, () => dispatch({ name: eventName, data: "{}" }));
    return {
      listeners,
      destroy: () => abort.abort(),
    };
  }

  const channel = new ChannelImpl(`dcf-harness-sse:${key}`);
  channel.addEventListener("message", (raw) => {
    const data = (raw as MessageEvent).data;
    if (typeof data === "string") {
      try {
        dispatch(JSON.parse(data) as SharedEvent);
      } catch {
        // Ignore a message that is not a relayed event.
      }
    } else {
      dispatch(data as SharedEvent);
    }
  });
  let release: (() => void) | undefined;
  void locks
    .request(`dcf-harness-sse:${key}`, { signal: abort.signal }, () => {
      const publish = (event: SharedEvent): void => {
        channel.postMessage(JSON.stringify(event));
        dispatch(event);
      };
      // Events of the time the stream was down are lost: the listeners read again.
      open(url, headers, abort.signal, publish, () => publish({ name: eventName, data: "{}" }));
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    })
    .catch(() => {
      // Aborted candidacy: the tab closed before it became leader.
    });

  return {
    listeners,
    destroy() {
      channel.close();
      abort.abort();
      release?.();
    },
  };
}
