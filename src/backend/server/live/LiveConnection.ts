import type { Duplex } from "node:stream";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import type { Logger } from "@decaf-ts/logging";
import { LoggedEnvironment } from "@decaf-ts/logging";
import type { RawData, WebSocket } from "ws";
import type { LiveService } from "../../core/live/LiveService";
import {
  LIVE_CODE,
  LIVE_VERSION,
  parseLiveClientFrame,
  type LiveClientFrame,
  type LiveItemMeta,
  type LiveLimits,
  type LiveLinkLike,
  type LiveServerFrame,
  type LiveStreamLike,
} from "../../../shared/live";
import { deviceMayOpenLiveStream } from "../../../shared/remote/device-routes";
import { ComputerOnlyError } from "../../../shared/errors";

/** Answers without a stream that may wait for a page that only asks and never reads. */
const MAX_WAITING_ANSWERS = 1024;

/** Longest stream name repeated in a refusal or a log line. */
const MAX_NAME_SHOWN = 64;

/** The name as it may be quoted back: a refusal must not carry the 64 KiB the page asked for. */
function shownName(name: string): string {
  return name.length > MAX_NAME_SHOWN ? `${name.slice(0, MAX_NAME_SHOWN)}…` : name;
}

/** What {@link LiveConnection} needs from the door. */
export interface LiveConnectionOptions {
  readonly socket: WebSocket;
  /** Carrier of the socket, asked whether bytes still leave. */
  readonly carrier?: Duplex;
  readonly localPort?: number;
  readonly live: LiveService;
  /** Whether the token of `hello` is accepted. */
  readonly accepts: (token: string | undefined) => boolean;
  /** The admitted remote visitor of the request, when it came through the remote entry. */
  readonly visitor?: RemoteVisitor;
  readonly limits: LiveLimits;
  /** Trailing contextual arguments given to every stream. */
  readonly args: readonly unknown[];
  readonly log: Logger;
  readonly onClose: (connection: LiveConnection) => void;
}

/** What went wrong, in the words the page receives; the rule of the exception filter of REST. */
function failureOf(error: unknown): { code: number; name: string; message: string } {
  const { code, status, message } = (error ?? {}) as Record<string, unknown>;
  const known = [code, status].find(
    (value): value is number => Number.isInteger(value) && (value as number) >= 400 && (value as number) <= 599
  );
  const text = typeof message === "string" ? message.replace(/^(?:\[[^\]]*\]\[\d+\]\s*)+/, "") : "";
  return {
    code: known ?? 500,
    name: (error as object | undefined)?.constructor?.name || "Error",
    message: LoggedEnvironment.env === "production" || !text ? "The stream was refused" : text,
  };
}

/** One stream a page opened, with its own queue. */
class OpenStream implements LiveLinkLike {
  readonly localPort?: number;
  closed = false;
  private started = false;
  private behind = false;
  private queued = 0;
  private readonly queue: Array<{ text: string; bytes: number }> = [];
  private readonly closers = new Set<() => void>();
  private readonly drains = new Set<() => void>();

  constructor(
    private readonly owner: LiveConnection,
    readonly id: number,
    readonly source: LiveStreamLike,
    readonly after?: number
  ) {
    this.localPort = owner.localPort;
  }

  get waiting(): boolean {
    return this.queue.length > 0;
  }

  opened(seq?: number): void {
    if (this.closed || this.started) return;
    this.started = true;
    this.push({ t: "opened", id: this.id, ...(seq !== undefined ? { seq } : {}) });
  }

  send(data: unknown, meta?: LiveItemMeta): boolean {
    if (this.closed) return false;
    if (!this.owner.allowsStream(this.source.name)) {
      this.fail(new ComputerOnlyError("This live stream is not open to a remote device"));
      return false;
    }
    this.opened();
    try {
      this.push({ t: "item", id: this.id, data, event: meta?.event, seq: meta?.seq });
    } catch (error) {
      this.fail(error);
      return false;
    }
    if (this.queued > this.owner.limits.queueBytes) {
      this.destroy();
      return false;
    }
    this.behind ||= this.queued >= this.owner.limits.behindBytes;
    return !this.behind;
  }

