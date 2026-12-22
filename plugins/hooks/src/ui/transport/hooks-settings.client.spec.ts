import { afterEach, describe, expect, it, vi } from "vitest";
import { HarnessError } from "@decaf-ts/harness/shared";
import {
  HarnessHooksClientError,
  HarnessHooksHttpError,
  HooksSettingsClient,
  HOOKS_PLUGIN_ID,
  HOOKS_PLUGIN_PACKAGE,
} from "./hooks-settings.client";
import type { HooksSettings } from "../../shared/contracts";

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
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      return handler(url, init);
    }
  );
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

const SETTINGS: HooksSettings = {
  enabled: true,
  defaultTimeoutSec: 600,
  stderrSummaryMaxChars: 500,
  maxStopContinuations: 3,
  envPassthrough: [],
  projectDir: "",
  pluginRoot: "",
  sources: [
    {
      id: "user-claude-code",
      scope: "user",
      dialect: "claude-code",
      path: "~/.claude/settings.json",
    },
  ],
};

const SOURCES_RESPONSE = {
  sources: [
    {
      id: "user-claude-code",
      scope: "user",
      dialect: "claude-code",
      path: "~/.claude/settings.json",
      status: "loaded",
      events: ["PreToolUse"],
      skipped: 0,
      workspace: "/tmp/ws",
    },
  ],
  settings: SETTINGS,
  workspace: "/tmp/ws",
  commands: ["node hook.js"],
};

describe("HooksSettingsClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("targets the hooks routes and attaches the bearer token", async () => {
    const calls = installFetch((url) => {
      if (url.includes("/plugins")) {
        return fakeResponse([
          {
            name: HOOKS_PLUGIN_PACKAGE,
            id: HOOKS_PLUGIN_ID,
            enabled: true,
            config: SETTINGS,
          },
        ]);
      }
      if (url.includes("/hooks/sources")) return fakeResponse(SOURCES_RESPONSE);
      if (url.includes("/hooks/trust")) return fakeResponse({ trusted: true });
      return fakeResponse({ enabled: true, config: SETTINGS });
    });
    const client = new HooksSettingsClient("http://127.0.0.1:3999/", {
      token: "tok-123",
    });

    const sources = await client.sources("/tmp/ws with space");
    expect(sources.workspace).toBe("/tmp/ws");
    await client.trust({
      workspace: "/tmp/ws",
      sourceId: "project",
      sha256: "a".repeat(64),
    });
    await client.untrust({ workspace: "/tmp/ws", sourceId: "project" });
    await client.saveConfig(SETTINGS);
    await client.enablePlugin();
    const status = await client.pluginStatus();
    expect(status?.enabled).toBe(true);
    expect(status?.config).toEqual(SETTINGS);

    expect(calls.map((call) => [call.url, call.init?.method])).toEqual([
      [
        "http://127.0.0.1:3999/hooks/sources?workspace=%2Ftmp%2Fws%20with%20space",
        "GET",
      ],
      ["http://127.0.0.1:3999/hooks/trust", "POST"],
      ["http://127.0.0.1:3999/hooks/trust", "DELETE"],
      [
        `http://127.0.0.1:3999/plugins/${encodeURIComponent(HOOKS_PLUGIN_PACKAGE)}/config`,
        "POST",
      ],
      [
        `http://127.0.0.1:3999/plugins/${encodeURIComponent(HOOKS_PLUGIN_PACKAGE)}/enable`,
        "POST",
      ],
      ["http://127.0.0.1:3999/plugins", "GET"],
    ]);
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({
      workspace: "/tmp/ws",
      sourceId: "project",
      sha256: "a".repeat(64),
    });
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({
      workspace: "/tmp/ws",
      sourceId: "project",
    });
    expect(JSON.parse(String(calls[3].init?.body))).toEqual({
      config: SETTINGS,
    });
    expect(calls[4].init?.body).toBeUndefined();
    for (const call of calls) {
      expect(headersOf(call)["Authorization"]).toBe("Bearer tok-123");
    }
  });

  it("omits the Authorization header without a configured token and reads nested plugin config", async () => {
    const calls = installFetch(() =>
      fakeResponse([
        {
          name: HOOKS_PLUGIN_PACKAGE,
          enabled: true,
          config: { current: SETTINGS },
        },
      ])
    );
    const client = new HooksSettingsClient("http://127.0.0.1:3999");
    const status = await client.pluginStatus();
    expect(status?.enabled).toBe(true);
    expect(status?.config).toEqual(SETTINGS);
    expect(headersOf(calls[0])["Authorization"]).toBeUndefined();

    installFetch(() => fakeResponse([]));
    expect(await client.pluginStatus()).toBeUndefined();
  });

  it("maps HTTP, network and shape failures to harness errors", async () => {
    installFetch(() =>
      fakeResponse({ error: "[HooksError][403] only local" }, 403)
    );
    const client = new HooksSettingsClient("http://127.0.0.1:3999");
    const forbidden = await client.sources().catch((error) => error);
    expect(forbidden).toBeInstanceOf(HarnessHooksHttpError);
    expect(forbidden).toBeInstanceOf(HarnessError);
    expect((forbidden as HarnessError).code).toBe(403);
    expect((forbidden as Error).message).toContain("only local");

    installFetch(() => Promise.reject(new TypeError("network down")));
    const network = await client.sources().catch((error) => error);
    expect(network).toBeInstanceOf(HarnessHooksClientError);
    expect((network as Error).message).toContain("network down");

    installFetch(() => fakeResponse({ sources: "not-an-array" }));
    const shape = await client.sources().catch((error) => error);
    expect(shape).toBeInstanceOf(HarnessHooksClientError);
    expect((shape as Error).message).toContain("unexpected response");
  });
});
