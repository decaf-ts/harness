import "reflect-metadata";
import { EventEmitter } from "node:events";
import { Logging } from "@decaf-ts/logging";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LiveService } from "../../../src/backend/core/live/LiveService";
import { LiveConnection } from "../../../src/backend/server/live/LiveConnection";
import { LIVE_LIMITS, type LiveLinkLike, type LiveServerFrame } from "../../../src/shared/live";

/** A socket that keeps what it is given until the test lets it leave. */
class SlowSocket extends EventEmitter {
  bufferedAmount = 0;
  readonly frames: LiveServerFrame[] = [];
  readonly pending: Array<{ bytes: number; done: (error?: Error) => void }> = [];
  closed?: number;
  held = true;
  send(text: string, done: (error?: Error) => void): void {
    this.frames.push(JSON.parse(text) as LiveServerFrame);
    if (!this.held) return done();
    this.bufferedAmount += text.length;
    this.pending.push({ bytes: text.length, done });
  }
  /** One frame leaves. */
  leave(): void {
    const { bytes, done } = this.pending.shift()!;
    this.bufferedAmount -= bytes;
    done();
  }
  close(code: number): void {
    this.closed = code;
  }
  ping = vi.fn();
  terminate = vi.fn();
  page(frame: unknown): void {
    this.emit("message", Buffer.from(JSON.stringify(frame)), false);
  }
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("one connection, many streams", () => {
  let live: LiveService;
  let socket: SlowSocket;
  let connection: LiveConnection;
  const links = new Map<string, LiveLinkLike>();

  beforeEach(async () => {
    live = new LiveService();
    links.clear();
    socket = new SlowSocket();
    socket.held = false;
    connection = new LiveConnection({
      socket: socket as never,
      live,
      accepts: () => true,
      limits: LIVE_LIMITS,
      args: ["context"],
      log: Logging.for("test"),
      onClose: () => undefined,
    });
    for (const name of ["terminal", "notices", "third"]) {
      live.register({
        name,
        params: (raw) => raw,
        connect: (_params, link) => void links.set(name, link),
      });
    }
    socket.page({ t: "hello", v: 1 });
    socket.page({ t: "open", id: 1, name: "terminal", params: {} });
    socket.page({ t: "open", id: 2, name: "notices", params: {} });
    await settled();
    socket.held = true;
    socket.frames.length = 0;
  });

  const items = () =>
    socket.frames.filter((frame) => frame.t === "item").map((frame) => [(frame as { id: number }).id, (frame as { data: unknown }).data]);

  it("sends at most one terminal frame before a notice", () => {
    const terminal = links.get("terminal")!;
    const chunk = "x".repeat(LIVE_LIMITS.socketBytes);
    for (let n = 0; n < 20; n++) terminal.send(chunk);
    expect(items()).toHaveLength(1);
    links.get("notices")!.send("notice");
    const before = items().length;
    for (let n = 0; n < 4; n++) socket.leave();
    const after = items().slice(before);
    expect(after.findIndex(([id]) => id === 2)).toBeLessThanOrEqual(1);
    expect(after[1]).toEqual([2, "notice"]);
  });

  it("keeps the order of one stream", () => {
    const terminal = links.get("terminal")!;
    for (let n = 0; n < 50; n++) terminal.send(String(n).padEnd(9_000, "."));
    while (socket.pending.length) socket.leave();
    expect(items().map(([, data]) => parseInt(String(data), 10))).toEqual([...Array(50).keys()]);
  });

  it("tells the source it is behind at 256 KiB and when it drained", () => {
    const terminal = links.get("terminal")!;
    const drained = vi.fn();
    const stop = terminal.onDrain(drained);
    const chunk = "x".repeat(LIVE_LIMITS.socketBytes);
    const answers: boolean[] = [];
    while (answers.at(-1) !== false) answers.push(terminal.send(chunk));
    // One on the socket, then four of 64 KiB and their envelope in the queue.
    expect(answers).toEqual([true, true, true, true, false]);
    socket.leave();
    expect(drained).not.toHaveBeenCalled();
    socket.leave();
    socket.leave();
    expect(drained).toHaveBeenCalledTimes(1);
    expect(terminal.send("more")).toBe(true);
    stop();
  });

  it("ends alone the stream whose queue passes 8 MiB", async () => {
    const terminal = links.get("terminal")!;
    const closed = vi.fn();
    terminal.onClose(closed);
    const chunk = "x".repeat(1024 * 1024);
    let sent = 0;
    while (!closed.mock.calls.length && sent < 20) {
      terminal.send(chunk);
      sent += 1;
    }
    expect(sent).toBe(9);
    expect(terminal.send("late")).toBe(false);
    links.get("notices")!.send("still here");
    while (socket.pending.length) socket.leave();
    expect(socket.frames.slice(1)).toEqual([
      expect.objectContaining({ t: "error", id: 1, code: 1013 }),
      { t: "item", id: 2, data: "still here" },
    ]);
    expect(socket.closed).toBeUndefined();
    // The id is free again.
    socket.held = false;
    socket.page({ t: "open", id: 1, name: "terminal", params: {} });
    await settled();
    expect(socket.frames.at(-1)).toEqual({ t: "opened", id: 1 });
  });

  it("destroy drops the queue of the stream and end sends it first", () => {
    const chunk = "x".repeat(LIVE_LIMITS.socketBytes);
    links.get("terminal")!.send(chunk);
    links.get("terminal")!.send("lost");
    links.get("notices")!.send("kept");
    links.get("terminal")!.destroy();
    links.get("notices")!.end();
    while (socket.pending.length) socket.leave();
    expect(socket.frames.slice(1).map((frame) => [frame.t, (frame as { id: number }).id])).toEqual(
      expect.arrayContaining([["error", 1], ["item", 2], ["end", 2]])
    );
    expect(JSON.stringify(socket.frames)).not.toContain("lost");
  });

  it("a page that cancels gets nothing more, also of a source still connecting", async () => {
    let connect!: (dispose: () => void) => void;
    live.register({
      name: "late",
      params: () => undefined,
      connect: () => new Promise<() => void>((resolve) => (connect = resolve)),
    });
    socket.page({ t: "open", id: 5, name: "late" });
    await settled();
    socket.page({ t: "cancel", id: 5 });
    const dispose = vi.fn();
    connect(dispose);
    await settled();
    expect(dispose).toHaveBeenCalledTimes(1);
    links.get("terminal")!.send("x".repeat(LIVE_LIMITS.socketBytes));
    links.get("terminal")!.send("queued");
    socket.page({ t: "cancel", id: 1 });
    while (socket.pending.length) socket.leave();
    expect(JSON.stringify(socket.frames)).not.toContain("queued");
    expect(socket.frames.some((frame) => "id" in frame && frame.id === 5)).toBe(false);
  });

  it("opened goes before the first item, and the refusal of a stream says why", async () => {
    socket.held = false;
    live.register({
      name: "eager",
      params: (raw) => {
        if (!raw) throw Object.assign(new Error("a client is required"), { code: 400 });
        return raw;
      },
      connect: (_params, link, ...args) => void link.send(args),
    });
    socket.page({ t: "open", id: 6, name: "eager", params: {} });
    socket.page({ t: "open", id: 7, name: "eager" });
    await settled();
    expect(socket.frames.filter((frame) => "id" in frame && frame.id === 6)).toEqual([
      { t: "opened", id: 6 },
      { t: "item", id: 6, data: ["context"] },
    ]);
    expect(socket.frames.filter((frame) => "id" in frame && frame.id === 7)).toEqual([
      { t: "error", id: 7, code: 400, name: "Error", message: "a client is required" },
    ]);
  });

  it("tells the streams and the page apart when the socket ends", () => {
    const calls: string[] = [];
    links.get("terminal")!.onClose(() => calls.push("stream"));
    links.get("terminal")!.onPageGone(() => calls.push("page"));
    links.get("notices")!.onPageGone(() => calls.push("page of notices"));
    links.get("terminal")!.destroy();
    expect(calls).toEqual(["stream"]);
    socket.emit("close");
    expect(calls).toEqual(["stream", "page", "page of notices"]);
  });

  it("a write that waited and finished counts as a sign of life", () => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      socket.emit("pong");
      links.get("terminal")!.send("x".repeat(LIVE_LIMITS.socketBytes));
      connection.beat();
      connection.beat();
      socket.leave();
      now += LIVE_LIMITS.sendingGraceMs;
      connection.beat();
      connection.beat();
      expect(socket.terminate).not.toHaveBeenCalled();
      connection.beat();
      expect(socket.terminate).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });

  it("ignores frames after the stream and the socket ended", async () => {
    const terminal = links.get("terminal")!;
    terminal.send("kept");
    terminal.end();
    expect(terminal.send("after the end")).toBe(false);
    terminal.opened();
    while (socket.pending.length) socket.leave();
    expect(socket.frames.filter((frame) => frame.t === "item").map((frame) => (frame as { data: unknown }).data)).toEqual([
      "kept",
    ]);
    expect(socket.frames.filter((frame) => frame.t === "end")).toEqual([{ t: "end", id: 1 }]);
    expect(JSON.stringify(socket.frames)).not.toContain("after the end");
    const lateParams = vi.fn(() => ({}));
    const lateConnect = vi.fn();
    live.register({ name: "after", params: lateParams, connect: lateConnect });
    connection.close(1000, "done");
    socket.page({ t: "probe" });
    socket.page({ t: "open", id: 9, name: "after" });
    await settled();
    expect(lateParams).not.toHaveBeenCalled();
    expect(lateConnect).not.toHaveBeenCalled();
    expect(socket.frames.some((frame) => frame.t === "alive")).toBe(false);
  });

  it("cancels a stream while its parameters are still being checked", async () => {
    let release!: (value: string) => void;
    const connect = vi.fn();
    live.register({
      name: "checking",
      params: () => new Promise<string>((resolve) => (release = resolve)),
      connect,
    });
    socket.page({ t: "open", id: 5, name: "checking" });
    await settled();
    socket.page({ t: "cancel", id: 5 });
    release("ok");
    await settled();
    expect(connect).not.toHaveBeenCalled();
    expect(socket.frames.some((frame) => "id" in frame && frame.id === 5)).toBe(false);
  });

  it("keeps a socket whose bytes are still leaving, and lets it go after the grace", () => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      socket.emit("pong");
      links.get("terminal")!.send("x".repeat(1024));
      socket.leave();
      for (let n = 0; n < 6; n++) {
        now += LIVE_LIMITS.heartbeatMs;
        connection.beat();
      }
      expect(socket.terminate).not.toHaveBeenCalled();
      expect(socket.ping).toHaveBeenCalledTimes(6);
      now += LIVE_LIMITS.sendingGraceMs;
      connection.beat();
      expect(socket.terminate).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });

