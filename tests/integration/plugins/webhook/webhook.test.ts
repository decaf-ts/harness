import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postJson, request } from "../../server/server-support";
import { libService } from "../../server/terminal-server-support";
import {
  DEFAULT_TEST_WEBHOOK_CONFIG,
  WEBHOOK_PLUGIN,
  WEBHOOK_SECRET,
  WEBHOOK_SECRET_ENV,
  bootWebhookServer,
  configureWebhook,
  eventBus,
  mockLlm,
  postWebhook,
  signBody,
  stopTurn,
  waitUntil,
  webhookRuntime,
} from "./webhook-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-webhook-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-webhook-home-"));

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
process.env.HOME = harnessHome;
process.env[WEBHOOK_SECRET_ENV] = WEBHOOK_SECRET;

function captureConsole(): { lines: string[]; restore(): void } {
  const lines: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((method) =>
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map((arg) => String(arg)).join(" "));
    })
  );
  return {
    lines,
    restore() {
      for (const spy of spies) spy.mockRestore();
    },
  };
}

describe("webhook plugin integration", () => {
  let harness: Awaited<ReturnType<typeof bootWebhookServer>>;
  let server: any;
  let baseUrl = "";

  beforeAll(async () => {
    harness = await bootWebhookServer();
    server = harness.server;
    baseUrl = harness.baseUrl;
    await configureWebhook(server);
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

  const disposers: Array<() => Promise<void>> = [];

  it("C32 signed github delivery returns 202 first", async () => {
    const runtime = await webhookRuntime();
    let releaseRule: (() => void) | undefined;
    let settled = false;
    let seenDelivery: any;
    const started = new Promise<void>((resolve) => {
      const dispose = runtime.register({
        id: "c32-deferred",
        kind: "github",
        async run(delivery: any, signal: AbortSignal) {
          seenDelivery = delivery;
          expect(signal.aborted).toBe(false);
          resolve();
          await new Promise<void>((release) => {
            releaseRule = release;
          });
          settled = true;
          return null;
        },
      });
      void dispose;
      // Keep disposer numeric handles away from assertions; disposed in finally.
      disposers.push(dispose);
    });

    try {
      const body = JSON.stringify({ action: "opened", number: 42 });
      const response = await postWebhook(baseUrl, {
        body,
        headers: { "x-github-delivery": "delivery-c32" },
      });
      expect(response.status).toBe(202);
      await started;
      expect(settled).toBe(false);
      expect(seenDelivery.kind).toBe("github");
      expect(seenDelivery.source).toBe("primary");
      expect(seenDelivery.deliveryId).toBe("delivery-c32");
      expect(seenDelivery.event.name).toBe("pull_request");
      expect(seenDelivery.event.payload).toEqual({ action: "opened", number: 42 });
      expect(Object.isFrozen(seenDelivery)).toBe(true);
      expect(Object.isFrozen(seenDelivery.event.payload)).toBe(true);
      releaseRule?.();
      await waitUntil(() => settled, 5000, "rule completion");

      const badSignatureInvalidJson = await postWebhook(baseUrl, {
        body: "{not valid json",
        headers: {
          "x-hub-signature-256": `sha256=${"0".repeat(64)}`,
        },
      });
      expect(badSignatureInvalidJson.status).toBe(401);
    } finally {
      releaseRule?.();
      await Promise.all(disposers.splice(0).map((dispose) => dispose()));
    }
  });

  it("C33 github ingress statuses and silent logs", async () => {
    await configureWebhook(server, { enabled: true, maxBodyBytes: 1024 });
    const logs = captureConsole();
    try {
      const missingSignature = await postWebhook(baseUrl, {
        body: '{"action":"opened"}',
        secret: null,
      });
      expect(missingSignature.status).toBe(401);

      const wrongSignature = await postWebhook(baseUrl, {
        body: '{"action":"opened"}',
        headers: { "x-hub-signature-256": `sha256=${"a".repeat(64)}` },
      });
      expect(wrongSignature.status).toBe(401);

      const missingDelivery = await postWebhook(baseUrl, {
        body: '{"action":"opened"}',
        headers: { "x-github-delivery": "" },
      });
      expect(missingDelivery.status).toBe(400);

      const missingEvent = await postWebhook(baseUrl, {
        body: '{"action":"opened"}',
        headers: { "x-github-event": "" },
      });
      expect(missingEvent.status).toBe(400);

      const arrayBody = await postWebhook(baseUrl, { body: "[1,2,3]" });
      expect(arrayBody.status).toBe(400);

      const invalidJson = await postWebhook(baseUrl, { body: "{not json" });
      expect(invalidJson.status).toBe(400);

      const oversized = await postWebhook(baseUrl, {
        body: JSON.stringify({ marker: "oversize", padding: "x".repeat(2000) }),
      });
      expect(oversized.status).toBe(413);

      const textPlain = await postWebhook(baseUrl, {
        body: '{"action":"opened"}',
        headers: { "content-type": "text/plain" },
      });
      expect(textPlain.status).toBe(415);

      delete process.env[WEBHOOK_SECRET_ENV];
      const noSecret = await postWebhook(baseUrl, {
        body: '{"action":"opened"}',
        headers: { "x-hub-signature-256": `sha256=${"0".repeat(64)}` },
      });
      process.env[WEBHOOK_SECRET_ENV] = WEBHOOK_SECRET;
      expect(noSecret.status).toBe(503);

      await configureWebhook(server, { enabled: false });
      const disabled = await postWebhook(baseUrl, {
        body: '{"action":"opened"}',
      });
      expect(disabled.status).toBe(404);
      await configureWebhook(server, { enabled: true, maxBodyBytes: 1024 });

      const secretMarker = "SILENT-BODY-MARKER-7731";
      const okBody = JSON.stringify({ marker: secretMarker });
      const okSignature = signBody(WEBHOOK_SECRET, okBody);
      const ok = await postWebhook(baseUrl, {
        body: okBody,
        headers: {
          "x-github-delivery": "delivery-c33-ok",
          "x-hub-signature-256": okSignature,
        },
      });
      expect(ok.status).toBe(202);
      await waitUntil(
        () => logs.lines.some((line) => line.includes("delivery-c33-ok")),
        5000,
        "webhook delivery log"
      );
      const captured = logs.lines.join("\n");
      expect(captured).toContain("delivery-c33-ok");
      expect(captured).toContain("202");
      expect(captured).not.toContain(WEBHOOK_SECRET);
      expect(captured).not.toContain(okSignature);
      expect(captured).not.toContain(secretMarker);
      expect(captured).not.toContain("sha256=");
    } finally {
      logs.restore();
    }
  });

  it("C34 webhook rules create sessions and isolate failures", async () => {
    await configureWebhook(server, { enabled: true, maxBodyBytes: 1024 });
    const runtime = await webhookRuntime();
    const llm = await mockLlm();
    const bus = await eventBus();
    const events: any[] = [];
    const off = bus.register("session/event", "emit", (payload: any) => {
      events.push(payload);
      return payload;
    });
    let throwingRan = false;
    let nullRan = false;
    const disposeBoom = runtime.register({
      id: "c34-boom",
      kind: "github",
      run() {
        throwingRan = true;
        throw new Error("boom");
      },
    });
    const disposeNull = runtime.register({
      id: "c34-null",
      kind: "github",
      run() {
        nullRan = true;
        return null;
      },
    });
    const disposeCreate = runtime.register({
      id: "c34-create",
      kind: "github",
      run(delivery: any) {
        expect(delivery.deliveryId).toBe("delivery-c34");
        return {
          workspacePath: workspaceRoot,
          title: "Webhook created session",
          prompt: "Webhook prompt",
          agentPreset: "standard",
          permissionPreset: "danger-full-access",
        };
      },
    });
    try {
      llm.enqueue(stopTurn("webhook reply"));
      const sent = await postWebhook(baseUrl, {
        body: '{"action":"opened"}',
        headers: { "x-github-delivery": "delivery-c34" },
      });
      expect(sent.status).toBe(202);
      const userEvent = await waitUntil(
        () =>
          events.find(
            (event) =>
              event.type === "user/message" &&
              event.payload?.source?.deliveryId === "delivery-c34"
          ),
        10000,
        "webhook user message"
      );
      const sessionId = userEvent.sessionId as string;
      expect(typeof sessionId).toBe("string");
      expect(sessionId.startsWith("webhook-")).toBe(true);
      const sessions = await libService<any>("harness-sessions");
      const history = await waitUntil(
        async () => {
          const rows = await sessions.history(sessionId);
          return rows.some((event: any) => event.type === "turn/end")
            ? rows
            : undefined;
        },
        10000,
        "the webhook turn"
      );
      await waitUntil(
        () => throwingRan && nullRan,
        5000,
        "rule runs"
      );
      const userMessages = history.filter(
        (event: any) => event.type === "user/message"
      );
      expect(userMessages).toHaveLength(1);
      expect(userMessages[0].payload.content).toBe("Webhook prompt");
      expect(userMessages[0].payload.source).toEqual({
        kind: "webhook",
        provider: "github",
        sourceId: "primary",
        deliveryId: "delivery-c34",
        ruleId: "c34-create",
      });
      const assistant = history.find(
        (event: any) => event.type === "assistant/message"
      );
      expect(JSON.stringify(assistant?.payload)).toContain("webhook reply");
      expect(history.some((event: any) => event.type === "turn/end")).toBe(true);
      const allMatching = events.filter(
        (event) =>
          event.type === "user/message" &&
          event.payload?.source?.deliveryId === "delivery-c34"
      );
      expect(allMatching).toHaveLength(1);
      const session = await sessions.getSession(sessionId);
      expect(session.title).toBe("Webhook created session");
    } finally {
      off();
      await disposeBoom();
      await disposeNull();
      await disposeCreate();
    }
  });

  it("C35 invalid webhook config returns 400", async () => {
    await configureWebhook(server, {
      enabled: false,
      source: "primary",
      path: "/webhooks/github/primary",
      secretEnv: WEBHOOK_SECRET_ENV,
      maxBodyBytes: 1048576,
    });
    const runtime = await webhookRuntime();
    const dispose = runtime.register({
      id: "c35-rule",
      kind: "github",
      run() {
        return null;
      },
    });
    try {
      const settings = await request<Record<string, any>>(
        `${baseUrl}/webhooks/settings`
      );
      expect(settings.status).toBe(200);
      expect(settings.body.settings).toEqual({
        enabled: false,
        source: "primary",
        path: "/webhooks/github/primary",
        secretEnv: WEBHOOK_SECRET_ENV,
        maxBodyBytes: 1048576,
      });
      expect(settings.body.rules).toContain("c35-rule");
      expect(JSON.stringify(settings.body)).not.toContain(WEBHOOK_SECRET);

      const invalid: Array<Record<string, unknown>> = [
        { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled: false, path: "/webhooks/gitlab/x" },
        { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled: false, path: "/webhooks/github/a/b" },
        { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled: false, maxBodyBytes: 1023 },
        { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled: false, maxBodyBytes: 26214401 },
        { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled: false, maxBodyBytes: 1000.5 },
        { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled: false, secretEnv: "lower_case" },
        { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled: false, source: "bad source" },
        { ...DEFAULT_TEST_WEBHOOK_CONFIG, enabled: false, enabled2: true },
      ];
      for (const config of invalid) {
        const response = await postJson(
          `${baseUrl}/plugins/${encodeURIComponent(WEBHOOK_PLUGIN)}/config`,
          config
        );
        expect(response.status).toBe(400);
      }
      const valid = await postJson(
        `${baseUrl}/plugins/${encodeURIComponent(WEBHOOK_PLUGIN)}/config`,
        {
          enabled: true,
          source: "primary",
          path: "/webhooks/github/primary",
          secretEnv: WEBHOOK_SECRET_ENV,
          maxBodyBytes: 1024,
        }
      );
      expect(valid.status).toBe(201);
      const after = await request<Record<string, any>>(
        `${baseUrl}/webhooks/settings`
      );
      expect(after.status).toBe(200);
      expect(after.body.settings.enabled).toBe(true);
      const statuses = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      expect(statuses.status).toBe(200);
      const webhookStatus = statuses.body.find(
        (entry) => entry.name === WEBHOOK_PLUGIN
      );
      expect(webhookStatus?.config?.current?.secretEnv).toBe(
        WEBHOOK_SECRET_ENV
      );
    } finally {
      await dispose();
    }
  });
});
