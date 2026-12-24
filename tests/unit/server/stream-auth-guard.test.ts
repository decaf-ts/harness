import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createHostGuard,
  createStreamAuthGuard,
  isLoopbackAddress,
  tokensMatch,
} from "../../../src/backend/server/bootstrap";
import { describe, it, expect, vi, type Mock } from "vitest";

interface FakeResponse {
  statusCode: number;
  headers: Record<string, string | number>;
  body: string;
  ended: boolean;
  setHeader(name: string, value: string | number): void;
  end(body?: string): void;
}

function fakeResponse(): FakeResponse {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    ended: false,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body) {
      this.body = body ?? "";
      this.ended = true;
    },
  };
}

function fakeRequest(options: {
  url?: string;
  host?: string;
  authorization?: string;
  method?: string;
  remoteAddress?: string;
  localAddress?: string;
  localPort?: number;
}): IncomingMessage {
  return {
    url: options.url ?? "/",
    method: options.method ?? "GET",
    headers: {
      ...(options.host !== undefined ? { host: options.host } : {}),
      ...(options.authorization !== undefined
        ? { authorization: options.authorization }
        : {}),
    },
    socket: {
      localPort: options.localPort ?? 3080,
      remoteAddress: options.remoteAddress ?? "127.0.0.1",
      localAddress: options.localAddress ?? "127.0.0.1",
    },
  } as unknown as IncomingMessage;
}

function run(
  guard: (
    req: IncomingMessage,
    res: ServerResponse,
    next: (error?: unknown) => void
  ) => void,
  req: IncomingMessage
): { status: number; next: Mock; response: FakeResponse } {
  const response = fakeResponse();
  const next = vi.fn();
  guard(req, response as unknown as ServerResponse, next);
  return { status: response.statusCode, next, response };
}

describe("createStreamAuthGuard: non-loopback bind requires a token", () => {
  const guard = createStreamAuthGuard("0.0.0.0", "");

  it("rejects /events/stream with 401 when bound to a wildcard host without a token", () => {
    const result = run(guard, fakeRequest({ url: "/events/stream" }));
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("rejects /sse/events/stream with 401 when bound to a wildcard host without a token", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/sse/events/stream?sessionId=a" })
    );
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("passes non-stream REST routes through", () => {
    const result = run(guard, fakeRequest({ url: "/sessions" }));
    expect(result.status).toBe(200);
    expect(result.next).toHaveBeenCalledTimes(1);
  });
});

describe("createStreamAuthGuard: trusted loopback bind", () => {
  const guard = createStreamAuthGuard("127.0.0.1", "");

  it("passes an unauthenticated stream through on loopback", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/sse/events/stream?sessionId=a" })
    );
    expect(result.next).toHaveBeenCalledTimes(1);
    expect(result.response.ended).toBe(false);
  });
});

