/**
 * @module shared/live
 * @description Frames, limits and close codes of the live channel
 * @summary One WebSocket per browser tab carries every live stream of the application. Each frame is
 * one JSON object in a text message. The structural types let the core keep a registry of streams
 * without knowing the base class, which lives in `@decaf-ts/harness-plugin-sdk/backend`.
 */

/** Address of the upgrade. */
export const LIVE_PATH = "/live";

/** Version of the frames, said in `hello` and `ready`. */
export const LIVE_VERSION = 1;

/** Sizes and times both sides follow. */
export const LIVE_LIMITS = {
  /** Largest frame of the page: it only asks. */
  frameBytes: 64 * 1024,
  /** Streams one socket may hold. */
  streams: 64,
  /** Queue of a stream from which its source is told to wait. */
  behindBytes: 256 * 1024,
  /** Queue that ends a stream. */
  queueBytes: 8 * 1024 * 1024,
  /** What the socket may hold before the next frame waits for its turn. */
  socketBytes: 64 * 1024,
  /** Wait for `hello`. */
  helloMs: 5_000,
  /** Between two pings. */
  heartbeatMs: 15_000,
  /** Pings with no sign of life before the socket ends. */
  missedPings: 2,
  /** Longest a socket with writes still leaving reaches with no pong: a slow page, and a page only busy, are let be. */
  sendingGraceMs: 120_000,
  /** Wait for the answer to `probe`. */
  probeMs: 5_000,
  /** First and longest wait before the page connects again. */
  retryMinMs: 500,
  retryMaxMs: 10_000,
} as const;

/** The limits, as numbers a test may replace. */
export type LiveLimits = { readonly [K in keyof typeof LIVE_LIMITS]: number };

/** Codes a socket or a stream ends with. */
export const LIVE_CODE = {
  /** The server is stopping. */
  stopping: 1001,
  /** A frame the server does not take. */
  badFrame: 1008,
  /** A stream (never the socket) whose page did not read; it may be opened again. */
  slow: 1013,
  /** No token, or another one. */
  token: 4401,
  /** A version the server does not know. */
  version: 4406,
} as const;

/** What the page sends. */
export type LiveClientFrame =
  | { readonly t: "hello"; readonly v: number; readonly token?: string }
  | {
      readonly t: "open";
      readonly id: number;
      readonly name: string;
      readonly params?: unknown;
      /** Order of the last item the page has. */
      readonly after?: number;
    }
  | { readonly t: "cancel"; readonly id: number }
  | { readonly t: "probe" };

/** What the server sends. */
export type LiveServerFrame =
  | { readonly t: "ready"; readonly v: number }
  | { readonly t: "opened"; readonly id: number; readonly seq?: number }
  | {
      readonly t: "item";
      readonly id: number;
      readonly data: unknown;
      readonly event?: string;
      readonly seq?: number;
    }
  | { readonly t: "end"; readonly id: number }
  | {
      readonly t: "error";
      readonly id: number;
      readonly code: number;
      readonly name: string;
      readonly message: string;
    }
  | { readonly t: "alive" };

const isOrder = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

/** A replay cursor: `-1` for the whole log, otherwise a non-negative order. */
const isCursor = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= -1;

/**
 * @description Reads one frame of the page
 * @summary The text comes from outside and may carry the token, so nothing of it goes into an error.
 * @param {string} text - the message as it came.
 * @return {LiveClientFrame | undefined} the frame, or `undefined` when it is not one.
 * @function parseLiveClientFrame
 * @category Live
 */
export function parseLiveClientFrame(text: string): LiveClientFrame | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (raw === null || typeof raw !== "object") return undefined;
  const { t, v, token, id, name, params, after } = raw as Record<string, unknown>;
  switch (t) {
    case "hello":
      if (typeof v !== "number") return undefined;
      return { t, v, ...(typeof token === "string" ? { token } : {}) };
    case "open":
      if (!isOrder(id) || typeof name !== "string" || !name) return undefined;
      if (after !== undefined && !isCursor(after)) return undefined;
      return { t, id, name, params, ...(after !== undefined ? { after } : {}) };
    case "cancel":
      return isOrder(id) ? { t, id } : undefined;
    case "probe":
      return { t };
    default:
      return undefined;
  }
}

/** What an item may carry beside its data. */
export interface LiveItemMeta {
  readonly event?: string;
  readonly seq?: number;
}

/** The end of one open stream the server writes into; same shape as `LiveLink` of the plugin sdk. */
export interface LiveLinkLike<D = unknown> {
  readonly after?: number;
  readonly localPort?: number;
  opened(seq?: number): void;
  send(data: D, meta?: LiveItemMeta): boolean;
  onDrain(listener: () => void): () => void;
  watchStall(ms: number, listener: () => void): () => void;
  onClose(listener: () => void): void;
  onPageGone(listener: () => void): void;
  end(): void;
  destroy(): void;
}

/** A stream the server offers by name; same shape as `LiveStream` of the plugin sdk. */
export interface LiveStreamLike {
  readonly name: string;
  /** What the server catalogue says of the stream; shown in the plugin's generated list. */
  readonly description?: string;
  params(raw: unknown): unknown;
  connect(
    params: any,
    link: LiveLinkLike<any>,
    ...args: unknown[]
  ): void | (() => void) | Promise<void | (() => void)>;
}
