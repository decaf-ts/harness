import { afterEach, describe, expect, it, vi } from "vitest";
import { type IEventStreamEnd, readEventStream } from "./event-stream";

describe("event stream reader", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Reads one response and returns the events and the end. */
  async function read(response: Response): Promise<{ events: unknown[]; end: IEventStreamEnd }> {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response)
    );
    const events: unknown[] = [];
    const end = await readEventStream("/stream", {
      signal: new AbortController().signal,
      onOpen: () => events.push("open"),
      onEvent: (name, data) => events.push([name, data]),
    });
    return { events, end };
  }

  it("reads events that arrive in pieces, and skips the pings", async () => {
    const bytes = new TextEncoder().encode(
      ': ping\n\nevent: state\ndata: {"title":"Olá"}\n\nevent: bad\ndata: {\n\ndata: {"n":1}\r\n\r\n'
    );
    const pieces = Array.from({ length: Math.ceil(bytes.length / 7) }, (_piece, index) =>
      bytes.slice(index * 7, index * 7 + 7)
    );
    const body = new ReadableStream<Uint8Array>({
      start(controller): void {
        for (const piece of pieces) controller.enqueue(piece);
        controller.close();
      },
    });
    const { events, end } = await read(new Response(body));
    expect(events).toEqual(["open", ["state", { title: "Olá" }], ["message", { n: 1 }]]);
    expect(end).toEqual({});
  });

  it("tells the status of a refused request, and none when nobody answers", async () => {
    expect(await read(new Response("no", { status: 401 }))).toEqual({ events: [], end: { status: 401 } });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    const options = { signal: new AbortController().signal, onEvent: vi.fn() };
    expect(await readEventStream("/stream", options)).toEqual({});
  });
});
