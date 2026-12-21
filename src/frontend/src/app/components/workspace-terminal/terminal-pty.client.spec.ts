import { afterEach, describe, expect, it, vi } from "vitest";
import { HarnessError } from "@decaf-ts/harness/shared";
import {
  HarnessTerminalClientError,
  HarnessTerminalHttpError,
  TerminalPtyClient,
} from "./terminal-pty.client";

function fakeResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => body,
  } as unknown as Response;
}

interface RecordedCall {
  url: string;
  init?: RequestInit;
}

function installFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response
): RecordedCall[] {
  const calls: RecordedCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  });
  Object.defineProperty(globalThis, "fetch", {
    value: fetchMock,
    configurable: true,
    writable: true,
  });
  return calls;
}

function headersOf(call: RecordedCall | undefined): Record<string, string> {
  return (call?.init?.headers ?? {}) as Record<string, string>;
}

const SNAPSHOT = {
  type: "snapshot",
  sequence: 1,
  screen: "prompt$",
  lines: ["prompt$"],
  totalLines: 1,
  info: {
    sessionId: "pty-1",
    type: "shell",
    status: { kind: "running", state: "running" },
  },
  writable: true,
};

const STATE = {
  type: "state",
  info: {
    sessionId: "pty-1",
    type: "shell",
    status: { kind: "running", state: "running" },
  },
  writable: true,
};

const ACK = { type: "ack", sessionId: "pty-1", accepted: true };

describe("TerminalPtyClient", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"];
    vi.restoreAllMocks();
  });

  it("targets the owner-scoped PTY routes and attaches the bearer token", async () => {
    (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"] = "tok-123";
    const calls = installFetch((url) => {
      if (url.includes("/input")) return fakeResponse(ACK);
      if (url.includes("/resize")) return fakeResponse(STATE);
      if (url.includes("/close")) return fakeResponse(STATE);
      return fakeResponse(SNAPSHOT);
    });
    const client = new TerminalPtyClient("http://127.0.0.1:3999/");

    await client.open("owner-1", {});
    await client.reconnect("owner-1", "pty-1");
    await client.input("owner-1", "pty-1", "ls\r", false);
    await client.resize("owner-1", "pty-1", 120, 40);
    await client.close("owner-1", "pty-1");

    expect(calls.map((call) => [call.url, call.init?.method])).toEqual([
      ["http://127.0.0.1:3999/terminal/pty/sessions?owner=owner-1", "POST"],
      ["http://127.0.0.1:3999/terminal/pty/sessions/pty-1?owner=owner-1", "GET"],
      [
        "http://127.0.0.1:3999/terminal/pty/sessions/pty-1/input?owner=owner-1",
        "POST",
      ],
      [
        "http://127.0.0.1:3999/terminal/pty/sessions/pty-1/resize?owner=owner-1",
        "POST",
      ],
      [
        "http://127.0.0.1:3999/terminal/pty/sessions/pty-1/close?owner=owner-1",
        "POST",
      ],
    ]);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({});
    expect(calls[1].init?.body).toBeUndefined();
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({
      data: "ls\r",
      submit: false,
    });
    expect(JSON.parse(String(calls[3].init?.body))).toEqual({
      cols: 120,
      rows: 40,
    });
    for (const call of calls) {
      expect(headersOf(call)["Authorization"]).toBe("Bearer tok-123");
    }
  });

  it("omits the Authorization header without a configured token and encodes the owner", async () => {
    const calls = installFetch(() => fakeResponse(SNAPSHOT));
    const client = new TerminalPtyClient("http://127.0.0.1:3999");
    await client.open("owner with space");
    expect(calls[0].url).toBe(
      "http://127.0.0.1:3999/terminal/pty/sessions?owner=owner%20with%20space"
    );
    expect(headersOf(calls[0])["Authorization"]).toBeUndefined();
  });

  it("maps HTTP failures to HarnessTerminalHttpError with the status code", async () => {
    for (const status of [401, 404, 500]) {
      installFetch(() =>
        fakeResponse({ error: `[TerminalError][${status}] denied` }, status)
      );
      const client = new TerminalPtyClient("http://127.0.0.1:3999");
      const failure = await client.open("owner-1").catch((error) => error);
      expect(failure).toBeInstanceOf(HarnessTerminalHttpError);
      expect(failure).toBeInstanceOf(HarnessError);
      expect((failure as HarnessError).code).toBe(status);
      expect((failure as Error).message).toContain(`HTTP ${status}`);
    }
  });

  it("maps network rejections and invalid responses to HarnessTerminalClientError", async () => {
    installFetch(() => Promise.reject(new TypeError("network down")));
    const client = new TerminalPtyClient("http://127.0.0.1:3999");
    const failure = await client.open("owner-1").catch((error) => error);
    expect(failure).toBeInstanceOf(HarnessTerminalClientError);
    expect((failure as Error).message).toContain("network down");

    installFetch(() => fakeResponse({ type: "ack" }));
    const wrongType = await client.open("owner-1").catch((error) => error);
    expect(wrongType).toBeInstanceOf(HarnessTerminalClientError);
    expect((wrongType as Error).message).toContain("snapshot");
  });
});