  it("does not renew the grace with a small write", () => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      socket.held = false;
      socket.emit("pong");
      const from = now;
      let nextBeat = now + LIVE_LIMITS.heartbeatMs;
      for (let step = 0; step < 500 && !socket.terminate.mock.calls.length; step++) {
        now += 300;
        links.get("notices")!.send("n");
        while (now >= nextBeat) {
          connection.beat();
          nextBeat += LIVE_LIMITS.heartbeatMs;
        }
      }
      expect(socket.terminate).toHaveBeenCalledTimes(1);
      expect(now - from).toBeGreaterThanOrEqual(LIVE_LIMITS.sendingGraceMs);
      expect(now - from).toBeLessThan(LIVE_LIMITS.sendingGraceMs + LIVE_LIMITS.heartbeatMs + 1);
    } finally {
      clock.mockRestore();
    }
  });

  it("a pong clears the bytes written since the last sign of life", () => {
    const now = 1_000_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      socket.emit("pong");
      links.get("terminal")!.send("x".repeat(1024));
      socket.leave();
      socket.emit("pong");
      connection.beat();
      connection.beat();
      expect(socket.terminate).not.toHaveBeenCalled();
      connection.beat();
      expect(socket.terminate).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });

  it("gives a socket whose writes are still waiting the same longer limit", () => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      socket.emit("pong");
      links.get("terminal")!.send("x".repeat(LIVE_LIMITS.socketBytes));
      for (let n = 0; n < 6; n++) {
        now += LIVE_LIMITS.heartbeatMs;
        connection.beat();
      }
      expect(socket.terminate).not.toHaveBeenCalled();
      now += LIVE_LIMITS.sendingGraceMs;
      connection.beat();
      expect(socket.terminate).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });

  it("cuts the stream name it repeats in a refusal", async () => {
    socket.held = false;
    const name = "n".repeat(60_000);
    socket.page({ t: "open", id: 8, name });
    await settled();
    const refused = socket.frames.find((frame) => frame.t === "error") as { message: string } | undefined;
    expect(refused).toBeDefined();
    expect(refused!.message.length).toBeLessThan(256);
    expect(refused!.message).toContain("nnn");
  });

  it("a stalled stream is told once, and only when nothing leaves", async () => {
    const stalled = vi.fn();
    vi.useFakeTimers();
    try {
      const terminal = links.get("terminal")!;
      for (let n = 0; n < 3; n++) terminal.send("x".repeat(LIVE_LIMITS.socketBytes));
      terminal.watchStall(1000, stalled);
      vi.advanceTimersByTime(900);
      socket.leave();
      vi.advanceTimersByTime(200);
      expect(stalled).not.toHaveBeenCalled();
      vi.advanceTimersByTime(3000);
      expect(stalled).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
