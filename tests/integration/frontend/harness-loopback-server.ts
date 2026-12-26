import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Socket } from "node:net";
import type { HarnessSessionEvent } from "../../../src/frontend/src/app/services/harness-api.client";
import { encodeUpdateId, parseUpdateTopic } from "../../../src/shared/updates";
import { SESSION_UPDATES } from "../../../src/shared/session/info";

/** One request the fixture server observed. */
export interface RecordedRequest {
  method: string;
  path: string;
  body?: unknown;
}

/**
 * One frame the fixture server writes after the message is enqueued: a durable `session/event` goes to
 * the log and to the pages, an `llm/stream` piece goes to the pages; any other channel says nothing.
 */
export interface SseFrameSpec {
  channel: string;
  data: Record<string, any>;
  delayMs?: number;
}

/** Per-test script for the fixture server's REST and updates behaviour. */
export interface LoopbackBehavior {
  /** `false` makes `GET /sessions/:id` answer 404 so `ensureSession` creates one. */
  sessionExists?: boolean;
  /** HTTP status for `POST /sessions/:id/messages` (default 201). */
  messageStatus?: number;
  /** HTTP status for `POST /sessions/:id/turns/current/cancel` (default 201). */
  cancelStatus?: number;
  /** Response delay for the cancel route, in milliseconds. */
  cancelDelayMs?: number;
  /** HTTP status for `GET /sessions/:id/events` and `/sessions/:id/history` (default 200). */
  historyStatus?: number;
  /** HTTP status for `GET /sessions/:id/history` only (default: the history status). */
  historyPageStatus?: number;
  /** Durable events returned by `GET /sessions/:id/events` when the log is empty. */
  history?: HarnessSessionEvent[];
  /** Frames written after the message is enqueued, once the page observes the conversation. */
  frames?: SseFrameSpec[];
}

const JSON_HEADERS = { "content-type": "application/json" } as const;

/** One live partial: the text the running step wrote so far. */
interface PartialState {
  stepId: string;
  startSeq: number;
  pieces: number;
  blocks: Array<{ type: "text" | "reasoning"; text: string }>;
}

/**
 * Real loopback HTTP server that speaks the harness REST routes, the updates entry over SSE and the
 * history route. The transport test drives it over real sockets; no internal harness unit is mocked.
 */
export class HarnessLoopbackServer {
  readonly requests: RecordedRequest[] = [];
  behavior: LoopbackBehavior = {};

  private server = createServer((request, response) => {
    void this.handle(request, response);
  });
  private sockets = new Set<Socket>();
  /** The durable log of each session the test used. */
  private readonly logs = new Map<string, HarnessSessionEvent[]>();
  /** Topics of each page, by correlation id. */
  private readonly topics = new Map<string, string[]>();
  /** Open updates streams, by correlation id. */
  private readonly streams = new Map<string, ServerResponse>();
  /** Pages with an open stream that follow each session. */
  private readonly followers = new Map<string, Set<string>>();
  /** Sessions whose history was read at least once. */
  private readonly read = new Set<string>();
  /** Resolvers waiting for a page to follow a session and read its history. */
  private readonly watching = new Map<string, Array<() => void>>();
  private readonly partials = new Map<string, PartialState>();
  /** Sessions whose accepted message runs a turn that has not ended. */
  private readonly running = new Set<string>();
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
    this.topics.clear();
    this.followers.clear();
    this.running.clear();
    for (const waiters of this.watching.values()) for (const resume of waiters) resume();
    this.watching.clear();
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private logOf(sessionId: string): HarnessSessionEvent[] {
    let log = this.logs.get(sessionId);
    if (!log) {
      log = (this.behavior.history ?? []).filter((event) => event.sessionId === sessionId).map((event) => ({ ...event }));
      this.logs.set(sessionId, log);
    }
    return log;
  }

  /** Whether a page follows the session with an open updates stream and already read its log. */
  private observed(sessionId: string): boolean {
    const open = [...(this.followers.get(sessionId) ?? [])].some((cid) => this.streams.has(cid));
    return open && this.read.has(sessionId);
  }

  /** Resolves once a page follows the session with an open stream and read the log once. */
  private waitObserved(sessionId: string): Promise<void> {
    if (this.observed(sessionId)) return Promise.resolve();
    return new Promise((resolve) => {
      const list = this.watching.get(sessionId) ?? [];
      list.push(resolve);
      this.watching.set(sessionId, list);
    });
  }

  /** Releases the pages waiting to write frames of one session. */
  private wake(sessionId: string): void {
    if (!this.observed(sessionId)) return;
    const list = this.watching.get(sessionId) ?? [];
    this.watching.delete(sessionId);
    for (const resume of list) resume();
  }

