/**
 * @module harness/tests/integration/plugins/webhook/webhook-off.test
 * @summary The settings route answers while the plugin is off, what was saved then holds when it is on again, and the
 * GitHub route only exists while it is on. Needs the built `lib/esm` and plugin packages.
 */
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postJson, request } from "../../server/server-support";
import {
  DEFAULT_TEST_WEBHOOK_CONFIG,
  WEBHOOK_PLUGIN,
  WEBHOOK_SECRET,
  WEBHOOK_SECRET_ENV,
  bootWebhookServer,
  postWebhook,
} from "./webhook-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const home = mkdtempSync(join(tmpdir(), "harness-webhook-off-"));
const previous = { home: process.env.HARNESS__HOME, user: process.env.HOME, secret: process.env[WEBHOOK_SECRET_ENV] };
process.env.HARNESS__HOME = home;
process.env.HOME = home;
process.env[WEBHOOK_SECRET_ENV] = WEBHOOK_SECRET;

describe("webhook settings across off and on", () => {
  let harness: Awaited<ReturnType<typeof bootWebhookServer>>;

  beforeAll(async () => {
    harness = await bootWebhookServer();
  });

  afterAll(async () => {
    await harness?.close();
    process.env.HARNESS__HOME = previous.home;
    process.env.HOME = previous.user;
    if (previous.secret === undefined) delete process.env[WEBHOOK_SECRET_ENV];
    else process.env[WEBHOOK_SECRET_ENV] = previous.secret;
    rmSync(home, { recursive: true, force: true });
  });

  it("saves while off, keeps it for on, and closes the GitHub route meanwhile", async () => {
    const { server, baseUrl } = harness;
    const url = `${baseUrl}/webhooks/settings`;
    const save = (maxBodyBytes: number) => postJson(url, { ...DEFAULT_TEST_WEBHOOK_CONFIG, maxBodyBytes });
    expect((await save(2048)).status).toBeLessThan(300);

    await server.loader.disable(WEBHOOK_PLUGIN);
    expect((await request(url)).body.settings.maxBodyBytes).toBe(2048);
    expect((await postWebhook(baseUrl, { body: "{}" })).status).toBe(404);
    expect((await save(4096)).status).toBeLessThan(300);

    await server.loader.enable(WEBHOOK_PLUGIN);
    const back = (await request(url)).body.settings;
    expect(back).toMatchObject({ enabled: true, maxBodyBytes: 4096 });
    expect((await postWebhook(baseUrl, { body: "{}" })).status).toBe(202);
  });
});
