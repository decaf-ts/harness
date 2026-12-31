import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { Logging } from "@decaf-ts/logging";
import { websocketSupport } from "@decaf-ts/harness-plugin-sdk/backend";
import { withSignedIn, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { assertDeviceRoute } from "../../../shared/remote/device-routes";
import { UPDATES_PATH } from "../../../shared/updates";
import type { RequestAccountResolution } from "../auth/account-gate";
import type { WebSocketUpdates } from "./WebSocketUpdates";

/** What {@link UpdatesDoor} needs from the server. */
export interface UpdatesDoorOptions {
  /** The updates entry that takes an accepted upgrade; absent when the profile has no web surface. */
  readonly updates?: WebSocketUpdates;
  /** The Host rule of the REST routes. */
  readonly hostAllowed: (request: IncomingMessage) => boolean;
  /** The Origin rule of the REST routes; here it is asked for every upgrade. */
  readonly originAllowed: (request: IncomingMessage) => boolean;
  /** Reads the admitted remote visitor of a request; given by the server. */
  readonly visitorOf?: (request: IncomingMessage) => RemoteVisitor | undefined;
  /**
   * The account resolution of an upgrade: an upgrade passes by no middleware,
   * so the door asks the same account resolution as the gate for the session
   * cookie and marks the request itself.
   */
  readonly account?: {
    resolve(request: IncomingMessage): Promise<RequestAccountResolution>;
  };
}

const log = Logging.for("UpdatesDoor");

/** Answers an upgrade in plain HTTP and ends the socket. */
function refuse(socket: Duplex, status: string): void {
  socket.once("finish", () => socket.destroy());
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function pathOf(request: IncomingMessage): string {
  return (request.url ?? "").split("?", 1)[0];
}

/**
 * @description The way in of the updates WebSocket, `GET /updates`
 * @summary An upgrade passes by no middleware, so the Host and the Origin are judged here, before
 * it. The token comes in the first message and never in the address, which ends up in logs.
 * @class UpdatesDoor
 * @category Server
 */
export class UpdatesDoor {
  private stopping = false;

  constructor(private readonly options: UpdatesDoorOptions) {}

  /** Listens to the upgrades of a server where Node allows filtering them. */
  attach(server: Server): void {
    // With a listener, Node sends here every request that offers an upgrade (HTTP clients offer h2c);
    // only ours leaves the normal way. Node versions without `shouldUpgradeCallback` would answer
    // every such request with 404, so there the door stays off and REST is served as before.
    const unavailable = websocketSupport(server);
    if (unavailable !== undefined) {
      log.warn(
        `The updates WebSocket is off: ${unavailable}. Attaching it here would answer every upgrade (h2c) with 404`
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
    this.options.updates?.close();
  }

  private knows(path: string): boolean {
    return this.options.updates !== undefined && path === UPDATES_PATH;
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
    void this.admit(request, socket, head, visitor, path).catch(() =>
      refuse(socket, "503 Service Unavailable")
    );
  }

  private async admit(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    visitor: RemoteVisitor | undefined,
    path: string
  ): Promise<void> {
    const resolved = this.options.account
      ? await this.options.account.resolve(request)
      : undefined;
    if (this.stopping) return refuse(socket, "503 Service Unavailable");
    if (resolved?.state === "error" && !visitor) {
      return refuse(socket, "503 Service Unavailable");
    }
    if (resolved?.signedIn) {
      withSignedIn(request.headers as object, resolved.signedIn);
    }
    if (visitor) assertDeviceRoute(visitor, "GET", path);
    this.options.updates!.enter(request, socket, head);
  }
}
