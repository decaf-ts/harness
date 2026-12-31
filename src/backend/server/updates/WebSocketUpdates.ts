import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { ObserverFilter } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import {
  remoteVisitorOf,
  signedInSessionOf,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { TrackedConnection } from "../../core/account/AccountService";
import { WebSocketServer, type ServerOptions, type WebSocket } from "ws";
import { describeError } from "../../../shared/errors";
import { UPDATES_CODE, UPDATES_LIMITS, UPDATES_PATH, updatePiece } from "../../../shared/updates";
import type { UpdateSourceService } from "../../core/updates/UpdateSourceService";
import type { UpdateSubscriptions } from "./UpdateSubscriptions";
import { deviceMayObserveTopic } from "../../../shared/remote/device-routes";
import { accountService } from "../auth/account-gate";

/** What {@link WebSocketUpdates} needs from the server. */
export interface WebSocketUpdatesOptions {
  readonly sources: UpdateSourceService;
  readonly subscriptions: UpdateSubscriptions;
  /** The token rule of the REST routes. */
  readonly tokenAllowed: (token: string | undefined) => boolean;
  /** Whether a presented token matches the configured one (keeps the socket open after account changes). */
  readonly tokenAccepted?: (token: string | undefined) => boolean;
}

const log = Logging.for("WebSocketUpdates");

/** Bytes Node still holds for the socket's write queue, else ws's buffered amount. */
function waitingBytes(socket: WebSocket): number {
  const state = (socket as unknown as { _socket?: { _handle?: { writeQueueSize?: unknown } } })._socket;
  const queued = state?._handle?.writeQueueSize;
  return typeof queued === "number" && Number.isFinite(queued) ? Math.max(0, queued) : socket.bufferedAmount;
}

/** What a page sends: the whole list of its topics, with the token in the first message. */
function readMessage(text: string): { token?: string; topics: unknown[] } | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  const { token, topics } = (raw ?? {}) as { token?: unknown; topics?: unknown };
  if (!Array.isArray(topics) || topics.length > UPDATES_LIMITS.topics) return undefined;
  return { topics, ...(typeof token === "string" ? { token } : {}) };
}

/**
 * @description The updates entry over one WebSocket
 * @summary `GET /updates` (upgrade). {@link UpdatesDoor} judges the Host and the Origin before it. The page
 * sends `{ token?, topics }`, later `{ topics }`, and receives `[name, "update", id]`, with
 * `{ data }` in the fourth place when the update carried a piece. The token is never in the
 * address, and no message is logged. A page more than `behindBytes` behind is dropped before a
 * send; so is a page that takes nothing for `stalledMs`. A page that answers no ping is dropped
 * after two heartbeats, unless bytes written since its last sign of life keep it within
 * `sendingGraceMs`.
 * @class WebSocketUpdates
 * @category Server
 */
