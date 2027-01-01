import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  bootPromptStudio,
  createPrompt,
  libService,
  newProject,
  prepareEnv,
  PROVIDERS_PLUGIN,
  startFakeLlm,
  waitCompletion,
  type FakeLlm,
  type TestServer,
} from "./prompt-studio-support";
import { composePrompt } from "@decaf-ts/harness-prompt-studio/shared";
import { sha256Hex } from "@decaf-ts/harness-prompt-studio/shared";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-editor-run-");

describe("Prompt Studio editor runs", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSER${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function readPrompt(id: string): Promise<any> {
    const response = await api(baseUrl, "GET", `/prompt-studio/prompts/${id}`);
    expect(response.status, response.text).toBe(200);
    return response.body;
  }

  async function patch(id: string, body: Record<string, unknown>): Promise<any> {
    const current = await readPrompt(id);
    const response = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${id}`, {
      revision: current.revision,
      ...body,
    });
    expect(response.status, response.text).toBe(200);
    return response.body;
  }

  async function generateDone(promptId: string): Promise<any> {
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, promptId, created.body.id, ["done", "failed"], 15000);
    expect(done.status, done.error).toBe("done");
    return done;
  }

  beforeAll(async () => {
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    const created = await api(baseUrl, "POST", "/providers", {
      id: "local",
      label: "local",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "alpha" }],
      apiKey: "ps-key-local",
    });
    expect(created.status, created.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  async function twoBlockPrompt(): Promise<{ promptId: string; mutedId: string; inactiveId: string; variantId: string }> {
    const projectId = await project("Muted and active variants");
    const fixture = await createPrompt(baseUrl, projectId);
    const initial = await readPrompt(fixture.id);
    const user = initial.messages.find((message: any) => message.role === "user");
    const system = initial.messages.find((message: any) => message.role === "system");
    await patch(fixture.id, {
      provider: "local",
      model: "alpha",
      messages: [
        {
          role: "system",
          blocks: [
            {
              id: "block-muted",
              kind: "text",
              muted: true,
              activeId: "var-muted",
              variants: [{ id: "var-muted" }],
            },
          ],
        },
        {
          role: "user",
          blocks: [
            {
              id: "block-first",
              kind: "text",
              muted: false,
              activeId: "var-active",
              variants: [{ id: "var-active" }, { id: "var-inactive" }],
            },
            ...user.blocks,
          ],
        },
      ],
      texts: {
        "var-muted": "MUTED TEXT SHOULD NOT BE SENT {{hidden}}",
        "var-active": "ACTIVE VARIANT TEXT",
        "var-inactive": "INACTIVE VARIANT TEXT",
        [fixture.variantId]: "SECOND ACTIVE BLOCK",
      },
    });
    return {
      promptId: fixture.id,
      mutedId: "var-muted",
      inactiveId: "var-inactive",
      variantId: fixture.variantId,
    };
  }

  it("[C7] omits a muted block from the completion sent and fragments and the next run", async () => {
    fake.replies.length = 0;
    fake.replies.push({ text: "answer" });
    const { promptId, mutedId, variantId } = await twoBlockPrompt();
    const done = await generateDone(promptId);
    expect(done.sent).toEqual([
      { role: "system", text: "" },
      { role: "user", text: "ACTIVE VARIANT TEXT\n\nSECOND ACTIVE BLOCK" },
    ]);
    expect(done.fragments.map((fragment: any) => fragment.refId)).toEqual([
      "var-active",
      variantId,
    ]);
    expect(JSON.stringify(done)).not.toContain("MUTED TEXT");
    expect(JSON.stringify(done.fragments)).not.toContain(mutedId);
  });

  it("[C12] sends each unmuted block's active variant and leaves out the muted block and inactive variants", async () => {
    fake.replies.length = 0;
    fake.replies.push({ text: "answer" });
    const { promptId } = await twoBlockPrompt();
    const done = await generateDone(promptId);
    const raw = JSON.stringify(done.sent);
    expect(raw).toContain("ACTIVE VARIANT TEXT");
    expect(raw).not.toContain("INACTIVE VARIANT TEXT");
    expect(raw).not.toContain("MUTED TEXT");
    const userText = done.sent.find((message: any) => message.role === "user").text;
    expect(userText).toBe("ACTIVE VARIANT TEXT\n\nSECOND ACTIVE BLOCK");
    const sentRefs = done.fragments.map((fragment: any) => fragment.refId);
    expect(sentRefs).toContain("var-active");
    expect(sentRefs).not.toContain("var-inactive");
    expect(sentRefs).not.toContain("var-muted");
    const request = fake.requests[fake.requests.length - 1].body;
    expect(request.messages[0].content).toBe("ACTIVE VARIANT TEXT\n\nSECOND ACTIVE BLOCK");
  });

  it("[C8] deleting a block asks nothing of the stored completion and its frozen text stays", async () => {
    fake.replies.length = 0;
    fake.replies.push({ text: "frozen answer" });
    const { promptId } = await twoBlockPrompt();
    const done = await generateDone(promptId);
    const current = await readPrompt(promptId);
    const user = current.messages.find((message: any) => message.role === "user");
    const system = current.messages.find((message: any) => message.role === "system");
    const kept = user.blocks.filter((block: any) => block.id !== "block-first");
    expect(system).toBeDefined();
    await patch(promptId, {
      messages: [{ role: "system", blocks: [] }, { role: "user", blocks: kept }],
    });
    const page = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${promptId}/completions?limit=100`
    );
    const stored = page.body.rows.find((row: any) => row.id === done.id);
    expect(stored.sent).toEqual(done.sent);
    expect(stored.fragments).toEqual(done.fragments);
    expect(stored.output).toBe("frozen answer");
  });

  it("[C47] Preview and Generate compose the same system and user text and the same SHA-256 hash", async () => {
    fake.replies.length = 0;
    fake.replies.push({ text: "answer" });
    const projectId = await project("Preview equals generate");
    const service = await libService<any>("harness-prompt-studio");
    await service.setProjectVariables(projectId, { project: "Proj" });
    const fixture = await createPrompt(baseUrl, projectId);
    await patch(fixture.id, {
      provider: "local",
      model: "alpha",
      texts: { [fixture.variantId]: "Hello {{name}} from {{project}}" },
      variables: { name: "Ada" },
    });
    const done = await generateDone(fixture.id);
    const view = await readPrompt(fixture.id);
    const versions = new Map(
      Object.entries(view.texts).map(([id, body]) => [
        id,
        { id, number: view.versions[id] ?? 1, body: body as string },
      ])
    );
    const preview = composePrompt(
      { messages: view.messages, variables: view.variables },
      versions,
      { project: "Proj" }
    );
    expect(preview.sent).toEqual(done.sent);
    expect(preview.hash).toBe(done.hash);
    expect(preview.hash).toBe(sha256Hex(JSON.stringify(preview.sent)));
  });
});
