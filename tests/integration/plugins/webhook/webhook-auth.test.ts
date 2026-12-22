import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "../../server/server-support";
import {
  WEBHOOK_PLUGIN,
  WEBHOOK_SECRET,
  WEBHOOK_SECRET_ENV,
  bootWebhookServer,
  configureWebhook,
  postWebhook,
  signBody,
} from "./webhook-support";

jest.setTimeout(120000);

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-webhook-auth-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-webhook-auth-home-"));
const TOKEN = "webhook-auth-token";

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
