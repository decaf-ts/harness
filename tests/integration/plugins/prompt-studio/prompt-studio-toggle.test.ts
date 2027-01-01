import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  bootPromptStudio,
  configurePrompt,
  createPrompt,
  newProject,
  prepareEnv,
  PROMPT_STUDIO_PLUGIN,
  PROVIDERS_PLUGIN,
  startFakeLlm,
  waitCompletion,
  waitFor,
  type FakeLlm,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-toggle-");

describe("Prompt Studio plugin toggle", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;

  beforeAll(async () => {
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    const created = await api(baseUrl, "POST", "/providers", {
      id: "toggle",
      label: "toggle",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "slow-model" }],
      apiKey: "toggle-key",
    });
    expect(created.status, created.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  it("[toggle] interrupting live completions on disable lets the plugin accept new work and delete after enable", async () => {
    fake.replies.length = 0;
    const projectId = await newProject(
      baseUrl,
      "Toggle queue",
      `PSTOG${randomUUID().slice(0, 6).toUpperCase()}`
    );
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Toggle", {}, "toggle", "slow-model");
    for (let i = 0; i < 5; i += 1) {
      fake.replies.push({ text: `slow-${i}`, delayMs: 1500 });
    }
    for (let i = 0; i < 5; i += 1) {
      const created = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/completions`
      );
      expect(created.status, created.text).toBe(202);
    }
    await waitFor(
      async () => {
        const page = await api(
          baseUrl,
          "GET",
          `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
        );
        const rows = page.body?.rows ?? [];
        const running = rows.filter((row: any) => row.status === "running");
        const queued = rows.filter((row: any) => row.status === "queued");
        return running.length === 4 && queued.length === 1 ? true : undefined;
      },
      10000,
      "4 running and 1 queued"
    );
    expect(fake.active).toBeGreaterThan(0);
    await test.server.loader.disable(PROMPT_STUDIO_PLUGIN);
    await test.server.loader.enable(PROMPT_STUDIO_PLUGIN);

    const page = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
    );
    expect(page.status, page.text).toBe(200);
    expect(page.body.total).toBe(5);
    expect(page.body.rows.every((row: any) => row.status === "interrupted")).toBe(
      true
    );

    fake.replies.length = 0;
    fake.replies.push({ text: "fresh after toggle" });
    const fresh = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/completions`
    );
    expect(fresh.status, fresh.text).toBe(202);
    const done = await waitCompletion(
      baseUrl,
      fixture.id,
      fresh.body.id,
      ["done", "failed"],
      15000
    );
    expect(done.status).toBe("done");
    expect(done.output).toBe("fresh after toggle");

    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/prompts/${fixture.id}`);
    expect(deleted.status, deleted.text).toBe(204);
  });
});
