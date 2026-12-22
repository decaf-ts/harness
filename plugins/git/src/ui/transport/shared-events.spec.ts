import { beforeEach, describe, expect, it, vi } from "vitest";

/** In-memory BroadcastChannel shared by every fake tab. */
class FakeChannel {
  static channels = new Map<string, FakeChannel[]>();
  readonly listeners: Array<(event: MessageEvent) => void> = [];
  closed = false;
  constructor(private readonly name: string) {
    const list = FakeChannel.channels.get(name) ?? [];
    list.push(this);
    FakeChannel.channels.set(name, list);
  }
  addEventListener(_type: string, listener: (event: MessageEvent) => void): void {
    this.listeners.push(listener);
  }
  postMessage(data: unknown): void {
    for (const other of FakeChannel.channels.get(this.name) ?? []) {
      if (other === this || other.closed) continue;
      for (const listener of other.listeners) listener({ data } as MessageEvent);
    }
  }
  close(): void {
    this.closed = true;
  }
}

/** Lock manager where only the first tab becomes the leader. */
function fakeLocks() {
  const held = new Set<string>();
  return {
    request: vi.fn(async (name: string, _options: unknown, callback: () => Promise<void>) => {
      if (held.has(name)) return new Promise<void>(() => undefined);
      held.add(name);
      return callback();
    }),
  };
}

describe("subscribeSharedEvents", () => {
  beforeEach(() => {
    FakeChannel.channels.clear();
    vi.resetModules();
  });

  it("C34 two tabs share one stream and both hear the change event", async () => {
    const open = vi.fn(
      (
        _url: string,
        _headers: Readonly<Record<string, string>>,
        _signal: AbortSignal,
        onEvent: (event: { name: string; data: string }) => void
      ) => {
        opened.push(onEvent);
      }
    );
    const opened: Array<(event: { name: string; data: string }) => void> = [];
    const locks = fakeLocks();
    const seams = { locks: locks as unknown as LockManager, broadcastChannel: FakeChannel as unknown as typeof BroadcastChannel, open };

    const tabA = await import("./shared-events");
    const heardA = vi.fn();
    const stopA = tabA.subscribeSharedEvents("http://x/git/events", "change", {}, heardA, seams);
    await Promise.resolve();
    expect(open).toHaveBeenCalledTimes(1);
    expect(locks.request).toHaveBeenCalledTimes(1);

    vi.resetModules();
    const tabB = await import("./shared-events");
    const heardB = vi.fn();
    const stopB = tabB.subscribeSharedEvents("http://x/git/events", "change", {}, heardB, seams);
    await Promise.resolve();
    expect(open).toHaveBeenCalledTimes(1);
    expect(locks.request).toHaveBeenCalledTimes(2);
    expect(opened).toHaveLength(1);

    opened[0]({ name: "ready", data: "{}" });
    expect(heardA).not.toHaveBeenCalled();
    expect(heardB).not.toHaveBeenCalled();

    opened[0]({ name: "change", data: "{}" });
    expect(heardA).toHaveBeenCalledTimes(1);
    expect(heardB).toHaveBeenCalledTimes(1);

    stopA();
    stopB();
  });

  it("opens its own stream when no cross-tab machinery exists", async () => {
    const onEvent: Array<(event: { name: string; data: string }) => void> = [];
    const open = vi.fn((_url: string, _h: unknown, _s: unknown, emit: (event: { name: string; data: string }) => void) => {
      onEvent.push(emit);
    });
    vi.resetModules();
    const tab = await import("./shared-events");
    const heard = vi.fn();
    const stop = tab.subscribeSharedEvents("http://x/git/events", "change", {}, heard, {
      locks: undefined,
      broadcastChannel: undefined,
      open,
    });
    expect(open).toHaveBeenCalledTimes(1);
    onEvent[0]({ name: "change", data: "{}" });
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it("connects again after the stream closes, with growing pauses, until the last listener leaves", async () => {
    vi.useFakeTimers();
    const closed = async () => new Response(new ReadableStream({ start: (stream) => stream.close() }));
    // The second try finds the server still down.
    const fetchSpy = vi.fn(closed).mockImplementationOnce(closed).mockRejectedValueOnce(new TypeError("refused"));
    vi.stubGlobal("fetch", fetchSpy);
    try {
      vi.resetModules();
      const tab = await import("./shared-events");
      const heard = vi.fn();
      const stop = tab.subscribeSharedEvents("http://x/git/events", "change", {}, heard, {
        locks: fakeLocks() as unknown as LockManager,
        broadcastChannel: FakeChannel as unknown as typeof BroadcastChannel,
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      // Nothing is read again while the server is down.
      expect(heard).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_999);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      // What changed while the stream was down is read once it is back.
      expect(heard).toHaveBeenCalledTimes(1);
      stop();
      await vi.advanceTimersByTimeAsync(120_000);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
