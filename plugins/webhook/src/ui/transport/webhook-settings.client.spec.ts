import { afterEach, describe, expect, it, vi } from "vitest";
import { HarnessError } from "@decaf-ts/harness/shared";
import {
  HarnessWebhookClientError,
  HarnessWebhookHttpError,
  WebhookSettingsClient,
  WEBHOOK_PLUGIN_ID,
  WEBHOOK_PLUGIN_PACKAGE,
} from "./webhook-settings.client";
import type { WebhookSettings } from "../../shared/contracts";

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

const SETTINGS: WebhookSettings = {
  enabled: true,
  source: "primary",
  path: "/webhooks/github/primary",
  secretEnv: "HARNESS_GITHUB_WEBHOOK_SECRET",
  maxBodyBytes: 1048576,
};

describe("WebhookSettingsClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("targets the webhook routes and attaches the bearer token", async () => {
    const calls = installFetch((url) => {
      if (url.endsWith("/webhooks/settings")) {
        return fakeResponse({ settings: SETTINGS, rules: ["rule-one"] });
      }
      if (url.endsWith("/plugins")) {
        return fakeResponse([
          {
            name: WEBHOOK_PLUGIN_PACKAGE,
            id: WEBHOOK_PLUGIN_ID,
            enabled: true,
            config: SETTINGS,
          },
        ]);
      }
      return fakeResponse({ enabled: true, config: SETTINGS });
    });
    const client = new WebhookSettingsClient("http://127.0.0.1:3999/", {
      token: "tok-123",
    });

    const settings = await client.settings();
    expect(settings.settings).toEqual(SETTINGS);
    expect(settings.rules).toEqual(["rule-one"]);
    await client.saveConfig(SETTINGS);
    await client.enablePlugin();
    const status = await client.pluginStatus();
    expect(status?.enabled).toBe(true);
    expect(status?.config).toEqual(SETTINGS);

    expect(calls.map((call) => [call.url, call.init?.method])).toEqual([
      ["http://127.0.0.1:3999/webhooks/settings", "GET"],
      [
        `http://127.0.0.1:3999/plugins/${encodeURIComponent(WEBHOOK_PLUGIN_PACKAGE)}/config`,
        "POST",
      ],
      [
        `http://127.0.0.1:3999/plugins/${encodeURIComponent(WEBHOOK_PLUGIN_PACKAGE)}/enable`,
        "POST",
      ],
      ["http://127.0.0.1:3999/plugins", "GET"],
    ]);
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({
      config: SETTINGS,
    });
    expect(calls[2].init?.body).toBeUndefined();
    for (const call of calls) {
      expect(headersOf(call)["Authorization"]).toBe("Bearer tok-123");
    }
  });

  it("omits the Authorization header without a configured token and reads nested plugin config", async () => {
    const calls = installFetch(() =>
      fakeResponse([
        {
          id: WEBHOOK_PLUGIN_ID,
          enabled: true,
          config: { current: SETTINGS },
        },
      ])
    );
    const client = new WebhookSettingsClient("http://127.0.0.1:3999");
    const status = await client.pluginStatus();
    expect(status?.enabled).toBe(true);
    expect(status?.config).toEqual(SETTINGS);
    expect(headersOf(calls[0])["Authorization"]).toBeUndefined();

    installFetch(() => fakeResponse([]));
    expect(await client.pluginStatus()).toBeUndefined();
  });

  it("maps HTTP, network and shape failures to harness errors", async () => {
    installFetch(() =>
      fakeResponse({ error: "[WebhookError][403] only local" }, 403)
    );
    const client = new WebhookSettingsClient("http://127.0.0.1:3999");
    const forbidden = await client.settings().catch((error) => error);
    expect(forbidden).toBeInstanceOf(HarnessWebhookHttpError);
    expect(forbidden).toBeInstanceOf(HarnessError);
    expect((forbidden as HarnessError).code).toBe(403);
    expect((forbidden as Error).message).toContain("only local");

    installFetch(() => Promise.reject(new TypeError("network down")));
    const network = await client.settings().catch((error) => error);
    expect(network).toBeInstanceOf(HarnessWebhookClientError);
    expect((network as Error).message).toContain("network down");

    installFetch(() => fakeResponse({ settings: SETTINGS, rules: "nope" }));
    const shape = await client.settings().catch((error) => error);
    expect(shape).toBeInstanceOf(HarnessWebhookClientError);
    expect((shape as Error).message).toContain("unexpected response");
  });
});