  /** Writes the frame script of a session once the page observes it. */
  private async emit(sessionId: string, frames: SseFrameSpec[]): Promise<void> {
    if (!frames.length) return;
    await this.waitObserved(sessionId);
    // The page read its log when the stream opened; the frames follow that read.
    await delay(5);
    for (const frame of frames) {
      if (frame.delayMs) await delay(frame.delayMs);
      this.publishFrame(sessionId, frame.channel, frame.data);
      await delay(0);
    }
  }

  /** Writes one update piece to the pages that follow the session, or appends its durable event. */
  private publishFrame(sessionId: string, channel: string, data: Record<string, any>): void {
    if (channel === "session/event") {
      const log = this.logOf(sessionId);
      const next = log.reduce((highest, event) => Math.max(highest, event.seq), -1) + 1;
      const seq = typeof data["seq"] === "number" ? data["seq"] : next;
      const event: HarnessSessionEvent = {
        id: typeof data["id"] === "string" ? data["id"] : `${sessionId}:${seq}`,
        sessionId,
        seq,
        type: String(data["type"] ?? ""),
        payload: (data["payload"] ?? {}) as Record<string, any>,
        ts: typeof data["ts"] === "number" ? data["ts"] : Date.now(),
      };
      if (!log.some((entry) => entry.seq === event.seq)) log.push(event);
      log.sort((left, right) => left.seq - right.seq);
      if (event.type === "assistant/message") {
        const partial = this.partials.get(sessionId);
        if (partial && event.payload?.["stepId"] === partial.stepId) this.partials.delete(sessionId);
      }
      if (event.type === "turn/end") this.running.delete(sessionId);
      this.publish(sessionId, { channel, data: event });
      return;
    }
    if (channel === "llm/stream") {
      const piece = this.recordPartial(sessionId, data);
      const enriched = data["piece"] === undefined ? { ...data, piece } : data;
      this.publish(sessionId, { channel, data: enriched });
    }
  }

  /** Joins one live delta into the text the running step wrote so far; returns its piece number. */
  private recordPartial(sessionId: string, data: Record<string, any>): number {
    const stepId = typeof data["stepId"] === "string" ? (data["stepId"] as string) : "";
    const chunk = data["chunk"] as Record<string, any> | undefined;
    let partial = this.partials.get(sessionId);
    if (!partial || partial.stepId !== stepId) {
      const start = this.logOf(sessionId).find(
        (event) => event.type === "step/start" && event.payload?.["stepId"] === stepId
      );
      partial = { stepId, startSeq: start?.seq ?? 0, pieces: 0, blocks: [] };
      this.partials.set(sessionId, partial);
    }
    partial.pieces =
      typeof data["piece"] === "number" && Number.isFinite(data["piece"])
        ? (data["piece"] as number)
        : partial.pieces + 1;
    const type =
      chunk?.type === "text-delta" ? "text" : chunk?.type === "reasoning-delta" ? "reasoning" : undefined;
    if (type && typeof chunk?.text === "string" && chunk.text.length > 0) {
      const last = partial.blocks.at(-1);
      if (last && last.type === type) last.text += chunk.text;
      else partial.blocks.push({ type, text: chunk.text });
    }
    return partial.pieces;
  }

  /** Writes one piece to every open updates stream that follows the session. */
  private publish(sessionId: string, piece: unknown): void {
    const encoded = encodeUpdateId(sessionId);
    for (const cid of this.followers.get(sessionId) ?? []) {
      const response = this.streams.get(cid);
      if (!response || response.destroyed || response.writableEnded) continue;
      const tuple = [SESSION_UPDATES, "update", encoded, { data: piece }];
      response.write(`data: ${JSON.stringify(tuple)}\n\n`);
    }
  }

  /** Writes the "read the present state" update of each item of one open stream. */
  private publishInitial(cid: string): void {
    const response = this.streams.get(cid);
    if (!response || response.destroyed || response.writableEnded) return;
    for (const topic of this.topics.get(cid) ?? []) {
      const item = parseUpdateTopic(topic);
      if (!item || item.name !== SESSION_UPDATES) continue;
      const tuple = [SESSION_UPDATES, "update", item.id, {}];
      response.write(`data: ${JSON.stringify(tuple)}\n\n`);
    }
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const body = await readJson(request);
    this.requests.push({ method: request.method ?? "GET", path: url.pathname + url.search, body });

    const cid = headerOf(request, "x-correlation-id") ?? url.searchParams.get("cid") ?? "";

    if (request.method === "POST" && url.pathname === "/updates/subscribe") {
      const topics = Array.isArray((body as Record<string, unknown> | undefined)?.["topics"])
        ? ((body as Record<string, unknown>)["topics"] as unknown[]).map(String)
        : [];
      this.subscribe(cid, topics);
      respondJson(response, 200, { enabled: true, topics });
      this.publishInitial(cid);
      return;
    }

    if (request.method === "POST" && url.pathname === "/updates/unsubscribe") {
      this.leave(cid);
      respondJson(response, 200, { enabled: true });
      return;
    }

    if (request.method === "GET" && url.pathname === "/updates") {
      this.openUpdates(cid, response);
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
          status < 300 ? { sessionId, cancelled: true } : { message: "cancel failed" }
        );
        return;
      }