describe("createStreamAuthGuard: CORS preflight is not this guard's job", () => {
  it("treats OPTIONS like any other request; the CORS middleware runs first", () => {
    const guard = createStreamAuthGuard("127.0.0.1", "s3cret-token");
    const result = run(
      guard,
      fakeRequest({ url: "/sse/notices/stream", method: "OPTIONS" })
    );
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("rejects an unauthenticated GET on a stream path", () => {
    const guard = createStreamAuthGuard("127.0.0.1", "s3cret-token");
    const result = run(guard, fakeRequest({ url: "/sse/notices/stream" }));
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });
});

describe("createStreamAuthGuard: configured bearer token", () => {
  const guard = createStreamAuthGuard("127.0.0.1", "s3cret-token");

  it("rejects a missing bearer token with 401", () => {
    const result = run(guard, fakeRequest({ url: "/events/stream?sessionId=a" }));
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("rejects a wrong bearer token with 401", () => {
    const result = run(
      guard,
      fakeRequest({
        url: "/events/stream?sessionId=a",
        authorization: "Bearer wrong-token",
      })
    );
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("requires a sessionId on /events/stream with a valid bearer token", () => {
    const result = run(
      guard,
      fakeRequest({
        url: "/events/stream",
        authorization: "Bearer s3cret-token",
      })
    );
    expect(result.status).toBe(400);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("accepts a valid bearer token plus a sessionId", () => {
    const result = run(
      guard,
      fakeRequest({
        url: "/events/stream?sessionId=abc",
        authorization: "Bearer s3cret-token",
      })
    );
    expect(result.status).toBe(200);
    expect(result.next).toHaveBeenCalledTimes(1);
  });

  it("accepts the /sse/events/stream variant with a valid bearer token and sessionId", () => {
    const result = run(
      guard,
      fakeRequest({
        url: "/sse/events/stream?sessionId=abc",
        authorization: "bearer s3cret-token",
      })
    );
    expect(result.status).toBe(200);
    expect(result.next).toHaveBeenCalledTimes(1);
  });
});

describe("tokensMatch", () => {
  it("matches equal non-empty tokens", () => {
    expect(tokensMatch("abc", "abc")).toBe(true);
  });

  it("rejects unequal tokens", () => {
    expect(tokensMatch("abc", "abd")).toBe(false);
  });

  it("rejects tokens of different length", () => {
    expect(tokensMatch("abc", "abcd")).toBe(false);
  });

  it("rejects an empty provided or expected token", () => {
    expect(tokensMatch("", "abc")).toBe(false);
    expect(tokensMatch("abc", "")).toBe(false);
    expect(tokensMatch("", "")).toBe(false);
  });
});

describe("isLoopbackAddress", () => {
  it("recognizes loopback IPv4, IPv6, and mapped addresses", () => {
    expect(isLoopbackAddress("127.0.0.1")).toBe(true);
    expect(isLoopbackAddress("127.10.0.5")).toBe(true);
    expect(isLoopbackAddress("::1")).toBe(true);
    expect(isLoopbackAddress("::ffff:127.0.0.1")).toBe(true);
  });

  it("rejects non-loopback and missing addresses", () => {
    expect(isLoopbackAddress("10.0.0.5")).toBe(false);
    expect(isLoopbackAddress("192.168.1.20")).toBe(false);
    expect(isLoopbackAddress(undefined)).toBe(false);
  });
});

describe("createHostGuard: Host header is only as trusted as its source", () => {
  const guard = createHostGuard("harness.local");

  it("accepts a loopback Host header from a loopback peer", () => {
    const result = run(
      guard,
      fakeRequest({ host: "localhost:3080", remoteAddress: "127.0.0.1" })
    );
    expect(result.next).toHaveBeenCalledTimes(1);
  });

  it("rejects a loopback Host header from a non-loopback peer with 403", () => {
    const result = run(
      guard,
      fakeRequest({ host: "localhost:3080", remoteAddress: "10.0.0.5" })
    );
    expect(result.status).toBe(403);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("accepts the configured host", () => {
    const result = run(
      guard,
      fakeRequest({ host: "harness.local:3080", remoteAddress: "10.0.0.5" })
    );
    expect(result.next).toHaveBeenCalledTimes(1);
  });

  it("accepts the socket local address as a Host header", () => {
    const result = run(
      guard,
      fakeRequest({
        host: "192.168.1.20:3080",
        remoteAddress: "192.168.1.99",
        localAddress: "192.168.1.20",
      })
    );
    expect(result.next).toHaveBeenCalledTimes(1);
  });

  it("rejects a Host header with the wrong port with 403", () => {
    const result = run(
      guard,
      fakeRequest({ host: "localhost:9999", remoteAddress: "127.0.0.1" })
    );
    expect(result.status).toBe(403);
    expect(result.next).not.toHaveBeenCalled();
  });
});

const STREAM_PATH_VARIANTS = [
  "/events/stream",
  "/Events/Stream",
  "/EVENTS/STREAM",
  "/events/stream/",
  "/SSE/EVENTS/STREAM",
  "/sse/events/stream/",
];

function withSessionId(url: string): string {
  return url.includes("?") ? url : `${url}?sessionId=s1`;
}

describe("createStreamAuthGuard: F1.1 canonical stream paths", () => {
  describe("non-loopback bind with no token fails closed", () => {
    const guard = createStreamAuthGuard("0.0.0.0", "");

    it.each(STREAM_PATH_VARIANTS)("rejects %s with 401", (url) => {
      const result = run(guard, fakeRequest({ url }));
      expect(result.status).toBe(401);
      expect(result.next).not.toHaveBeenCalled();
    });
  });

  describe("non-loopback bind with a valid bearer token", () => {
    const guard = createStreamAuthGuard("0.0.0.0", "s3cret-token");

    it.each(STREAM_PATH_VARIANTS)(
      "requires sessionId on %s with 400",
      (url) => {
        const result = run(
          guard,
          fakeRequest({ url, authorization: "Bearer s3cret-token" })
        );
        expect(result.status).toBe(400);
        expect(result.next).not.toHaveBeenCalled();
      }
    );

    it.each(STREAM_PATH_VARIANTS)(
      "passes %s through with sessionId",
      (url) => {
        const result = run(
          guard,
          fakeRequest({
            url: withSessionId(url),
            authorization: "Bearer s3cret-token",
          })
        );
        expect(result.status).toBe(200);
        expect(result.next).toHaveBeenCalledTimes(1);
      }
    );
  });

  it("still streams case/slash variants on a loopback bind with a valid token", () => {
    const guard = createStreamAuthGuard("127.0.0.1", "s3cret-token");
    const result = run(
      guard,
      fakeRequest({
        url: "/Events/Stream?sessionId=s1",
        authorization: "Bearer s3cret-token",
      })
    );
    expect(result.status).toBe(200);
    expect(result.next).toHaveBeenCalledTimes(1);
  });

  it("never blocks a plain non-stream path even on a non-loopback bind without a token", () => {
    const guard = createStreamAuthGuard("0.0.0.0", "");
    const result = run(guard, fakeRequest({ url: "/plugins" }));
    expect(result.status).toBe(200);
    expect(result.next).toHaveBeenCalledTimes(1);
  });
});