  onDrain(listener: () => void): () => void {
    this.drains.add(listener);
    return () => void this.drains.delete(listener);
  }

  watchStall(ms: number, listener: () => void): () => void {
    let last = this.owner.progress();
    const timer = setInterval(() => {
      const now = this.owner.progress();
      if (this.closed) return clearInterval(timer);
      if (now !== last) {
        last = now;
        return;
      }
      clearInterval(timer);
      listener();
    }, ms);
    timer.unref();
    return () => clearInterval(timer);
  }

  onClose(listener: () => void): void {
    if (this.closed) this.owner.run(listener);
    else this.closers.add(listener);
  }

  onPageGone(listener: () => void): void {
    this.owner.onGone(listener);
  }

  end(): void {
    this.close({ t: "end", id: this.id }, true);
  }

  destroy(): void {
    this.close({
      t: "error",
      id: this.id,
      code: LIVE_CODE.slow,
      name: "LiveSlowError",
      message: "The stream was dropped because the page is not up to date with it",
    });
  }

  /** Ends the stream with the reason; what is queued is lost. */
  fail(error: unknown): void {
    this.close({ t: "error", id: this.id, ...failureOf(error) });
  }

  /** The page left, or its socket ended: nothing more is sent. */
  cancel(): void {
    this.clear();
    this.close();
    this.owner.forget(this);
  }

  /** The next frame of the queue; the last one of a closed stream also frees its id. */
  take(): string {
    const { text, bytes } = this.queue.shift()!;
    this.queued -= bytes;
    if (this.closed && !this.waiting) this.owner.forget(this);
    return text;
  }

  /** Tells the source that the page caught up, below half of the mark so it does not flap. */
  settle(): void {
    if (!this.behind || this.closed || this.queued > this.owner.limits.behindBytes / 2) return;
    this.behind = false;
    for (const listener of [...this.drains]) this.owner.run(listener);
  }

  private close(last?: LiveServerFrame, keep = false): void {
    if (this.closed) return;
    this.closed = true;
    if (!keep) this.clear();
    if (last) this.push(last);
    this.drains.clear();
    const closers = [...this.closers];
    this.closers.clear();
    for (const listener of closers) this.owner.run(listener);
  }

  private clear(): void {
    this.queue.length = 0;
    this.queued = 0;
  }

  private push(frame: LiveServerFrame): void {
    const text = JSON.stringify(frame);
    const bytes = Buffer.byteLength(text);
    this.queue.push({ text, bytes });
    this.queued += bytes;
    this.owner.ready(this);
  }
}

/**
 * @description One accepted socket: the live streams of one browser tab
 * @summary Waits for `hello`, opens streams by name and takes one frame of each stream in turn while
 * the socket holds little, so a flood of one never holds the others. A stream whose page does not
 * read ends alone; a frame that makes no sense ends the socket.
 * @class LiveConnection
 * @category Server
 */
export class LiveConnection {
  readonly limits: LiveLimits;
  readonly localPort?: number;
  private readonly socket: WebSocket;
  private readonly streams = new Map<number, OpenStream>();
  /** Streams with something to send, in the order of their turns. */
  private readonly turns = new Set<OpenStream>();
  private readonly answers: string[] = [];
  private readonly gone = new Set<() => void>();
  private readonly offRemoved: () => void;
  private readonly helloTimer: ReturnType<typeof setTimeout>;
  private greeted = false;
  private ended = false;
  private pumping = false;
  private missed = 0;
  private written = 0;
  /** Bytes written since the page's last sign of life (a frame or a pong). */
  private bytesSinceLife = 0;
  /** Writes handed to the socket whose callback did not run yet. */
  private pendingWrites = 0;
  /** Last time the page gave a sign of life (a frame, a pong, or a write that had to wait). */
  private lifeAt: number;

