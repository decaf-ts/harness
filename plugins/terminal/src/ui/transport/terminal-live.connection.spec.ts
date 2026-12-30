import { afterEach, describe, expect, it, vi } from "vitest";
import { TerminalLiveConnection } from "./terminal-live.connection";
import type { TerminalPtyTransport } from "../../shared/contracts";
import type { TerminalStreamOptions } from "../../shared/live";

const listener = () => ({
  replay: vi.fn(),
  data: vi.fn(),
  exit: vi.fn(),
  reconnected: vi.fn(),
  inputFailed: vi.fn(),
});

describe("terminal live connection", () => {
  afterEach(() => vi.useRealTimers());

  it("C8 a terminal closed while the stream is awaited is not started", async () => {
    let ready: (() => void) | undefined;
    const attach = vi.fn();
    const connection = new TerminalLiveConnection({
      stream: (_client: string, options: TerminalStreamOptions) => {
        ready = () => options.onEvent({ type: "ready", client: "c" });
        return new Promise<void>(() => undefined);
      },
      attach,
      liveClose: vi.fn().mockResolvedValue(undefined),
    } as unknown as TerminalPtyTransport);
    const sent = connection.attach({ id: "t" });
    connection.close("t");
    ready?.();
    await expect(sent).rejects.toThrow();
    expect(attach).not.toHaveBeenCalled();
    connection.stop();
  });

  it("C4 input keeps its order", async () => {
    const sent: string[] = [];
    let finish: (() => void) | undefined;
    let fail = false;
    const connection = new TerminalLiveConnection({
      liveInput: (_client: string, _id: string, data: string) => {
        sent.push(data);
        if (fail) return Promise.reject(new Error("gone"));
        return new Promise<void>((resolve) => (finish = resolve));
      },
      stream: () => new Promise<void>(() => undefined),
    } as unknown as TerminalPtyTransport);
    const view = listener();
    connection.subscribe("t", view);
    for (const data of ["a", "b", "c"]) connection.input("t", data);
    expect(sent).toEqual(["a"]);
    finish?.();
    await vi.waitFor(() => expect(sent).toEqual(["a", "bc"]));
    finish?.();
    await Promise.resolve();
    fail = true;
    connection.input("t", "d");
    await vi.waitFor(() => expect(view.inputFailed).toHaveBeenCalled());
    connection.stop();
  });

  it("C12 the stream comes back", async () => {
    vi.useFakeTimers();
    const streams: Array<{ options: TerminalStreamOptions; end: () => void }> = [];
    const watch = vi.fn().mockResolvedValue(undefined);
    const connection = new TerminalLiveConnection({
      stream: (_client: string, options: TerminalStreamOptions) =>
        new Promise<void>((end) => streams.push({ options, end })),
      watch,
    } as unknown as TerminalPtyTransport);
    const view = listener();
    connection.watch({ sessionId: "s" });
    connection.subscribe("t", view);
    streams[0].options.onEvent({ type: "ready", client: "c" });
    expect(connection.state()).toBe("open");

    streams[0].end();
    await vi.advanceTimersByTimeAsync(1999);
    expect([streams.length, connection.state()]).toEqual([1, "reconnecting"]);
    await vi.advanceTimersByTimeAsync(1);
    streams[1].options.onEvent({ type: "ready", client: "c" });
    expect(view.reconnected).toHaveBeenCalledOnce();
    expect(watch).toHaveBeenCalledTimes(2);

    for (const at of [1, 2, 3]) {
      streams[at].options.onError?.(new Error("refused"));
      streams[at].end();
      await vi.advanceTimersByTimeAsync(2000);
    }
    expect([connection.state(), connection.error(), streams.length]).toEqual(["failed", "refused", 4]);
    connection.retry();
    expect(streams.length).toBe(5);
    connection.stop();
  });

  it("never sends a park before the attach of a view that left", async () => {
    const order: string[] = [];
    let options: TerminalStreamOptions | undefined;
    let answer: (() => void) | undefined;
    const connection = new TerminalLiveConnection({
      stream: (_client: string, stream: TerminalStreamOptions) => {
        options = stream;
        return new Promise<void>(() => undefined);
      },
      attach: () => {
        order.push("attach");
        return new Promise((resolve) => (answer = () => resolve({})));
      },
      livePark: async () => void order.push("park"),
      getSettings: async () => ({}),
    } as unknown as TerminalPtyTransport);

    // Left before the stream was open: nothing at all.
    connection.retain("a");
    void connection.attach({ id: "a" }).catch(() => undefined);
    connection.release("a");
    options?.onEvent({ type: "ready", client: "c" });
    await new Promise((resolve) => setTimeout(resolve));
    expect(order).toEqual([]);

    // Left while the request is in flight: park follows its answer.
    connection.retain("a");
    const attached = connection.attach({ id: "a" });
    await new Promise((resolve) => setTimeout(resolve));
    connection.release("a");
    expect(order).toEqual(["attach"]);
    answer?.();
    await attached;
    await vi.waitFor(() => expect(order).toEqual(["attach", "park"]));
    connection.stop();
  });

});
