import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Socket } from "node:net";
import type { HarnessSessionEvent } from "../../../src/frontend/src/app/services/harness-api.client";

/** One request the fixture server observed. */
export interface RecordedRequest {
  method: string;
  path: string;
  body?: unknown;
}

/** One live SSE frame the fixture server writes to the stream. */
export interface SseFrameSpec {
  channel: string;
  data: Record<string, any>;
  delayMs?: number;
}

/** Per-test script for the fixture server's REST and SSE behaviour. */
export interface LoopbackBehavior {
  /** `false` makes `GET /sessions/:id` answer 404 so `ensureSession` creates one. */
  sessionExists?: boolean;
  /** HTTP status for `POST /sessions/:id/messages` (default 201). */
  messageStatus?: number;
  /** HTTP status for `POST /sessions/:id/turns/current/cancel` (default 201). */
  cancelStatus?: number;
  /** Response delay for the cancel route, in milliseconds. */
  cancelDelayMs?: number;
  /** HTTP status for `GET /sessions/:id/events` (default 200). */
  historyStatus?: number;
  /** Durable events returned by `GET /sessions/:id/events`. */
  history?: HarnessSessionEvent[];
  /** HTTP status for `GET /events/stream` (default 200). */
  streamStatus?: number;
  /** Frames written after the message is enqueued. */
  frames?: SseFrameSpec[];
  /** Whether the fixture ends the SSE stream after the frame script. */
  closeStreamAfterFrames?: boolean;
}

const JSON_HEADERS = { "content-type": "application/json" } as const;

/**
 * Real loopback HTTP server that speaks the harness REST routes and live SSE
 * frame contract. The transport test drives it over real sockets; no internal
 * harness unit is mocked.
 */
export class HarnessLoopbackServer {
  readonly requests: RecordedRequest[] = [];
  behavior: LoopbackBehavior = {};

  private server = createServer((request, response) => {
    void this.handle(request, response);
  });
  private sockets = new Set<Socket>();
  private streams = new Map<string, ServerResponse>();
  private streamWaiters = new Map<string, Array<(response: ServerResponse) => void>>();
  private listener?: AddressInfo | null;

  get baseUrl(): string {
    const address = this.listener;
    if (!address) throw new Error("The harness loopback server is not listening");
    return `http://127.0.0.1:${address.port}`;
  }

  /** Start listening on an ephemeral loopback port. */
  async start(): Promise<this> {
    this.server.on("connection", (socket: Socket) => {
      this.sockets.add(socket);
      socket.on("close", () => this.sockets.delete(socket));
    });
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.listener = this.server.address() as AddressInfo;
    return this;
  }

  /** Stop the listener and destroy every open socket/stream. */
  async stop(): Promise<void> {
    for (const response of this.streams.values()) {
      try {
        response.end();
      } catch {
        // The client may already have aborted the stream.
      }
    }
    this.streams.clear();
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  /** Wait until the transport opened the live stream for a session. */
  waitForStream(sessionId: string, timeoutMs = 4000): Promise<ServerResponse> {
    const existing = this.streams.get(sessionId);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`No harness SSE stream opened for session "${sessionId}"`));
      }, timeoutMs);
      const waiters = this.streamWaiters.get(sessionId) ?? [];
      waiters.push((response) => {
        clearTimeout(timer);
        resolve(response);
      });
      this.streamWaiters.set(sessionId, waiters);
    });
  }

  /** Write one frame script to an already-open session stream. */
  async emit(sessionId: string, frames: SseFrameSpec[]): Promise<void> {
    const response = this.streams.get(sessionId);
    if (!response) return;
    for (const frame of frames) {
      if (frame.delayMs) await delay(frame.delayMs);
      if (response.destroyed || response.writableEnded) return;
      response.write(`event: ${frame.channel}\ndata: ${JSON.stringify(frame.data)}\n\n`);
    }
    if (this.behavior.closeStreamAfterFrames !== false) {
      await delay(5);
      if (!response.writableEnded) response.end();
    }
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const body = await readJson(request);
    this.requests.push({ method: request.method ?? "GET", path: url.pathname + url.search, body });

    if (request.method === "GET" && url.pathname === "/events/stream") {
      this.openStream(url.searchParams.get("sessionId") ?? "anonymous", response);
      return;
    }

    if (request.method === "GET" && url.pathname === "/sessions") {
      respondJson(response, 200, []);
      return;
    }

    if (request.method === "POST" && url.pathname === "/sessions") {
      const input = (body ?? {}) as Record<string, any>;
      const sessionId = String(input["sessionId"] ?? "session-created");
      respondJson(response, 201, sessionRow(sessionId, input["title"]));
      return;
    }

    const sessionMatch = /^\/sessions\/([^/]+)(\/.*)?$/.exec(url.pathname);
    if (sessionMatch) {
      const sessionId = decodeURIComponent(sessionMatch[1]);
      const suffix = sessionMatch[2];

      if (request.method === "POST" && suffix === "/turns/current/cancel") {
        if (this.behavior.cancelDelayMs && this.behavior.cancelDelayMs > 0) {
          await delay(this.behavior.cancelDelayMs);
        }
        const status = this.behavior.cancelStatus ?? 201;
        respondJson(
          response,
          status,
          status < 300
            ? { sessionId, cancelled: true }
            : { message: "cancel failed" }
        );
        return;
      }

      if (request.method === "GET" && suffix === "/events") {
        const status = this.behavior.historyStatus ?? 200;
        respondJson(response, status, status === 200 ? (this.behavior.history ?? []) : { message: "history failed" });
        return;
      }

      if (request.method === "POST" && suffix === "/messages") {
        const status = this.behavior.messageStatus ?? 201;
        respondJson(response, status, status < 300 ? { accepted: true, messageId: "user-durable" } : { message: "message enqueue failed" });
        if (status < 300) {
          const frames = this.behavior.frames ?? [];
          void this.emit(sessionId, frames);
        }
        return;
      }

      if (request.method === "GET" && !suffix) {
        if (this.behavior.sessionExists === false) {
          respondJson(response, 404, { message: "session not found" });
          return;
        }
        respondJson(response, 200, sessionRow(sessionId, "Fixture session"));
        return;
      }
    }

    respondJson(response, 404, { message: `No fixture route for ${request.method} ${url.pathname}` });
  }

  private openStream(sessionId: string, response: ServerResponse): void {
    const status = this.behavior.streamStatus ?? 200;
    if (status !== 200) {
      respondJson(response, status, { message: "stream rejected" });
      return;
    }
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
    });
    response.flushHeaders?.();
    response.write(": connected\n\n");
    this.streams.set(sessionId, response);
    response.on("close", () => {
      if (this.streams.get(sessionId) === response) this.streams.delete(sessionId);
    });
    const waiters = this.streamWaiters.get(sessionId) ?? [];
    this.streamWaiters.delete(sessionId);
    for (const waiter of waiters) waiter(response);
  }
}

function sessionRow(sessionId: string, title?: unknown): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    sessionId,
    title: typeof title === "string" && title.length ? title : "Fixture session",
    createdAt: now,
    updatedAt: now,
    model: "mock-model",
    status: "idle",
  };
}

function respondJson(response: ServerResponse, status: number, body: unknown): void {
  if (response.writableEnded) return;
  const payload = JSON.stringify(body);
  response.writeHead(status, { ...JSON_HEADERS, "content-length": Buffer.byteLength(payload) });
  response.end(payload);
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  if (!chunks.length) return undefined;
  const raw = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** Millisecond delay helper. */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