  constructor(private readonly options: LiveConnectionOptions) {
    const { socket, limits, live } = options;
    this.socket = socket;
    this.limits = limits;
    this.lifeAt = Date.now();
    this.localPort = options.localPort;
    this.helloTimer = setTimeout(() => this.close(LIVE_CODE.badFrame, "hello did not arrive"), limits.helloMs);
    this.helloTimer.unref();
    this.offRemoved = live.onRemoved((source) => {
      for (const stream of [...this.streams.values()]) {
        if (stream.source === source) stream.fail(this.unknown(source.name));
      }
    });
    socket.on("message", (data, isBinary) => this.receive(data, isBinary));
    socket.on("pong", () => this.life());
    // A frame over the limit ends here; `ws` closes the socket itself.
    socket.on("error", (error) => options.log.debug(`Live socket failed: ${(error as { code?: string }).code ?? "error"}`));
    socket.on("close", () => this.finish());
  }

  /** Ends the socket, streams first. */
  close(code: number, reason: string): void {
    if (this.ended) return;
    this.finish();
    this.socket.close(code, reason);
  }

  /**
   * One heartbeat: a page that gave no sign of life since the last pings is gone, unless bytes
   * are still leaving the socket for it. A frame ahead of the ping holds its pong back until the
   * whole frame arrived, so a socket with writes still on their way gets {@link LiveLimits.sendingGraceMs}
   * since its last sign of life; once that passes it is let go, so a dead page is always ended in
   * bounded time, however small each write is.
   */
  beat(): void {
    if (this.missed >= this.limits.missedPings && !this.sending()) {
      this.finish();
      this.socket.terminate();
      return;
    }
    this.missed += 1;
    this.socket.ping();
  }

  /** Changes whenever bytes leave, also in the middle of a large frame. */
  progress(): string {
    const handle = (this.options.carrier as { _handle?: { writeQueueSize?: number } } | undefined)?._handle;
    return `${this.written}:${handle?.writeQueueSize ?? ""}`;
  }

  /** A stream has something to send. */
  ready(stream: OpenStream): void {
    if (this.ended) return;
    this.turns.add(stream);
    this.pump();
  }

  /** Frees the id of a stream. */
  forget(stream: OpenStream): void {
    this.turns.delete(stream);
    if (this.streams.get(stream.id) === stream) this.streams.delete(stream.id);
  }

  /** Calls the listener when the socket ended. */
  onGone(listener: () => void): void {
    if (this.ended) this.run(listener);
    // ponytail: kept until the socket ends, one per opening; a disposer in the link if a page ever opens thousands.
    else this.gone.add(listener);
  }

  /** Runs what a stream gave; its failure is not the failure of the others. */
  run(listener: () => void): void {
    try {
      listener();
    } catch (error) {
      this.options.log.warn(`A live stream listener failed: ${failureOf(error).name}`);
    }
  }

  /** Whether this connection may open or keep one live stream now. */
  allowsStream(name: string): boolean {
    return deviceMayOpenLiveStream(this.options.visitor, name);
  }

  private receive(data: RawData, isBinary: boolean): void {
    if (this.ended) return;
    this.life();
    // The text may carry the token: a frame that cannot be read is never quoted.
    const frame = isBinary ? undefined : parseLiveClientFrame(String(data));
    if (!frame || (frame.t === "hello") === this.greeted) {
      this.close(LIVE_CODE.badFrame, "bad frame");
      return;
    }
    switch (frame.t) {
      case "hello":
        return this.greet(frame);
      case "open":
        return void this.open(frame);
      case "cancel":
        return this.streams.get(frame.id)?.cancel();
      case "probe":
        return this.answer({ t: "alive" });
    }
  }

