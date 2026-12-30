import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRestAuthGuard } from "../../../src/backend/server/bootstrap";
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
      host: "127.0.0.1:3080",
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

const TOKEN = "s3cret-rest-token";

describe("createRestAuthGuard: configured bearer token", () => {
  const guard = createRestAuthGuard("127.0.0.1", TOKEN);

  it("rejects a previously unguarded REST route without a bearer with 401", () => {
    const result = run(guard, fakeRequest({ url: "/plugins" }));
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
    expect(result.response.body).toContain("bearer token");
  });

  it("rejects a wrong bearer token with 401", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/workspaces", authorization: "Bearer wrong-token" })
    );
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("rejects a non-bearer Authorization header with 401", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/plugins", authorization: TOKEN })
    );
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("passes a GET REST route with the matching bearer", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/plugins", authorization: `Bearer ${TOKEN}` })
    );
    expect(result.status).toBe(200);
    expect(result.next).toHaveBeenCalledTimes(1);
    expect(result.response.ended).toBe(false);
  });

  it("passes a mutating REST route with the matching bearer", () => {
    const result = run(
      guard,
      fakeRequest({
        url: "/workspaces",
        method: "POST",
        authorization: "bearer " + TOKEN,
      })
    );
    expect(result.next).toHaveBeenCalledTimes(1);
    expect(result.response.ended).toBe(false);
  });

  it("guards REST routes that carry a query string", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/plugins?revision=2" })
    );
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it("treats OPTIONS like any other request; the CORS middleware runs first", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/plugins", method: "OPTIONS" })
    );
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });
});

describe("createRestAuthGuard: dot segments cannot smuggle REST past the guard", () => {
  const guard = createRestAuthGuard("127.0.0.1", TOKEN);

  it.each([
    "/sse/../plugins",
    "/host/../workspaces",
    "/sse/./../plugins",
    "/sse/../workspaces/../plugins",
    "/host/../sse/../plugins",
  ])("treats %s as REST and rejects it without a bearer", (url) => {
    const result = run(guard, fakeRequest({ url }));
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it.each(["/sse/../plugins", "/host/../workspaces"])(
    "treats %s as REST and passes it with a bearer without a sessionId",
    (url) => {
      const result = run(
        guard,
        fakeRequest({ url, authorization: `Bearer ${TOKEN}` })
      );
      expect(result.status).toBe(200);
      expect(result.next).toHaveBeenCalledTimes(1);
    }
  );

  it("keeps a dot-segmented real stream on the stream surface (skipped by the REST guard)", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/sse/./events/stream?sessionId=s1" })
    );
    expect(result.next).toHaveBeenCalledTimes(1);
    expect(result.response.ended).toBe(false);
  });

  it("keeps a dot-segmented host path on the host surface (skipped by the REST guard)", () => {
    const result = run(guard, fakeRequest({ url: "/host/./index.html" }));
    expect(result.next).toHaveBeenCalledTimes(1);
    expect(result.response.ended).toBe(false);
  });
});

describe("createRestAuthGuard: loopback bind without a token", () => {
  const guard = createRestAuthGuard("127.0.0.1", "");

  it("passes an unauthenticated REST route", () => {
    const result = run(guard, fakeRequest({ url: "/plugins" }));
    expect(result.status).toBe(200);
    expect(result.next).toHaveBeenCalledTimes(1);
  });

  it("passes an unauthenticated write route", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/workspaces", method: "POST" })
    );
    expect(result.next).toHaveBeenCalledTimes(1);
  });
});

describe("createRestAuthGuard: non-loopback bind without a token fails closed", () => {
  const guard = createRestAuthGuard("0.0.0.0", "");

  it("rejects a REST read route with 401", () => {
    const result = run(guard, fakeRequest({ url: "/plugins" }));
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
    expect(result.response.body).toContain("HARNESS__AUTH__TOKEN");
  });

  it("rejects a REST write route with 401", () => {
    const result = run(
      guard,
      fakeRequest({ url: "/workspaces", method: "POST" })
    );
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it.each([
    ["/workspaces", "OPTIONS"],
    ["/plugins", "OPTIONS"],
  ])("leaves CORS preflight %s %s to the CORS middleware", (url, method) => {
    const result = run(guard, fakeRequest({ url, method }));
    expect(result.status).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it.each(["/sse/../plugins", "/host/../workspaces"])(
    "fails closed on the dot-segment REST path %s with 401",
    (url) => {
      const result = run(guard, fakeRequest({ url }));
      expect(result.status).toBe(401);
      expect(result.next).not.toHaveBeenCalled();
    }
  );
});

describe("createRestAuthGuard: stream and host surfaces keep their own guards", () => {
  const guard = createRestAuthGuard("0.0.0.0", "");

  it.each([
    "/events/stream",
    "/events/stream?sessionId=s1",
    "/sse/events/stream?sessionId=s1",
    "/sse/events/stream",
    "/sse/anything",
    "/SSE/EVENTS/STREAM/",
    "/events/stream/",
  ])("skips the live stream path %s", (url) => {
    const result = run(guard, fakeRequest({ url }));
    expect(result.next).toHaveBeenCalledTimes(1);
    expect(result.response.ended).toBe(false);
  });

  it.each(["/host", "/host/", "/host/index.html", "/HOST/assets/app.js"])(
    "skips the host surface path %s",
    (url) => {
      const result = run(guard, fakeRequest({ url }));
      expect(result.next).toHaveBeenCalledTimes(1);
      expect(result.response.ended).toBe(false);
    }
  );
});