export class WebSocketUpdates {
  readonly path = UPDATES_PATH;
  private readonly sockets = new Set<WebSocket>();
  private readonly server = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    maxPayload: UPDATES_LIMITS.messageBytes,
    perMessageDeflate: false,
    // A page that does not answer the close must not hold the server.
    closeTimeout: 1_000,
  } as ServerOptions);

  constructor(private readonly options: WebSocketUpdatesOptions) {}

  enter(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const visitor = remoteVisitorOf(request);
    const sessionKey = signedInSessionOf(request);
    this.server.handleUpgrade(request, socket, head, (accepted) =>
      this.accept(accepted, visitor, sessionKey)
    );
  }

  close(): void {
    for (const socket of this.sockets) socket.close(UPDATES_CODE.stopping, "server stopping");
  }

  private accept(socket: WebSocket, visitor?: RemoteVisitor, sessionKey?: string): void {
    const { sources, subscriptions, tokenAllowed, tokenAccepted } = this.options;
    const page = `ws:${randomUUID()}`;
    const adapter = sources.adapter();
    /** Resolvers of the sends whose callback has not come yet. */
    const sending = new Set<() => void>();
    /** Bytes waiting to leave the socket, as last seen, and when they last got smaller. */
    let lastWaiting = waitingBytes(socket);
    let movedAt = Date.now();
    /** Sign of life since the last pong or page message. */
    let alive = true;
    let lifeAt = Date.now();
    let bytesSinceLife = 0;
    const life = (): void => {
      alive = true;
      lifeAt = Date.now();
      bytesSinceLife = 0;
    };
    const finishSends = (): void => {
      for (const settle of [...sending]) settle();
    };
    // The promise ends in the callback of the send, or when the socket closes.
    const send = (text: string): Promise<void> =>
      new Promise<void>((resolve) => {
        if (socket.readyState !== socket.OPEN) return resolve();
        let done = false;
        const settle = (): void => {
          if (done) return;
          done = true;
          sending.delete(settle);
          resolve();
        };
        const idle = sending.size === 0;
        sending.add(settle);
        bytesSinceLife += Buffer.byteLength(text, "utf8");
        socket.send(text, (error?: Error) => {
          if (error) socket.terminate();
          settle();
        });
        if (idle) {
          movedAt = Date.now();
          lastWaiting = waitingBytes(socket);
        }
      });
    // A page that takes nothing for `stalledMs` is dropped; one that is slow and still takes
    // something is left alone, because the bytes still waiting to leave the socket get smaller,
    // also while one large message is being written to a slow link.
    const watch = setInterval(() => {
      if (!sending.size) {
        lastWaiting = waitingBytes(socket);
        movedAt = Date.now();
        return;
      }
      const waiting = waitingBytes(socket);
      if (waiting < lastWaiting) {
        lastWaiting = waiting;
        movedAt = Date.now();
        return;
      }
      if (waiting > lastWaiting) lastWaiting = waiting;
      if (Date.now() - movedAt >= UPDATES_LIMITS.stalledMs) {
        socket.terminate();
        finishSends();
      }
    }, Math.min(500, Math.max(10, Math.floor(UPDATES_LIMITS.stalledMs / 10))));
    const observer = {
      async refresh(...[name, event, id, value]: unknown[]): Promise<void> {
        // A page that stopped reading is dropped instead of kept in memory.
        if (socket.bufferedAmount > UPDATES_LIMITS.behindBytes) return void socket.terminate();
        const piece = updatePiece(value);
        await send(JSON.stringify(piece === undefined ? [name, event, id] : [name, event, id, { data: piece }]));
      },
    };
    let release: (() => boolean) | undefined;
    let queue = Promise.resolve();
    const hello = setTimeout(() => socket.close(UPDATES_CODE.badMessage, "no hello"), UPDATES_LIMITS.helloMs);
    const stillWriting = (): boolean =>
      (sending.size > 0 || bytesSinceLife > 0) &&
      Date.now() - lifeAt < UPDATES_LIMITS.sendingGraceMs;
    const beat = setInterval(() => {
      if (!alive && !stillWriting()) return socket.terminate();
      alive = false;
      socket.ping();
    }, UPDATES_LIMITS.heartbeatMs);
    this.sockets.add(socket);
    const accounts = accountService();
    const tracked: TrackedConnection = {
      ...(sessionKey ? { sessionKey } : {}),
      ...(visitor ? { visitor: true } : {}),
      tokenAdmitted: false,
      close: () => {
        try {
          socket.close(UPDATES_CODE.session, "session ended");
        } catch {
          socket.terminate();
        }
      },
    };
    const untrack = accounts ? accounts.watch(tracked) : undefined;

    const read = async (text: string): Promise<void> => {
      if (socket.readyState !== socket.OPEN) return;
      const message = readMessage(text);
      if (!message) return socket.close(UPDATES_CODE.badMessage, "bad message");
      if (!release) {
        if (!visitor && !sessionKey) {
          if (!tokenAllowed(message.token)) {
            return socket.close(UPDATES_CODE.token, "token");
          }
          if (tokenAccepted?.(message.token)) tracked.tokenAdmitted = true;
        }
        clearTimeout(hello);
        const claim = subscriptions.claimConnection(page, undefined, visitor)!;
        release = () => claim.release();
        const asked: ObserverFilter = (name, event, ...[id]) =>
          subscriptions.matches(page, `${String(name)}.${String(event)}.${String(id)}`);
        adapter.observe(observer, asked);
      }
      const topics = message.topics.filter((topic) => deviceMayObserveTopic(visitor, topic));
      const accepted = await sources.accept(topics);
      if (socket.readyState === socket.OPEN) subscriptions.upsert(page, accepted);
    };

    socket.on("pong", life);
    socket.on("error", () => socket.terminate());
    socket.on("message", (data) => {
      life();
      queue = queue
        .then(() => read(String(data)))
        .catch((error: unknown) => {
          log.error(`Updates socket failed: ${describeError(error)}`);
          socket.terminate();
        });
    });
    socket.on("close", () => {
      clearTimeout(hello);
      clearInterval(beat);
      clearInterval(watch);
      finishSends();
      untrack?.();
      this.sockets.delete(socket);
      if (!release) return;
      adapter.unObserve(observer);
      release();
      subscriptions.remove(page);
    });
  }
}