  private greet({ v, token }: Extract<LiveClientFrame, { t: "hello" }>): void {
    if (v !== LIVE_VERSION) return this.close(LIVE_CODE.version, "unknown version");
    if (!this.options.visitor && !this.options.accepts(token)) {
      return this.close(LIVE_CODE.token, "token refused");
    }
    clearTimeout(this.helloTimer);
    this.greeted = true;
    this.answer({ t: "ready", v: LIVE_VERSION });
  }

  private async open({ id, name, params, after }: Extract<LiveClientFrame, { t: "open" }>): Promise<void> {
    if (this.streams.has(id)) return this.close(LIVE_CODE.badFrame, "repeated stream id");
    if (this.streams.size >= this.limits.streams) {
      return this.answer({
        t: "error",
        id,
        code: 429,
        name: "LiveLimitError",
        message: `A page may hold ${this.limits.streams} live streams`,
      });
    }
    if (!this.allowsStream(name)) {
      return this.answer({
        t: "error",
        id,
        code: 403,
        name: "ComputerOnlyError",
        message: "This live stream is not open to a remote device",
      });
    }
    const source = this.options.live.find(name);
    if (!source) return this.answer({ t: "error", id, ...failureOf(this.unknown(name)) });
    const stream = new OpenStream(this, id, source, after);
    this.streams.set(id, stream);
    try {
      const checked = await source.params(params);
      if (stream.closed) return;
      const dispose = await source.connect(checked, stream, ...this.options.args);
      if (dispose) stream.onClose(dispose);
      stream.opened();
    } catch (error) {
      const failure = failureOf(error);
      this.options.log.debug(`Live stream "${shownName(name)}" refused: ${failure.name} ${failure.code}`);
      stream.fail(error);
    }
  }

  private unknown(name: string): NotFoundError {
    return new NotFoundError(`There is no live stream "${shownName(name)}"`);
  }

  private answer(frame: LiveServerFrame): void {
    this.answers.push(JSON.stringify(frame));
    this.pump();
    if (this.answers.length > MAX_WAITING_ANSWERS) this.close(LIVE_CODE.badFrame, "answers are not read");
  }

  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (!this.ended && this.socket.bufferedAmount < this.limits.socketBytes) {
        const answer = this.answers.shift();
        if (answer !== undefined) {
          this.write(answer);
          continue;
        }
        const [stream] = this.turns;
        if (!stream) return;
        this.turns.delete(stream);
        const text = stream.take();
        if (stream.waiting) this.turns.add(stream);
        this.write(text);
        stream.settle();
      }
    } finally {
      this.pumping = false;
    }
  }

  private write(text: string): void {
    let waited = false;
    this.bytesSinceLife += Buffer.byteLength(text);
    this.pendingWrites += 1;
    this.socket.send(text, (error) => {
      this.pendingWrites -= 1;
      if (error) return;
      // A write that had to wait and finished shows that the page reads.
      if (waited) this.missed = 0;
      this.written += 1;
      this.pump();
    });
    waited = this.socket.bufferedAmount > 0;
  }

  /** The page said something: it is alive and owes no answer about bytes already sent. */
  private life(): void {
    this.missed = 0;
    this.bytesSinceLife = 0;
    this.lifeAt = Date.now();
  }

  /** Whether bytes were written since the page's last sign of life, within the grace from that sign. */
  private sending(): boolean {
    const streaming = this.pendingWrites > 0 || this.bytesSinceLife > 0;
    return streaming && Date.now() - this.lifeAt < this.limits.sendingGraceMs;
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    clearTimeout(this.helloTimer);
    this.offRemoved();
    for (const stream of [...this.streams.values()]) stream.cancel();
    const gone = [...this.gone];
    this.gone.clear();
    for (const listener of gone) this.run(listener);
    this.options.onClose(this);
  }
}
