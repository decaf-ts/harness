import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import { resetHarnessProcessState } from "../../server/server-support";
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

const env = prepareEnv("harness-ps-queue-");

describe("Prompt Studio queue", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSQ${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function generate(promptId: string): Promise<any> {
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    return created.body;
  }

  async function rowsOf(promptId: string): Promise<any[]> {
    const page = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${promptId}/completions?limit=100`
    );
    expect(page.status).toBe(200);
    return page.body.rows;
  }

  async function waitIdle(): Promise<void> {
    await waitFor(
      async () => {
        const rows = await (await libService<any>("harness-prompt-studio")).allCompletions();
        return rows.every(
          (row: any) => row.status !== "queued" && row.status !== "running"
        )
          ? true
          : undefined;
      },
      15000,
      "queue idle"
    );
  }

  const chats = (): any[] =>
    fake.requests.filter((entry) => entry.url.includes("/chat/completions"));

  beforeAll(async () => {
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    const created = await api(baseUrl, "POST", "/providers", {
      id: "queue",
      label: "queue",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "slow-model" }],
      apiKey: "queue-key",
    });
    expect(created.status, created.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  it("[C55] fails a queued completion when the gate refuses at start, with no model call", async () => {
    fake.replies.length = 0;
    const projectId = await project("Queue gate");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Gate at start", {}, "queue", "slow-model");
    for (let i = 0; i < 4; i += 1) {
      fake.replies.push({ text: `slow-${i}`, delayMs: 700 });
    }
    const chatsBefore = chats().length;
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      ids.push((await generate(fixture.id)).id);
    }
    const paused = await api(baseUrl, "POST", `/projects/${projectId}/pause`, {});
    expect(paused.status, paused.text).toBeLessThan(300);
    const rows = await waitFor(
      async () => {
        const all = await rowsOf(fixture.id);
        return all.length === 5 &&
          all.every((row: any) => row.status !== "queued" && row.status !== "running")
          ? all
          : undefined;
      },
      15000,
      "five terminal completions"
    );
    const failedRow = rows.find((row: any) => row.id === ids[4]);
    expect(failedRow.status).toBe("failed");
    expect(String(failedRow.error).toLowerCase()).toContain("paused");
    expect(rows.filter((row: any) => ids.slice(0, 4).includes(row.id)).every((row: any) => row.status === "done")).toBe(true);
    expect(chats().length - chatsBefore).toBe(4);
  });

  it("[C58] runs at most 4 calls at once and starts the rest as slots free", async () => {
    fake.replies.length = 0;
    fake.resetConcurrency();
    const projectId = await project("Queue four");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Four at once", {}, "queue", "slow-model");
    for (let i = 0; i < 6; i += 1) {
      fake.replies.push({ text: `slow-${i}`, delayMs: 600 });
    }
    const chatsBefore = chats().length;
    const ids: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      ids.push((await generate(fixture.id)).id);
    }
    const observed = await waitFor(
      async () => {
        const rows = await rowsOf(fixture.id);
        const running = rows.filter((row: any) => row.status === "running");
        const queued = rows.filter((row: any) => row.status === "queued");
        return running.length === 4 && queued.length === 2
          ? { running, queued }
          : undefined;
      },
      5000,
      "4 running and 2 queued"
    );
    expect(observed.running).toHaveLength(4);
    expect(observed.queued).toHaveLength(2);
    await waitFor(
      async () => {
        const rows = await rowsOf(fixture.id);
        return rows.length === 6 && rows.every((row: any) => row.status === "done")
          ? rows
          : undefined;
      },
      15000,
      "six done"
    );
    expect(chats().length - chatsBefore).toBe(6);
    expect(fake.maxActive).toBe(4);
  });

  it("[C59] cancels a queued completion before its call starts and makes no model call for it", async () => {
    fake.replies.length = 0;
    const projectId = await project("Queue cancel queued");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Cancel queued", {}, "queue", "slow-model");
    for (let i = 0; i < 4; i += 1) {
      fake.replies.push({ text: `slow-${i}`, delayMs: 500 });
    }
    const chatsBefore = chats().length;
    const ids: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      ids.push((await generate(fixture.id)).id);
    }
    const queuedId = (await generate(fixture.id)).id;
    await waitFor(
      async () => {
        const rows = await rowsOf(fixture.id);
        const running = rows.filter((row: any) => row.status === "running");
        const queued = rows.filter((row: any) => row.status === "queued");
        return running.length === 4 && queued.length === 1 && queued[0].id === queuedId
          ? true
          : undefined;
      },
      5000,
      "queued completion waiting"
    );
    const cancelled = await api(
      baseUrl,
      "POST",
      `/prompt-studio/completions/${queuedId}/cancel`
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe("cancelled");
    await waitFor(
      async () => {
        const rows = await rowsOf(fixture.id);
        return rows.filter((row: any) => ids.includes(row.id) && row.status === "done").length === 4
          ? rows
          : undefined;
      },
      15000,
      "four done"
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    const rows = await rowsOf(fixture.id);
    expect(rows.find((row: any) => row.id === queuedId).status).toBe("cancelled");
    expect(chats().length - chatsBefore).toBe(4);
  });

  it("[C60] cancels a running completion, aborts its call and keeps it cancelled", async () => {
    fake.replies.length = 0;
    const projectId = await project("Queue cancel running");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Cancel running", {}, "queue", "slow-model");
    fake.replies.push({ text: "very slow", delayMs: 2500 });
    const chatsBefore = chats().length;
    const abortedBefore = fake.aborted;
    const created = await generate(fixture.id);
    await waitFor(
      async () => {
        const rows = await rowsOf(fixture.id);
        const row = rows.find((entry: any) => entry.id === created.id);
        return row?.status === "running" && fake.active > 0 ? row : undefined;
      },
      5000,
      "running completion"
    );
    const cancelled = await api(
      baseUrl,
      "POST",
      `/prompt-studio/completions/${created.id}/cancel`
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe("cancelled");
    await waitFor(
      () => (fake.aborted > abortedBefore ? true : undefined),
      5000,
      "upstream abort"
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    const rows = await rowsOf(fixture.id);
    expect(rows.find((row: any) => row.id === created.id).status).toBe("cancelled");
    expect(chats().length - chatsBefore).toBe(1);
  });

  it("[C63] marks used versions before the call and serializes saves with marking so a save is in the completion or a new version", async () => {
    fake.replies.length = 0;
    const projectId = await project("Queue version");
    const service = await libService<any>("harness-prompt-studio");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Original text", {}, "queue", "slow-model");
    const before = await service.latestVersion(fixture.variantId);
    expect(before.usedAt).toBeUndefined();
    fake.replies.push({ text: "slow edit", delayMs: 600 });
    const created = await generate(fixture.id);
    const marked = await service.latestVersion(fixture.variantId);
    expect(marked.usedAt).toBeDefined();
    await waitFor(
      async () => {
        const rows = await rowsOf(fixture.id);
        return rows.find((row: any) => row.id === created.id)?.status === "running"
          ? true
          : undefined;
      },
      5000,
      "running"
    );
    const current = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: current.body.revision,
      texts: { [fixture.variantId]: "Edited while running" },
    });
    expect(patched.status, patched.text).toBe(200);
    const done = await waitCompletion(baseUrl, fixture.id, created.id, ["done"], 10000);
    expect(done.sent.find((entry: any) => entry.role === "user").text).toBe("Original text");
    const afterEdit = await service.latestVersion(fixture.variantId);
    expect(afterEdit.number).toBe(marked.number + 1);
    expect(afterEdit.body).toBe("Edited while running");
    expect(afterEdit.usedAt).toBeUndefined();
    expect(done.fragments[0].versionNumber).toBe(marked.number);

    const raceProject = await project("Queue race");
    const race = await createPrompt(baseUrl, raceProject);
    const configured = await configurePrompt(
      baseUrl,
      race,
      "Race old",
      {},
      "queue",
      "slow-model"
    );
    fake.replies.push({ text: "race", delayMs: 120 });
    const [, raced] = await Promise.all([
      api(baseUrl, "PATCH", `/prompt-studio/prompts/${race.id}`, {
        revision: configured.revision,
        texts: { [race.variantId]: "Race new" },
      }),
      generate(race.id),
    ]);
    const racedDone = await waitCompletion(baseUrl, race.id, raced.id, ["done"], 10000);
    const racedText = racedDone.sent.find((entry: any) => entry.role === "user").text;
    const latest = await service.latestVersion(race.variantId);
    expect(["Race old", "Race new"]).toContain(racedText);
    if (racedText === "Race new") {
      expect(racedDone.fragments[0].versionId).toBe(latest.id);
      expect(latest.body).toBe("Race new");
      expect(latest.usedAt).toBeDefined();
    } else {
      expect(latest.body).toBe("Race new");
      expect(latest.number).toBeGreaterThan(racedDone.fragments[0].versionNumber);
      expect(latest.usedAt).toBeUndefined();
    }
  });

  it("[C64] keeps the item version sent by a completion unchanged when the item is saved while it generates", async () => {
    fake.replies.length = 0;
    const projectId = await project("Queue item");
    const service = await libService<any>("harness-prompt-studio");
    const dataset = await service.createDataset(projectId, {
      name: "Queue data",
      prefix: "",
      suffix: "",
    });
    const item = await service.createItem(dataset.id, { name: "Queued item", order: 0 });
    await service.saveOwnerVersion(projectId, item.id, "Item text v1");
    const fixture = await createPrompt(baseUrl, projectId);
    const current = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const user = current.body.messages.find((message: any) => message.role === "user");
    const messages = [
      current.body.messages.find((message: any) => message.role === "system"),
      {
        ...user,
        blocks: [
          ...user.blocks,
          {
            id: "queue-data-block",
            name: "Data",
            kind: "data",
            datasetId: dataset.id,
            muted: false,
            activeId: item.id,
            variants: [],
          },
        ],
      },
    ];
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: current.body.revision,
      provider: "queue",
      model: "slow-model",
      messages,
      texts: { [fixture.variantId]: "Use dataset item" },
    });
    expect(patched.status, patched.text).toBe(200);
    fake.replies.push({ text: "item slow", delayMs: 600 });
    const created = await generate(fixture.id);
    await waitFor(
      async () => {
        const rows = await rowsOf(fixture.id);
        return rows.find((row: any) => row.id === created.id)?.status === "running"
          ? true
          : undefined;
      },
      5000,
      "item running"
    );
    const saved = await service.saveOwnerVersion(projectId, item.id, "Item text v2");
    expect(saved.number).toBe(2);
    const done = await waitCompletion(baseUrl, fixture.id, created.id, ["done"], 10000);
    const dataFragment = done.fragments.find((fragment: any) => fragment.refId === item.id);
    expect(dataFragment).toMatchObject({
      refId: item.id,
      versionNumber: 1,
      text: "Item text v1",
    });
    expect(done.sent.find((entry: any) => entry.role === "user").text).toContain("Item text v1");
    expect(done.sent.find((entry: any) => entry.role === "user").text).not.toContain("Item text v2");
    const latest = await service.latestVersion(item.id);
    expect(latest.number).toBe(2);
    expect(latest.body).toBe("Item text v2");
    await waitIdle();
  });
});

describe("Prompt Studio queue operator limit", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let root = "";
  const ORIGINAL_RUNS = process.env.PROMPT_STUDIO__RUNS_AT_ONCE;

  beforeAll(async () => {
    resetHarnessProcessState();
    const prepared = prepareEnv("harness-ps-queue-limit-");
    root = prepared.root;
    process.env.PROMPT_STUDIO__RUNS_AT_ONCE = "2";
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    const created = await api(baseUrl, "POST", "/providers", {
      id: "queue-limit",
      label: "queue-limit",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "slow-limit" }],
      apiKey: "queue-limit-key",
    });
    expect(created.status, created.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    if (ORIGINAL_RUNS === undefined) delete process.env.PROMPT_STUDIO__RUNS_AT_ONCE;
    else process.env.PROMPT_STUDIO__RUNS_AT_ONCE = ORIGINAL_RUNS;
    resetHarnessProcessState();
    await removeDir(root);
  });

  it("[runsAtOnce] runs at most the configured 2 calls at once and starts the rest as slots free", async () => {
    fake.replies.length = 0;
    fake.resetConcurrency();
    const projectId = await newProject(
      baseUrl,
      "Queue limit",
      `PSQL${randomUUID().slice(0, 6).toUpperCase()}`
    );
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Two at once", {}, "queue-limit", "slow-limit");
    for (let i = 0; i < 4; i += 1) {
      fake.replies.push({ text: `limited-${i}`, delayMs: 600 });
    }
    for (let i = 0; i < 4; i += 1) {
      const created = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/completions`
      );
      expect(created.status, created.text).toBe(202);
    }
    const observed = await waitFor(
      async () => {
        const page = await api(
          baseUrl,
          "GET",
          `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
        );
        const running = page.body.rows.filter((row: any) => row.status === "running");
        const queued = page.body.rows.filter((row: any) => row.status === "queued");
        return running.length === 2 && queued.length === 2
          ? { running, queued }
          : undefined;
      },
      5000,
      "2 running and 2 queued"
    );
    expect(observed.running).toHaveLength(2);
    expect(observed.queued).toHaveLength(2);
    await waitFor(
      async () => {
        const page = await api(
          baseUrl,
          "GET",
          `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
        );
        return page.body.rows.length === 4 &&
          page.body.rows.every((row: any) => row.status === "done")
          ? page.body.rows
          : undefined;
      },
      15000,
      "four done"
    );
    expect(fake.maxActive).toBe(2);
  });
});
