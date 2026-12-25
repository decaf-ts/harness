/**
 * @module harness-core/ui/services/live.service.spec
 * @summary The live connection of the tab against a fake socket and a fake clock: the tries, the
 * probe, the order, the refusals, and the carrier the base class picks.
 */
import { DOCUMENT } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { LIVE_CODE, LIVE_LIMITS, type HarnessError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessLiveService, LIVE_TRANSPORT, type LiveHandle, type LiveSink } from "./live.service";
import { DcfHarnessLiveStream } from "./live-stream";
import { DcfHarnessNoticesStream } from "./notices-stream";
import { DcfHarnessNoticesService } from "./notices.service";

type Frame = Record<string, unknown>;

class FakeSocket {
  static all: FakeSocket[] = [];
  static get last(): FakeSocket {
    return FakeSocket.all[FakeSocket.all.length - 1];
  }
  readyState = 0;
  readonly sent: Frame[] = [];
  closed = false;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  onerror?: () => void;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(text: string): void {
    this.sent.push(JSON.parse(text) as Frame);
  }
  close(): void {
    this.closed = true;
    this.readyState = 2;
  }
  give(frame: Frame): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  accept(): this {
    this.readyState = 1;
    this.onopen?.();
    this.give({ t: "ready", v: 1 });
    return this;
  }
  cut(code = 1006): void {
    this.readyState = 3;
    this.onclose?.({ code });
  }
  opens(): Frame[] {
    return this.sent.filter(({ t }) => t === "open");
  }
}

class CountStream extends DcfHarnessLiveStream<{ from: number }, number> {
  protected readonly name = "count";
  readonly sse = vi.fn();
  protected openSse(params: { from: number }, sink: LiveSink<number>, signal: AbortSignal): void {
    this.sse(params, sink, signal);
  }
}

