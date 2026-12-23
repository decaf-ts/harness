import "reflect-metadata";
import { createHmac } from "node:crypto";
import {
  bootHarnessFromLib,
  libService,
} from "../../server/terminal-server-support";
import { allPluginDirs, request, type JsonResponse } from "../../server/server-support";

export const WEBHOOK_PLUGIN = "@decaf-ts/harness-webhook";

export const WEBHOOK_SECRET_ENV = "HARNESS_GITHUB_WEBHOOK_SECRET";
export const WEBHOOK_SECRET = "webhook-integration-secret-value";

export interface WebhookConfig {
  enabled: boolean;
  source: string;
  path: string;
  secretEnv: string;
  maxBodyBytes: number;
}

export const DEFAULT_TEST_WEBHOOK_CONFIG: WebhookConfig = {
  enabled: true,
  source: "primary",
  path: "/webhooks/github/primary",
  secretEnv: WEBHOOK_SECRET_ENV,
  maxBodyBytes: 1024,
};

export function signBody(secret: string, body: Buffer | string): string {
  const raw = typeof body === "string" ? Buffer.from(body, "utf8") : body;
  return `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
}

export async function configureWebhook(
  server: any,
  config: Partial<WebhookConfig> = {}
): Promise<void> {
  await server.loader.updateConfig(
    WEBHOOK_PLUGIN,
    { ...DEFAULT_TEST_WEBHOOK_CONFIG, ...config },
    { merge: false }
  );
}

export interface RawPostOptions {
  body: Buffer | string;
  headers?: Record<string, string>;
  path?: string;
  secret?: string | null;
}

export async function postWebhook(
  baseUrl: string,
  options: RawPostOptions
): Promise<JsonResponse> {
  const body = Buffer.isBuffer(options.body)
    ? options.body
    : Buffer.from(options.body, "utf8");
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-github-delivery": `delivery-${Date.now()}-${Math.random()}`,
    "x-github-event": "pull_request",
    ...(options.headers ?? {}),
  };
  if (options.secret !== null) {
    const secret = options.secret ?? WEBHOOK_SECRET;
    if (!("x-hub-signature-256" in headers)) {
      headers["x-hub-signature-256"] = signBody(secret, body);
    }
  }
  return request(`${baseUrl}${options.path ?? "/webhooks/github/primary"}`, {
    method: "POST",
    headers,
    body,
  });
}

export async function bootWebhookServer(
  extraEnabled: string[] = []
): Promise<{ server: any; baseUrl: string; close(): Promise<void> }> {
  const server = await bootHarnessFromLib({
    persistence: { adapter: "ram", alias: `webhook-int-${Date.now()}` },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [],
    pluginDirs: allPluginDirs(),
    enabledPlugins: [WEBHOOK_PLUGIN, ...extraEnabled],
  });
  const address = server.app.getHttpServer().address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { server, baseUrl, close: () => server.close() };
}

export async function webhookRuntime(): Promise<any> {
  return libService("harness-webhooks");
}

export async function mockLlm(): Promise<{
  enqueue(response: Record<string, any>): void;
}> {
  const selector = await libService<any>("harness-llm");
  return selector.providerService;
}

export async function eventBus(): Promise<{
  register(
    event: string,
    mode: "emit" | "serial" | "bail" | "waterfall",
    handler: (payload: any, next: any) => any
  ): () => void;
}> {
  return libService("harness-event-bus");
}

export function stopTurn(text = "done"): Record<string, any> {
  return { text, finishReason: "stop" };
}

export async function waitUntil<T>(
  probe: () => T | undefined | null | false | Promise<T | undefined | null | false>,
  timeoutMs = 10000,
  label = "condition"
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) return value as T;
    if (Date.now() >= deadline) {
      throw new Error(`Timed out waiting for ${label}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
