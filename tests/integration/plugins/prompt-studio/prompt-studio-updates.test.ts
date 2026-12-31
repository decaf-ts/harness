import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { updateTopic } from "../../../../src/shared/updates";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  bootPromptStudio,
  configurePrompt,
  createPrompt,
  libService,
  newProject,
  prepareEnv,
  PROVIDERS_PLUGIN,
  startFakeLlm,
  waitCompletion,
  waitFor,
  type FakeLlm,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-updates-");

describe("Prompt Studio updates", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSU${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  beforeAll(async () => {
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    const created = await api(baseUrl, "POST", "/providers", {
      id: "updates",
      label: "updates",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "slow-model" }],
      apiKey: "updates-key",
    });
    expect(created.status, created.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  it("[C50] registers the PromptStudio update source, accepts stored prompts, publishes state changes without a piece and re-reads completions on the open page", async () => {
    const updates = await libService<any>("harness-update-sources");
    const projectId = await project("Updates");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Update me", {}, "updates", "slow-model");
    const topic = updateTopic("PromptStudio", fixture.id);
    expect(await updates.accept([topic])).toEqual([topic]);
    const unknown = updateTopic("PromptStudio", `unknown-${randomUUID()}`);
    expect(await updates.accept([unknown])).toEqual([]);

    const hasPiece = (rest: unknown[]): boolean =>
      rest.some(
        (arg: any) =>
          arg &&
          typeof arg === "object" &&
          typeof arg.get !== "function" &&
          Object.prototype.hasOwnProperty.call(arg, "data")
      );
    const refreshEvents: Array<{ name: string; event: string; id: string; rest: unknown[] }> = [];
    const pageReads: Array<Array<Record<string, string>>> = [];
    const page = `test-page-${randomUUID()}`;
    const observer = {
      refresh: async (name: string, event: string, id: string, ...rest: unknown[]) => {
        refreshEvents.push({ name, event, id, rest });
        if (name === "PromptStudio" && id === fixture.id) {
          const response = await api(
            baseUrl,
            "GET",
            `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
          );
          expect(response.status).toBe(200);
          pageReads.push(
            Object.fromEntries(response.body.rows.map((row: any) => [row.id, row.status]))
          );
        }
      },
    };
    updates.adapter().observe(observer);
    try {
      updates.follow(page, [topic]);
      await waitFor(
        async () => (pageReads.length >= 1 ? true : undefined),
        5000,
        "initial page read"
      );
      const initialEvents = refreshEvents.filter(
        (entry) => entry.name === "PromptStudio" && entry.id === fixture.id
      );
      expect(initialEvents.length).toBe(1);
      expect(hasPiece(initialEvents[0].rest)).toBe(false);
      const initialReads = pageReads.length;

      fake.replies.push({ text: "updated", delayMs: 450 });
      const created = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/completions`
      );
      expect(created.status).toBe(202);
      const id = created.body.id;
      const done = await waitCompletion(baseUrl, fixture.id, id, ["done"], 10000);
      expect(done.status).toBe("done");
      const afterDone = await waitFor(
        async () => {
          const events = refreshEvents.filter(
            (entry) => entry.name === "PromptStudio" && entry.id === fixture.id
          );
          return events.length >= 1 + 3 ? events : undefined;
        },
        10000,
        "queued, running and done updates"
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      const allEvents = refreshEvents.filter(
        (entry) => entry.name === "PromptStudio" && entry.id === fixture.id
      );
      expect(allEvents.length).toBe(1 + 3);
      expect(allEvents.every((entry) => !hasPiece(entry.rest))).toBe(true);
      const observedReads = pageReads.slice(initialReads);
      const statuses = observedReads.map((read) => read[id]);
      expect(statuses).toContain("running");
      expect(statuses).toContain("done");

      refreshEvents.length = 0;
      pageReads.length = 0;
      fake.replies.push({ error: "update failure", delayMs: 50 });
      const failedCreated = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/completions`
      );
      expect(failedCreated.status).toBe(202);
      const failed = await waitCompletion(
        baseUrl,
        fixture.id,
        failedCreated.body.id,
        ["failed"],
        10000
      );
      expect(failed.status).toBe("failed");
      await waitFor(
        async () =>
          refreshEvents.filter(
            (entry) => entry.name === "PromptStudio" && entry.id === fixture.id
          ).length >= 3
            ? true
            : undefined,
        5000,
        "failed updates"
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      const failedEvents = refreshEvents.filter(
        (entry) => entry.name === "PromptStudio" && entry.id === fixture.id
      );
      expect(failedEvents.length).toBe(3);
      expect(failedEvents.every((entry) => !hasPiece(entry.rest))).toBe(true);

      refreshEvents.length = 0;
      fake.replies.push({ text: "cancel slow", delayMs: 2000 });
      const cancelledCreated = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/completions`
      );
      expect(cancelledCreated.status).toBe(202);
      await waitFor(
        async () => {
          const response = await api(
            baseUrl,
            "GET",
            `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
          );
          return response.body.rows.find(
            (row: any) => row.id === cancelledCreated.body.id && row.status === "running"
          );
        },
        5000,
        "cancellable run"
      );
      const cancelled = await api(
        baseUrl,
        "POST",
        `/prompt-studio/completions/${cancelledCreated.body.id}/cancel`
      );
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.status).toBe("cancelled");
      await waitFor(
        async () =>
          refreshEvents.filter(
            (entry) => entry.name === "PromptStudio" && entry.id === fixture.id
          ).length >= 3
            ? true
            : undefined,
        5000,
        "cancelled update"
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      const cancelledEvents = refreshEvents.filter(
        (entry) => entry.name === "PromptStudio" && entry.id === fixture.id
      );
      expect(cancelledEvents.length).toBe(3);
      expect(cancelledEvents.every((entry) => !hasPiece(entry.rest))).toBe(true);
      expect(afterDone.length).toBeLessThanOrEqual(allEvents.length);
    } finally {
      updates.leave(page);
      updates.adapter().unObserve(observer);
    }
  });
});
