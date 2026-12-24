import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postJson, request } from "../../server/server-support";
import {
  WEBHOOK_PLUGIN,
  WEBHOOK_SECRET,
  WEBHOOK_SECRET_ENV,
  bootWebhookServer,
  configureWebhook,
  postWebhook,
  signBody,
} from "./webhook-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-webhook-auth-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-webhook-auth-home-"));
const TOKEN = "webhook-auth-token";

async function requestWithDeadline(
  url: string,
  init: RequestInit,
  timeoutMs = 3000
): Promise<Awaited<ReturnType<typeof request>>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await request(url, { ...init, signal: controller.signal });
  } catch (error: unknown) {
    return { status: -1, body: undefined, text: String(error) };
  } finally {
    clearTimeout(timer);
  }
}

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__SANDBOX__MODE",
  "HARNESS__AUTH__TOKEN",
  "HOME",
  WEBHOOK_SECRET_ENV,
] as const;
const ORIGINAL_ENV = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HOME = harnessHome;
process.env[WEBHOOK_SECRET_ENV] = WEBHOOK_SECRET;

describe("webhook ingress auth integration", () => {
  let harness: Awaited<ReturnType<typeof bootWebhookServer>>;
  let server: any;
  let baseUrl = "";

  beforeAll(async () => {
    harness = await bootWebhookServer(["@decaf-ts/harness-dummy"]);
    server = harness.server;
    baseUrl = harness.baseUrl;
    await configureWebhook(server, { enabled: true, maxBodyBytes: 1024 });
  });

  afterAll(async () => {
    await harness?.close();
    for (const key of ENV_KEYS) {
      const original = ORIGINAL_ENV[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  it("honors the configured path case and answers bearer deliveries promptly", async () => {
    const body = JSON.stringify({ action: "opened" });
    await configureWebhook(server, {
      enabled: true,
      path: "/webhooks/github/MyHook",
      maxBodyBytes: 1024,
    });
    try {
      const signedHeaders = {
        "x-github-delivery": "delivery-upper",
        "x-hub-signature-256": signBody(WEBHOOK_SECRET, body),
      };

      const withoutBearer = await postWebhook(baseUrl, {
        body,
        path: "/webhooks/github/MyHook",
        headers: signedHeaders,
      });
      expect(withoutBearer.status).toBe(202);

      const withBearer = await requestWithDeadline(
        `${baseUrl}/webhooks/github/MyHook`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${TOKEN}`,
            "content-type": "application/json",
            "x-github-delivery": "delivery-upper-bearer",
            "x-github-event": "pull_request",
            "x-hub-signature-256": signBody(WEBHOOK_SECRET, body),
          },
          body,
        }
      );
      expect(withBearer.status).toBe(202);

      const lowerCase = await postWebhook(baseUrl, {
        body,
        path: "/webhooks/github/myhook",
        headers: signedHeaders,
      });
      expect(lowerCase.status).toBe(404);

      const upperPrefixBearer = await requestWithDeadline(
        `${baseUrl}/WEBHOOKS/github/MyHook`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${TOKEN}`,
            "content-type": "application/json",
          },
          body,
        }
      );
      expect(upperPrefixBearer.status).toBe(404);

      for (const path of [
        "/webhooks/github/MyHook/",
        "/webhooks/github/MyHook?x=1",
        "/webhooks/github/My%48ook",
        "/webhooks/github/.",
        "/webhooks/github/..",
        "/WEBHOOKS/github/MyHook",
      ]) {
        const refused = await postWebhook(baseUrl, {
          body,
          path,
          headers: signedHeaders,
        });
        expect(refused.status).toBe(401);
      }
    } finally {
      await configureWebhook(server, { enabled: true, maxBodyBytes: 1024 });
    }
  });

  it("a saved path is the public ingress at once, without a bearer", async () => {
    const bearer = { authorization: `Bearer ${TOKEN}` };
    const settings = {
      enabled: true,
      source: "primary",
      path: "/webhooks/github/saved",
      secretEnv: WEBHOOK_SECRET_ENV,
      maxBodyBytes: 1024,
    };
    const save = async (body: Record<string, unknown>) =>
      (await postJson(`${baseUrl}/webhooks/settings`, body, bearer)).status;
    const body = JSON.stringify({ action: "opened" });
    const deliver = async (path: string) =>
      (await postWebhook(baseUrl, { body, path })).status;

    expect(await save(settings)).toBeLessThan(300);
    try {
      expect(await deliver(settings.path)).toBe(202);
      expect(await deliver("/webhooks/github/primary")).toBe(404);
    } finally {
      await save({ ...settings, path: "/webhooks/github/primary" });
    }
  });

  it("C39 the webhook ingress is the only public plugin route", async () => {
    const body = JSON.stringify({ action: "opened" });
    const signed = await postWebhook(baseUrl, {
      body,
      headers: {
        "x-github-delivery": "delivery-c39",
        "x-hub-signature-256": signBody(WEBHOOK_SECRET, body),
      },
    });
    expect(signed.status).toBe(202);

    const upperPath = await postWebhook(baseUrl, {
      body,
      path: "/WEBHOOKS/github/primary",
      headers: {
        "x-github-delivery": "delivery-c39-upper",
        "x-hub-signature-256": signBody(WEBHOOK_SECRET, body),
      },
    });
    expect(upperPath.status).toBe(401);

    const trailingPath = await postWebhook(baseUrl, {
      body,
      path: "/webhooks/github/primary/",
      headers: {
        "x-github-delivery": "delivery-c39-trailing",
        "x-hub-signature-256": signBody(WEBHOOK_SECRET, body),
      },
    });
    expect(trailingPath.status).toBe(401);

    const getIngress = await request(`${baseUrl}/webhooks/github/primary`);
    expect(getIngress.status).toBe(401);

    const getSettings = await request(`${baseUrl}/webhooks/settings`);
    expect(getSettings.status).toBe(401);

    const nested = await request(`${baseUrl}/webhooks/github/a/b`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    expect(nested.status).toBe(401);

    const otherPlugin = await request(`${baseUrl}/dummy/ping`);
    expect(otherPlugin.status).toBe(401);

    const dummyWithBearer = await request(`${baseUrl}/dummy/ping`, {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(dummyWithBearer.status).toBe(200);

    const settingsWithBearer = await request(
      `${baseUrl}/webhooks/settings`,
      { headers: { authorization: `Bearer ${TOKEN}` } }
    );
    expect(settingsWithBearer.status).toBe(200);

    const disabled = await server.loader.disable(WEBHOOK_PLUGIN);
    expect(disabled).toBeTruthy();
    const afterDisable = await postWebhook(baseUrl, {
      body,
      headers: {
        "x-github-delivery": "delivery-c39-off",
        "x-hub-signature-256": signBody(WEBHOOK_SECRET, body),
      },
    });
    expect(afterDisable.status).toBe(404);
  });
});
