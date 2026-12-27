/**
 * @module harness/tests/unit/server/remote/compression.test
 * @summary What the remote entry compresses: whole text, JSON and script answers of 1 KiB or
 * more; never a stream, a part, an image or a client that does not ask.
 */
import "reflect-metadata";
import { request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { HOST, call, openEntry, removeDirs, type Answer } from "./entry-support";

afterEach(removeDirs);

const GZIP = { "x-test-visitor": "yes", "accept-encoding": "br, gzip;q=0.8" };
const BIG_SCRIPT = `console.log(${JSON.stringify("x".repeat(4000))});`;

/** A JSON body of exactly `bytes` bytes. */
const json = (bytes: number): string => JSON.stringify({ v: "a".repeat(bytes - 8) });

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

/** One entry over one handler, closed after `run`. */
async function withEntry<T>(handler: Handler, run: (port: number) => Promise<T>): Promise<T> {
  const { handle } = await openEntry({
    app: { request: handler, upgrade: (_request, socket) => socket.destroy() },
    files: { "big.js": BIG_SCRIPT, "big.html": `<p>${"y".repeat(4000)}</p>` },
    sseCommentMs: 40,
  });
  try {
    return await run(handle.port);
  } finally {
    await handle.close();
  }
}

const answer =
  (body: string | Buffer, headers: Record<string, string>, status = 200): Handler =>
  (_request, response) => {
    response.statusCode = status;
    for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
    response.end(body);
  };

const JSON_TYPE = { "content-type": "application/json; charset=utf-8" };

function get(handler: Handler, headers: Record<string, string> = GZIP, method = "GET"): Promise<Answer> {
  return withEntry(handler, (port) => call(port, { path: "/api/x", headers, method }));
}

function expectPlain(result: Answer, body: string): void {
  expect(result.headers["content-encoding"]).toBeUndefined();
  expect(result.text).toBe(body);
}

/** The first piece of an open answer, without waiting for its end. */
function firstPiece(port: number): Promise<{ encoding?: string; text: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path: "/api/sse", headers: { host: HOST, ...GZIP } },
      (res) => {
        let text = "";
        res.on("data", (chunk) => {
          text += chunk.toString("utf8");
          if (!text.includes(": keep-alive")) return;
          resolve({ encoding: res.headers["content-encoding"], text });
          res.destroy();
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

describe("remote entry compression", () => {
  it("C41 compresses JSON of 1024 bytes and leaves 1023 bytes", async () => {
    const small = await get(answer(json(1023), JSON_TYPE));
    expectPlain(small, json(1023));
    expect(small.headers.vary).toBe("Accept-Encoding");

    const big = await get(answer(json(1024), { ...JSON_TYPE, etag: '"abc"', vary: "Origin" }));
    expect(big.headers["content-encoding"]).toBe("gzip");
    expect(big.headers.vary).toBe("Origin, Accept-Encoding");
    expect(big.headers.etag).toBe('W/"abc"');
    expect(big.headers["content-length"]).toBe(String(big.raw.length));
    expect(gunzipSync(big.raw).toString("utf8")).toBe(json(1024));
  });

  it("compresses the script of the page each time it is asked, and index.html", async () => {
    await withEntry(answer("", {}), async (port) => {
      for (let turn = 0; turn < 2; turn += 1) {
        const script = await call(port, { path: "/big.js", headers: GZIP });
        expect(script.headers["content-encoding"]).toBe("gzip");
        expect(gunzipSync(script.raw).toString("utf8")).toBe(BIG_SCRIPT);
      }
      const page = await call(port, { path: "/big.html", headers: GZIP });
      expect(gunzipSync(page.raw).toString("utf8")).toContain('location.origin + "/api"');
    });
  });

  it("sends an event stream at once, never compressed, with the comment of a silent one", async () => {
    const stream: Handler = (_request, response) => {
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write("data: one\n\n");
    };
    const piece = await withEntry(stream, firstPiece);
    expect(piece.encoding).toBeUndefined();
    expect(piece.text).toBe("data: one\n\n: keep-alive\n\n");

    const whole = `data: ${"z".repeat(2000)}\n\n`;
    expectPlain(await get(answer(whole, { "content-type": "text/event-stream" })), whole);
  });

  it("compresses a whole body announced by writeHead, and keeps one sent in pieces after it", async () => {
    const body = json(2000);
    const head = { ...JSON_TYPE, "content-length": String(body.length) };
    const whole = await get((_request, response) => {
      response.writeHead(200, head);
      response.end(body);
    });
    expect(whole.headers["content-encoding"]).toBe("gzip");
    expect(gunzipSync(whole.raw).toString("utf8")).toBe(body);

    const pieces = await get((_request, response) => {
      response.writeHead(201, head);
      response.write(body.slice(0, 1000));
      response.end(body.slice(1000));
    });
    expect(pieces.status).toBe(201);
    expectPlain(pieces, body);
  });

  it("passes a body sent in pieces as it is", async () => {
    const result = await get((_request, response) => {
      response.setHeader("content-type", "text/plain");
      response.write("a".repeat(2000));
      response.end("b".repeat(2000));
    });
    expectPlain(result, "a".repeat(2000) + "b".repeat(2000));
    expect(result.headers.vary).toBe("Accept-Encoding");
  });

  it.each<[string, number, Record<string, string>]>([
    ["a partial answer", 206, JSON_TYPE],
    ["a range", 200, { ...JSON_TYPE, "content-range": "bytes 0-1999/9000" }],
    ["an unchanged answer", 304, JSON_TYPE],
    ["an image", 200, { "content-type": "image/png" }],
    ["no-transform", 200, { ...JSON_TYPE, "cache-control": "private, No-Transform" }],
    ["an encoded body", 200, { ...JSON_TYPE, "content-encoding": "identity" }],
  ])("leaves %s as it is", async (_name, status, headers) => {
    const result = await get(answer(json(2000), headers, status));
    expect(result.headers["content-encoding"]).toBe(headers["content-encoding"]);
    // Node itself sends no body with a 304.
    expect(result.text).toBe(status === 304 ? "" : json(2000));
  });

  it("answers HEAD with the headers of the plain answer and no body", async () => {
    const result = await get(
      answer(json(2000), { ...JSON_TYPE, "content-length": "2000" }),
      GZIP,
      "HEAD"
    );
    expect(result.headers["content-encoding"]).toBeUndefined();
    expect(result.headers["content-length"]).toBe("2000");
    expect(result.headers.vary).toBe("Accept-Encoding");
    expect(result.raw.length).toBe(0);
  });

  it("does not compress for a client that does not ask", async () => {
    for (const accept of [undefined, "identity", "gzip;q=0", "gzip; q=0.0, *"]) {
      const headers: Record<string, string> = { "x-test-visitor": "yes" };
      if (accept !== undefined) headers["accept-encoding"] = accept;
      const result = await get(answer(json(2000), JSON_TYPE), headers);
      expectPlain(result, json(2000));
      expect(result.headers.vary).toBe("Accept-Encoding");
    }
  });

  it("leaves the sign-in routes alone", async () => {
    await withEntry(answer(json(2000), JSON_TYPE), async (port) => {
      const result = await call(port, { path: "/sign-in/other", headers: GZIP });
      expect(result.headers["content-encoding"]).toBeUndefined();
      expect(result.headers.vary).toBeUndefined();
    });
  });

  it("writes nothing for a client that left before the end and goes on answering", async () => {
    let left: ServerResponse | undefined;
    await withEntry(
      (request, response) => {
        response.setHeader("content-type", "application/json");
        if (request.url !== "/leave") return void response.end(json(2000));
        response.end(json(2000));
        response.destroy();
        left = response;
      },
      async (port) => {
        await expect(call(port, { path: "/api/leave", headers: GZIP })).rejects.toThrow();
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(left?.headersSent).toBe(false);
        const next = await call(port, { path: "/api/x", headers: GZIP });
        expect(next.headers["content-encoding"]).toBe("gzip");
      }
    );
  });
});