describe("DcfHarnessLiveService", () => {
  const view = new EventTarget();
  const tab = Object.assign(new EventTarget(), {
    visibilityState: "visible",
    baseURI: "https://harness.example/app/",
    defaultView: view,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.stubGlobal("WebSocket", FakeSocket);
    FakeSocket.all = [];
    tab.visibilityState = "visible";
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function setup(options: { base?: string; token?: string; transport?: "socket" } = { transport: "socket" }) {
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT, useValue: tab },
        { provide: HARNESS_UI_API_BASE, useValue: options.base ?? "http://127.0.0.1:3999" },
        ...(options.token ? [{ provide: HARNESS_UI_API_TOKEN, useValue: () => options.token }] : []),
        ...(options.transport ? [{ provide: LIVE_TRANSPORT, useValue: options.transport }] : []),
      ],
    });
    return TestBed.inject(DcfHarnessLiveService);
  }

  function sink() {
    const log: unknown[] = [];
    return {
      log,
      opened: (again: boolean, seq?: number) => log.push(["opened", again, seq]),
      item: (data: unknown) => log.push(data),
      ended: (error?: HarnessError) => log.push(["ended", error?.code]),
    };
  }

  function turn(visibilityState: string): void {
    tab.visibilityState = visibilityState;
    tab.dispatchEvent(new Event("visibilitychange"));
  }

  it("carries every stream on one socket, whose address follows the API", async () => {
    const live = setup({ transport: "socket", base: "" });
    const first = sink();
    const handle = live.open("a", { x: 1 }, first);
    live.open("b", undefined, sink());
    expect(FakeSocket.all.map(({ url }) => url)).toEqual(["wss://harness.example/live"]);
    const socket = FakeSocket.last.accept();
    expect(socket.sent).toEqual([
      { t: "hello", v: 1 },
      { t: "open", id: 1, name: "a", params: { x: 1 } },
      { t: "open", id: 2, name: "b" },
    ]);
    socket.give({ t: "opened", id: 1 });
    await handle.ready;
    socket.give({ t: "item", id: 1, data: "hi" });
    expect(first.log).toEqual([["opened", false, undefined], "hi"]);
    handle.close();
    expect(socket.sent.at(-1)).toEqual({ t: "cancel", id: 1 });
    socket.give({ t: "item", id: 1, data: "late" });
    expect(first.log).toHaveLength(2);
  });

  it("sends the token only in hello", () => {
    setup({ transport: "socket", token: "s3cret-token" }).open("a", {}, sink());
    const socket = FakeSocket.last.accept();
    expect(socket.url).toBe("ws://127.0.0.1:3999/live");
    expect(socket.sent[0]).toEqual({ t: "hello", v: 1, token: "s3cret-token" });
    expect(JSON.stringify(socket.sent.slice(1))).not.toContain("s3cret-token");
  });

  it("tries again after 0.5 s, doubling to at most 10 s, without a last try", () => {
    setup().open("a", {}, sink());
    const waits = [500, 1000, 2000, 4000, 8000, ...Array<number>(20).fill(10_000)];
    for (const wait of waits) {
      const before = FakeSocket.all.length;
      FakeSocket.last.cut();
      vi.advanceTimersByTime(wait - 1);
      expect(FakeSocket.all.length).toBe(before);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all.length).toBe(before + 1);
    }
    FakeSocket.last.accept().cut();
    // Up to a fifth earlier, so the tabs do not arrive together.
    vi.mocked(Math.random).mockReturnValue(0.999999);
    vi.advanceTimersByTime(500);
    const count = FakeSocket.all.length;
    FakeSocket.last.cut();
    vi.advanceTimersByTime(799);
    expect(FakeSocket.all.length).toBe(count);
    vi.advanceTimersByTime(2);
    expect(FakeSocket.all.length).toBe(count + 1);
  });

  it("does not wait for ever for an address that never answers", () => {
    setup().open("a", {}, sink());
    vi.advanceTimersByTime(LIVE_LIMITS.retryMaxMs + LIVE_LIMITS.retryMinMs);
    expect(FakeSocket.all).toHaveLength(2);
    expect(FakeSocket.all[0].closed).toBe(true);
  });

  it("asks with the last order and drops an order it already gave", () => {
    const seen = sink();
    setup().open("a", {}, seen);
    let socket = FakeSocket.last.accept();
    socket.give({ t: "opened", id: 1 });
    for (const seq of [11, 12, 12]) socket.give({ t: "item", id: 1, data: seq, seq });
    socket.cut();
    vi.advanceTimersByTime(500);
    socket = FakeSocket.last.accept();
    expect(socket.opens()).toEqual([{ t: "open", id: 2, name: "a", params: {}, after: 12 }]);
    socket.give({ t: "opened", id: 2 });
    for (const seq of [12, 13, 14]) socket.give({ t: "item", id: 2, data: seq, seq });
    expect(seen.log).toEqual([["opened", false, undefined], 11, 12, ["opened", true, undefined], 13, 14]);
  });

  it("keeps the socket when the network goes away", () => {
    setup().open("a", {}, sink());
    const socket = FakeSocket.last.accept();
    view.dispatchEvent(new Event("offline"));
    turn("hidden");
    vi.advanceTimersByTime(600_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(socket.closed).toBe(false);
    view.dispatchEvent(new Event("online"));
    expect(socket.sent.at(-1)).toEqual({ t: "probe" });
    socket.give({ t: "alive" });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it("connects again when the server does not answer the probe in 5 s", () => {
    setup().open("a", {}, sink());
    const socket = FakeSocket.last.accept();
    turn("hidden");
    turn("visible");
    expect(socket.sent.at(-1)).toEqual({ t: "probe" });
    vi.advanceTimersByTime(4_999);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(socket.closed).toBe(true);
    expect(FakeSocket.all).toHaveLength(2);
    // The late end of the old one changes nothing.
    FakeSocket.last.accept();
    socket.cut();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("showing the tab does not wait for the next try", () => {
    setup().open("a", {}, sink());
    for (let n = 0; n < 6; n++) {
      FakeSocket.last.cut();
      vi.advanceTimersByTime(10_000);
    }
    FakeSocket.last.cut();
    const count = FakeSocket.all.length;
    turn("visible");
    expect(FakeSocket.all).toHaveLength(count + 1);
  });

  it("stops trying when refused for good, until the tab is shown again or the user asks", async () => {
    const live = setup();
    for (const [code, again] of [
      [LIVE_CODE.token, () => turn("visible")],
      [LIVE_CODE.version, () => live.retry()],
    ] as const) {
      const seen = sink();
      const handle = live.open("a", {}, seen);
      const refusal = handle.ready.then(undefined, (error: HarnessError) => error.code);
      const socket = FakeSocket.last;
      socket.readyState = 1;
      socket.onopen?.();
      socket.cut(code);
      expect(await refusal).toBe(code);
      expect(seen.log).toEqual([["ended", code]]);
      const late = sink();
      const other = live.open("b", {}, late);
      await Promise.resolve();
      expect(late.log).toEqual([["ended", code]]);
      const count = FakeSocket.all.length;
      vi.advanceTimersByTime(600_000);
      view.dispatchEvent(new Event("online"));
      expect(FakeSocket.all).toHaveLength(count);
      again();
      expect(FakeSocket.all).toHaveLength(count + 1);
      expect(FakeSocket.last.accept().opens().map(({ name }) => name)).toEqual(["a", "b"]);
      FakeSocket.last.give({ t: "opened", id: Number(FakeSocket.last.opens()[0]["id"]) });
      expect(seen.log.at(-1)).toEqual(["opened", false, undefined]);
      handle.close();
      other.close();
      FakeSocket.last.cut();
      vi.advanceTimersByTime(20_000);
      expect(FakeSocket.all).toHaveLength(count + 1);
    }
  });

  it("opens again after a pause a stream that ended for reading slowly", () => {
    const seen = sink();
    setup().open("a", {}, seen);
    const socket = FakeSocket.last.accept();
    socket.give({ t: "opened", id: 1 });
    socket.give({ t: "error", id: 1, code: LIVE_CODE.slow, name: "LiveSlowError", message: "slow" });
    vi.advanceTimersByTime(499);
    expect(socket.opens()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(socket.opens()).toHaveLength(2);
    socket.give({ t: "opened", id: 2 });
    socket.give({ t: "error", id: 2, code: 404, name: "NotFoundError", message: "off" });
    expect(seen.log).toEqual([["opened", false, undefined], ["opened", true, undefined], ["ended", 404]]);
    vi.advanceTimersByTime(600_000);
    expect(socket.opens()).toHaveLength(2);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it("a sink that fails does not stop the others", () => {
    const later = vi.spyOn(globalThis, "queueMicrotask").mockImplementation(() => undefined);
    const live = setup();
    const seen = sink();
    live.open("a", {}, { item: () => { throw new Error("screen"); } });
    live.open("b", {}, seen);
    const socket = FakeSocket.last.accept();
    socket.give({ t: "item", id: 1, data: 1 });
    socket.give({ t: "item", id: 2, data: 2 });
    expect(seen.log).toEqual([2]);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('opens no WebSocket while the value is "sse"', async () => {
    const stream = new CountStream(setup({}));
    expect(TestBed.inject(LIVE_TRANSPORT)).toBe("sse");
    const seen = sink();
    const handle = stream.open({ from: 3 }, seen);
    const [params, carried, signal] = stream.sse.mock.calls[0] as [unknown, LiveSink<number>, AbortSignal];
    expect(params).toEqual({ from: 3 });
    carried.opened?.(false);
    await handle.ready;
    carried.item(4, {});
    expect(seen.log).toEqual([["opened", false, undefined], 4]);
    handle.close();
    expect(signal.aborted).toBe(true);
    turn("visible");
    expect(FakeSocket.all).toHaveLength(0);
  });

  it('carries the same class on the socket when the value is "socket"', () => {
    const stream = new CountStream(setup());
    stream.open({ from: 3 }, sink());
    expect(FakeSocket.last.accept().opens()).toEqual([{ t: "open", id: 1, name: "count", params: { from: 3 } }]);
    expect(stream.sse).not.toHaveBeenCalled();
  });

  it("restarts the probe wait whenever a frame arrives, and drops only after 5 s of silence", () => {
    setup().open("a", {}, sink());
    const socket = FakeSocket.last.accept();
    socket.give({ t: "opened", id: 1 });
    turn("hidden");
    turn("visible");
    expect(socket.sent.at(-1)).toEqual({ t: "probe" });
    vi.advanceTimersByTime(LIVE_LIMITS.probeMs - 1_000);
    socket.give({ t: "item", id: 1, data: 1 });
    vi.advanceTimersByTime(LIVE_LIMITS.probeMs - 1);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(socket.closed).toBe(true);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("grows the pause after 1013 when the stream never opened, and starts over after one that lasted", () => {
    setup().open("a", {}, sink());
    const socket = FakeSocket.last.accept();
    const slow = () =>
      socket.give({
        t: "error",
        id: (socket.opens().at(-1)! as { id: number }).id,
        code: LIVE_CODE.slow,
        name: "LiveSlowError",
        message: "slow",
      });
    slow();
    let opens = 1;
    for (const wait of [500, 1000, 2000, 4000]) {
      vi.advanceTimersByTime(wait - 1);
      expect(socket.opens()).toHaveLength(opens);
      vi.advanceTimersByTime(1);
      opens += 1;
      expect(socket.opens()).toHaveLength(opens);
      slow();
    }
    // An opening that opened and lasted starts again from the smallest wait.
    vi.advanceTimersByTime(10_000);
    const lasting = (socket.opens().at(-1)! as { id: number }).id;
    socket.give({ t: "opened", id: lasting });
    vi.advanceTimersByTime(LIVE_LIMITS.retryMaxMs + 1);
    socket.give({ t: "error", id: lasting, code: LIVE_CODE.slow, name: "LiveSlowError", message: "slow" });
    const before = socket.opens().length;
    vi.advanceTimersByTime(499);
    expect(socket.opens()).toHaveLength(before);
    vi.advanceTimersByTime(1);
    expect(socket.opens()).toHaveLength(before + 1);
  });

  it("refuses an open whose frame passes 64 KiB after open returns, and opens the others", async () => {
    const live = setup();
    const big = sink();
    const ok = sink();
    const holder: { handle?: LiveHandle } = {};
    let refusedInside: boolean | undefined;
    const screen: LiveSink<number> = {
      item: () => undefined,
      ended: (error) => {
        refusedInside = holder.handle === undefined;
        big.ended?.(error);
        holder.handle?.close();
      },
    };
    holder.handle = live.open("a", { big: "x".repeat(LIVE_LIMITS.frameBytes) }, screen);
    expect(refusedInside).toBeUndefined();
    expect(big.log).toEqual([]);
    const refusal = holder.handle.ready.then(
      () => undefined,
      (error: HarnessError) => error.code
    );
    const other = live.open("b", {}, ok);
    const socket = FakeSocket.last.accept();
    expect(socket.opens()).toEqual([{ t: "open", id: 2, name: "b", params: {} }]);
    await Promise.resolve();
    expect(refusedInside).toBe(false);
    expect(big.log).toEqual([["ended", 413]]);
    expect(await refusal).toBe(413);
    socket.give({ t: "opened", id: 2 });
    await other.ready;
    socket.give({ t: "item", id: 2, data: 1 });
    expect(ok.log).toEqual([["opened", false, undefined], 1]);
    expect(socket.closed).toBe(false);
  });

  it("a screen that opens again inside ended after a refusal does not loop", async () => {
    const live = setup();
    let ended = 0;
    const again: LiveSink<number> = {
      item: () => undefined,
      ended: () => {
        ended += 1;
        if (ended < 500) live.open("again", {}, again);
      },
    };
    live.open("a", {}, again);
    const socket = FakeSocket.last;
    socket.readyState = 1;
    socket.onopen?.();
    socket.cut(LIVE_CODE.token);
    for (let n = 0; n < 10; n++) await Promise.resolve();
    expect(ended).toBe(1);
  });

  it("a screen that opens again in ready.catch after a refusal does not loop", async () => {
    const live = setup();
    let turns = 0;
    const open = (): void => {
      turns += 1;
      if (turns === 500) return;
      live.open("again", {}, { item: () => undefined }).ready.catch(open);
    };
    open();
    const socket = FakeSocket.last;
    socket.readyState = 1;
    socket.onopen?.();
    socket.cut(LIVE_CODE.token);
    for (let n = 0; n < 10; n++) await Promise.resolve();
    expect(turns).toBe(2);
  });

  it("clears a pending reopening when the stream closes", () => {
    const seen = sink();
    const handle = setup().open("a", {}, seen);
    const socket = FakeSocket.last.accept();
    socket.give({ t: "error", id: 1, code: LIVE_CODE.slow, name: "LiveSlowError", message: "slow" });
    handle.close();
    vi.advanceTimersByTime(60_000);
    expect(socket.opens()).toHaveLength(1);
    expect(seen.log).toEqual([]);
  });

  it("closes its socket and streams when the tab is destroyed", async () => {
    const live = setup();
    const handle = live.open("a", {}, sink());
    const socket = FakeSocket.last.accept();
    const remaining = handle.ready.then(
      () => "open",
      (error: HarnessError) => error.code
    );
    TestBed.resetTestingModule();
    expect(socket.closed).toBe(true);
    expect(await Promise.race([remaining, Promise.resolve().then(() => "still open")])).toBe(499);
    turn("visible");
    view.dispatchEvent(new Event("online"));
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('notices on "sse" says opened before the first item, also when the stream is already open', () => {
    const connected = new Set<() => void>();
    const listeners = new Set<(notice: unknown) => void>();
    const notices = {
      start: vi.fn(),
      isStreamOpen: () => true,
      onConnected: (listener: () => void) => {
        connected.add(listener);
        return () => void connected.delete(listener);
      },
      onNotice: (listener: (notice: unknown) => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT, useValue: tab },
        { provide: HARNESS_UI_API_BASE, useValue: "http://127.0.0.1:3999" },
        { provide: DcfHarnessNoticesService, useValue: notices },
      ],
    });
    const seen = sink();
    TestBed.inject(DcfHarnessNoticesStream).open(undefined, seen);
    expect(seen.log).toEqual([["opened", false, undefined]]);
    for (const listener of listeners) listener({ type: "plugins" });
    expect(seen.log).toEqual([["opened", false, undefined], { type: "plugins" }]);
    for (const listener of connected) listener();
    expect(seen.log.at(-1)).toEqual(["opened", true, undefined]);
  });
});