      if (request.method === "GET" && suffix === "/events") {
        const status = this.behavior.historyStatus ?? 200;
        respondJson(
          response,
          status,
          status === 200 ? this.logOf(sessionId) : { message: "history failed" }
        );
        return;
      }

      if (request.method === "GET" && suffix === "/history") {
        const status = this.behavior.historyPageStatus ?? this.behavior.historyStatus ?? 200;
        if (status !== 200) {
          respondJson(response, status, { message: "history failed" });
          return;
        }
        const raw = url.searchParams.get("after");
        const requested = raw !== null && raw !== "" ? Number(raw) : -1;
        const after = Number.isFinite(requested) ? requested : -1;
        const log = this.logOf(sessionId);
        const records = log.filter((event) => event.seq > after);
        const partial = this.partials.get(sessionId);
        const lastSeq = log.length ? log[log.length - 1]!.seq : -1;
        const answered =
          !!partial &&
          log.some((event) => event.type === "assistant/message" && event.payload?.["stepId"] === partial.stepId);
        const includePartial =
          partial &&
          !answered &&
          partial.startSeq <= lastSeq &&
          partial.blocks.some((block) => block.text.length > 0)
            ? partial
            : undefined;
        respondJson(response, 200, {
          sessionId,
          records,
          hasMore: false,
          cursor: records.length ? records[records.length - 1]!.seq : after,
          ...(includePartial ? { partial: includePartial } : {}),
        });
        this.read.add(sessionId);
        setImmediate(() => this.wake(sessionId));
        return;
      }

      if (request.method === "POST" && suffix === "/messages") {
        const status = this.behavior.messageStatus ?? 201;
        respondJson(
          response,
          status,
          status < 300 ? { accepted: true, messageId: "user-durable" } : { message: "message enqueue failed" }
        );
        if (status < 300) {
          const frames = this.behavior.frames ?? [];
          if (frames.length > 0) this.running.add(sessionId);
          void this.emit(sessionId, frames);
        }
        return;
      }

      if (request.method === "GET" && !suffix) {
        if (this.behavior.sessionExists === false) {
          respondJson(response, 404, { message: "session not found" });
          return;
        }
        respondJson(response, 200, {
          ...sessionRow(sessionId, "Fixture session"),
          running: this.running.has(sessionId),
          pendingMessages: [],
        });
        return;
      }
    }

    respondJson(response, 404, { message: `No fixture route for ${request.method} ${url.pathname}` });
  }

  /** Records the topics of one page and the sessions it follows. */
  private subscribe(cid: string, topics: string[]): void {
    this.topics.set(cid, topics);
    for (const topic of topics) {
      const item = parseUpdateTopic(topic);
      if (!item || item.name !== SESSION_UPDATES) continue;
      const sessionId = decodeURIComponent(item.id);
      const set = this.followers.get(sessionId) ?? new Set<string>();
      set.add(cid);
      this.followers.set(sessionId, set);
    }
    for (const sessionId of this.followers.keys()) this.wake(sessionId);
  }

  /** Takes one page out of every session it follows. */
  private leave(cid: string): void {
    this.topics.delete(cid);
    for (const [sessionId, set] of this.followers) {
      if (set.delete(cid) && set.size === 0) this.followers.delete(sessionId);
    }
  }

  private openUpdates(cid: string, response: ServerResponse): void {
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
    });
    response.flushHeaders?.();
    response.write(": connected\n\n");
    this.streams.set(cid, response);
    response.on("close", () => {
      if (this.streams.get(cid) === response) this.streams.delete(cid);
    });
    // The page reads its log once more after a (re)connection opens.
    for (const [sessionId, set] of this.followers) if (set.has(cid)) this.read.delete(sessionId);
    this.publishInitial(cid);
    for (const sessionId of this.followers.keys()) this.wake(sessionId);
  }
}

function headerOf(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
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
