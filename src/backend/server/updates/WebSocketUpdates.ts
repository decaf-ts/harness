import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { ObserverFilter } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { WebSocketServer, type ServerOptions, type WebSocket } from "ws";
import { describeError } from "../../../shared/errors";
import { UPDATES_CODE, UPDATES_LIMITS, UPDATES_PATH } from "../../../shared/updates";
import type { UpdateSourceService } from "../../core/updates/UpdateSourceService";
import type { DoorEntry } from "../live/LiveDoor";
import type { UpdateSubscriptions } from "./UpdateSubscriptions";

/** What {@link WebSocketUpdates} needs from the server. */
export interface WebSocketUpdatesOptions {
  readonly sources: UpdateSourceService;
  readonly subscriptions: UpdateSubscriptions;
  /** The token rule of the REST routes. */
  readonly tokenAllowed: (token: string | undefined) => boolean;
}

const log = Logging.for("WebSocketUpdates");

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
 * @summary `GET /updates` (upgrade). `LiveDoor` judges the Host and the Origin before it. The page
 * sends `{ token?, topics }`, later `{ topics }`, and receives `[name, "update", id]`. The token is
 * never in the address, and no message is logged.
 * @class WebSocketUpdates
 * @category Server
 */
export class WebSocketUpdates implements DoorEntry {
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
    this.server.handleUpgrade(request, socket, head, (accepted) => this.accept(accepted));
  }

  close(): void {
    for (const socket of this.sockets) socket.close(UPDATES_CODE.stopping, "server stopping");
  }

  private accept(socket: WebSocket): void {
    const { sources, subscriptions, tokenAllowed } = this.options;
    const page = `ws:${randomUUID()}`;
    const adapter = sources.adapter();
    const observer = {
      async refresh(...[name, event, id]: unknown[]): Promise<void> {
        // A page that stopped reading is dropped instead of kept in memory.
        if (socket.bufferedAmount > UPDATES_LIMITS.behindBytes) return socket.terminate();
        socket.send(JSON.stringify([name, event, id]));
      },
    };
    let release: (() => boolean) | undefined;
    let queue = Promise.resolve();
    let alive = true;
    const hello = setTimeout(() => socket.close(UPDATES_CODE.badMessage, "no hello"), UPDATES_LIMITS.helloMs);
    const beat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, UPDATES_LIMITS.heartbeatMs);
    this.sockets.add(socket);

    const read = async (text: string): Promise<void> => {
      if (socket.readyState !== socket.OPEN) return;
      const message = readMessage(text);
      if (!message) return socket.close(UPDATES_CODE.badMessage, "bad message");
      if (!release) {
        if (!tokenAllowed(message.token)) return socket.close(UPDATES_CODE.token, "token");
        clearTimeout(hello);
        const claim = subscriptions.claimConnection(page)!;
        release = () => claim.release();
        const asked: ObserverFilter = (name, event, ...[id]) =>
          subscriptions.matches(page, `${String(name)}.${String(event)}.${String(id)}`);
        adapter.observe(observer, asked);
      }
      const accepted = await sources.accept(message.topics);
      if (socket.readyState === socket.OPEN) subscriptions.upsert(page, accepted);
    };

    socket.on("pong", () => (alive = true));
    socket.on("error", () => socket.terminate());
    socket.on("message", (data) => {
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
      this.sockets.delete(socket);
      if (!release) return;
      adapter.unObserve(observer);
      release();
      subscriptions.remove(page);
    });
  }
}
