import {
  ReconnectingSseStream,
  cursorOfFrameId,
  parseSseChunk,
} from "../../../../../src/client/app/core/connection";

function frame(n: number): string {
  return `id: fixture:${n}\nevent: message\ndata: {"n":${n}}\n\n`;
}

function responseFromChunks(
  chunks: readonly string[],
  signal: AbortSignal,
  keepOpen: boolean,
): Response {
  const encoder = new TextEncoder();
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      if (!keepOpen) controller.close();
      signal.addEventListener(
        "abort",
        () => {
          try {
            controller.close();
          } catch {
            // already closed by the generation itself
          }
        },
        { once: true },
      );
    },
  });
  void streamController;
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

async function until(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("condition was not met before the timeout");
    }
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

describe("cursorOfFrameId", () => {
  it("parses `${sessionId}:${seq}` ids and plain sequence numbers", () => {
    expect(cursorOfFrameId("fixture:42")).toBe(42);
    expect(cursorOfFrameId("42")).toBe(42);
    expect(cursorOfFrameId("fixture:42:7")).toBe(7);
  });

  it("rejects non-numeric, non-safe, and malformed ids", () => {
    expect(cursorOfFrameId("fixture:abc")).toBeUndefined();
    expect(cursorOfFrameId("fixture:-1")).toBeUndefined();
    expect(cursorOfFrameId("fixture:1.5")).toBeUndefined();
    expect(cursorOfFrameId("")).toBeUndefined();
    expect(cursorOfFrameId("fixture:9007199254740993")).toBeUndefined();
  });
});

describe("parseSseChunk", () => {
  it("parses the event, id, and JSON data fields", () => {
    expect(parseSseChunk('id: fixture:1\nevent: turn/start\ndata: {"hello":"world"}')).toEqual({
      id: "fixture:1",
      channel: "turn/start",
      data: { hello: "world" },
    });
  });

  it("joins multi-line data and wraps non-object JSON", () => {
    expect(parseSseChunk('data: {"a":\ndata: 1}')).toEqual({
      channel: "message",
      data: { a: 1 },
    });
    expect(parseSseChunk("data: [1,2]")).toEqual({
      channel: "message",
      data: { value: [1, 2] },
    });
    expect(parseSseChunk("data: plain text")).toEqual({
      channel: "message",
      data: { value: "plain text" },
    });
  });

  it("ignores comments and blank lines and returns null without data", () => {
    expect(parseSseChunk(": keepalive\nevent: ping\n\n")).toBeNull();
    expect(parseSseChunk("event: ping\nid: fixture:9")).toBeNull();
  });
});

describe("ReconnectingSseStream", () => {
  it("reopens at the last cursor, delivers each generation once, and stops on stop()", async () => {
    const cursors: Array<number | undefined> = [];
    const connected: Array<number | undefined> = [];
    const frames: Array<{ id?: string; channel: string; data: Record<string, any> }> = [];
    const states: string[] = [];
    let generation = 0;

    const open = jest.fn(async ({ cursor, signal }: { cursor?: number; signal: AbortSignal }) => {
      cursors.push(cursor);
      generation += 1;
      if (generation === 1) {
        return responseFromChunks([frame(1), frame(2)], signal, false);
      }
      return responseFromChunks([frame(3)], signal, true);
    });

    const stream = new ReconnectingSseStream({
      open,
      onFrame: (received) => frames.push(received),
      onConnected: (cursor) => connected.push(cursor),
      onStateChange: (state) => states.push(state),
      recovery: {
        backoffBaseMs: 1,
        backoffFactor: 1,
        backoffMaxMs: 1,
        generationReadyWarnMs: 100,
        generationReadyTimeoutMs: 1000,
      },
    });

    stream.start();
    await until(() => frames.length >= 3);

    expect(cursors).toEqual([undefined, 2]);
    expect(connected).toEqual([undefined, 2]);
    expect(frames.map((entry) => entry.data.n)).toEqual([1, 2, 3]);
    expect(frames.map((entry) => entry.id)).toEqual([
      "fixture:1",
      "fixture:2",
      "fixture:3",
    ]);
    expect(stream.getCursor()).toBe(3);
    expect(states).toContain("connected");

    stream.stop();
    const delivered = frames.length;
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(frames.length).toBe(delivered);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("surfaces a rejected HTTP response as an error rather than delivering frames", async () => {
    const errors: unknown[] = [];
    const frames: unknown[] = [];
    let generation = 0;

    const stream = new ReconnectingSseStream({
      open: async ({ signal }) => {
        generation += 1;
        if (generation === 1) {
          return new Response("nope", { status: 503 });
        }
        return responseFromChunks([], signal, true);
      },
      onFrame: (received) => frames.push(received),
      onError: (error) => errors.push(error),
      recovery: {
        backoffBaseMs: 1,
        backoffFactor: 1,
        backoffMaxMs: 1,
        generationReadyWarnMs: 100,
        generationReadyTimeoutMs: 1000,
      },
    });

    stream.start();
    await until(() => errors.length >= 1);
    expect(frames).toEqual([]);
    expect(String((errors[0] as Error).message)).toContain("503");
    stream.stop();
  });
});
