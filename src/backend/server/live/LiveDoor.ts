import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { Logging } from "@decaf-ts/logging";
import { websocketSupport } from "@decaf-ts/harness-plugin-sdk/backend";
import type { RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { assertDeviceRoute } from "../../../shared/remote/device-routes";
import { WebSocketServer, type ServerOptions } from "ws";
import type { LiveService } from "../../core/live/LiveService";
import { LIVE_CODE, LIVE_LIMITS, LIVE_PATH, type LiveLimits } from "../../../shared/live";
import { LiveConnection } from "./LiveConnection";

/** What {@link LiveDoor} needs from the server. */
export interface LiveDoorOptions {
  readonly live: LiveService;
  /** The Host rule of the REST routes. */
  readonly hostAllowed: (request: IncomingMessage) => boolean;
  /** The Origin rule of the REST routes; here it is asked for every upgrade. */
  readonly originAllowed: (request: IncomingMessage) => boolean;
  /** The token rule of the REST routes. */
  readonly tokenAllowed: (token: string | undefined) => boolean;
  /** Trailing contextual arguments given to every stream. */
  readonly args?: readonly unknown[];
  readonly limits?: Partial<LiveLimits>;
  /** Other paths let in by the same Host and Origin rules. */
  readonly others?: readonly DoorEntry[];
  /** Reads the admitted remote visitor of a request; given by the server. */
  readonly visitorOf?: (request: IncomingMessage) => RemoteVisitor | undefined;
}

/** Another WebSocket path behind the door. */
export interface DoorEntry {
  readonly path: string;
  /** Takes an upgrade whose Host and Origin passed. */
  enter(request: IncomingMessage, socket: Duplex, head: Buffer): void;
  /** Ends its sockets, when the server stops. */
  close(): void;
}

const log = Logging.for("LiveDoor");

/** Answers an upgrade in plain HTTP and ends the socket. */
function refuse(socket: Duplex, status: string): void {
  socket.once("finish", () => socket.destroy());
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function pathOf(request: IncomingMessage): string {
  return (request.url ?? "").split("?", 1)[0];
}

/**
 * @description The way in of the live channel, `GET /live`, and of the other WebSocket paths
 * @summary An upgrade passes by no middleware, so the Host and the Origin are judged here, before
 * it. The token comes in the first frame and never in the address, which ends up in logs.
 * @class LiveDoor
 * @category Server
 */
export class LiveDoor {
  private readonly limits: LiveLimits;
  private readonly server: WebSocketServer;
  private readonly connections = new Set<LiveConnection>();
  private heartbeat?: ReturnType<typeof setInterval>;
  private stopping = false;

  constructor(private readonly options: LiveDoorOptions) {
    this.limits = { ...LIVE_LIMITS, ...options.limits };
    this.server = new WebSocketServer({
      noServer: true,
      clientTracking: false,
      maxPayload: this.limits.frameBytes,
      perMessageDeflate: false,
      // A page that does not answer the close must not hold the server.
      closeTimeout: 1_000,
    } as ServerOptions);
  }

  /** Listens to the upgrades of a server where Node allows filtering them. */
  attach(server: Server): void {
    // With a listener, Node sends here every request that offers an upgrade (HTTP clients offer h2c);
    // only ours leaves the normal way. Node versions without `shouldUpgradeCallback` would answer
    // every such request with 404, so there the door stays off and REST is served as before.
    const unavailable = websocketSupport(server);
    if (unavailable !== undefined) {
      log.warn(
        `The live channel is off: ${unavailable}. Attaching it here would answer every upgrade (h2c) with 404`
      );
      return;
    }
    const carrier = server as Server & { shouldUpgradeCallback: (request: IncomingMessage) => boolean };
    carrier.shouldUpgradeCallback = (request) => this.knows(pathOf(request));
    server.on("upgrade", (request, socket, head) => this.enter(request, socket, head));
  }

  /** Refuses new upgrades and ends the sockets, so the server can close and the pages try again. */
  close(): void {
    this.stopping = true;
    clearInterval(this.heartbeat);
    for (const entry of this.options.others ?? []) entry.close();
    for (const connection of [...this.connections]) connection.close(LIVE_CODE.stopping, "server stopping");
  }

  private knows(path: string): boolean {
    return path === LIVE_PATH || (this.options.others ?? []).some((entry) => entry.path === path);
  }

  private enter(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    socket.on("error", () => socket.destroy());
    const path = pathOf(request);
    if (!this.knows(path)) return refuse(socket, "404 Not Found");
    if (this.stopping) return refuse(socket, "503 Service Unavailable");
    // An admitted remote visitor is signed in, and the entry judged its Host and Origin.
    const visitor = this.options.visitorOf?.(request);
    if (visitor) assertDeviceRoute(visitor, "GET", path);
    if (!visitor && (!this.options.hostAllowed(request) || !this.options.originAllowed(request))) {
      log.debug("WebSocket upgrade refused: Host or Origin");
      return refuse(socket, "403 Forbidden");
    }
    const other = this.options.others?.find((entry) => entry.path === path);
    if (other) return other.enter(request, socket, head);
    this.server.handleUpgrade(request, socket, head, (accepted) => {
      const connection = new LiveConnection({
        socket: accepted,
        carrier: socket,
        localPort: request.socket.localPort,
        live: this.options.live,
        accepts: this.options.tokenAllowed,
        ...(visitor ? { visitor } : {}),
        limits: this.limits,
        args: this.options.args ?? [],
        log,
        onClose: (closed) => this.connections.delete(closed),
      });
      this.connections.add(connection);
      this.heartbeat ??= setInterval(() => {
        for (const each of [...this.connections]) each.beat();
      }, this.limits.heartbeatMs).unref();
    });
  }
}
