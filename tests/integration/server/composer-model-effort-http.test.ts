import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { SubagentService } from "../../../src/backend/core/subagent/SubagentService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, postJson, request, serverUrl } from "./server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { ChatCompletionsLlmService, registerAdapters } from "../../support/llm-adapters";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-composer-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-composer-home-"));

/** One request the fixture provider received. */
interface Seen {
  host: "first" | "second";
  auth: string;
  body: Record<string, any>;
}

const seen: Seen[] = [];

/** OpenAI-compatible endpoint that records every chat request and answers "ok". */
function fixture(host: Seen["host"]): Server {
  return createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      seen.push({
        host,
        auth: String(req.headers.authorization ?? ""),
        body: JSON.parse(raw || "{}"),
      });
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        `data: ${JSON.stringify({
          choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
        })}\n\ndata: [DONE]\n\n`
      );
    });
  });
}

const first = fixture("first");
const second = fixture("second");

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("the composer's model reaches the turn", () => {
  let server: HarnessServer;
  let baseUrl = "";

  beforeAll(async () => {
    process.env.HARNESS__LLM__PROVIDER = "custom";
    process.env.HARNESS__LLM__BASE_URL = await listen(first);
    process.env.HARNESS__LLM__API_KEY = "first-key";
    process.env.HARNESS__LLM__MODEL = "alpha";
    process.env.HARNESS__GUARD = "auto";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
    process.env.HARNESS__HOME = harnessHome;
    const secondUrl = await listen(second);
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `composer-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    const llm = Service.get<LlmSelector>("harness-llm");
    registerAdapters(llm);
    await llm.rebind();
    // An override only takes https, so the entry itself points at the fixture and has the key.
    class SecondService extends (ChatCompletionsLlmService as new () => any) {
      resolveConfig(explicit: any): any {
        return { ...super.resolveConfig(explicit), apiKey: "second-key" };
      }
    }
    llm.registerProvider({
      kind: "llm-provider",
      id: "deepseek",
      models: ["deepseek-flash", "deepseek-v4-pro"],
      fastModels: ["deepseek-v4-pro"],
      defaultModel: "deepseek-flash",
      baseUrl: secondUrl,
      service: SecondService,
    });
  });

  afterAll(async () => {
    await server?.close();
    first.close();
    second.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  const newSession = async (): Promise<string> =>
    (await postJson<{ sessionId: string }>(`${baseUrl}/sessions`, {})).body
      .sessionId;

  const send = (id: string, body: Record<string, unknown>) =>
    postJson<{ message?: string }>(`${baseUrl}/sessions/${id}/messages`, {
      content: `hello ${randomUUID()}`,
      ...body,
    });

  const turnRequests = async (count: number): Promise<Seen[]> => {
    const turns = () => seen.filter((entry) => entry.body.tools);
    return waitFor(async () => turns(), (list) => list.length >= count, 20000);
  };

  const session = async (id: string) =>
    (await request<Record<string, any>>(`${baseUrl}/sessions/${id}`)).body;

  beforeEach(() => (seen.length = 0));

  it("runs each message on the model it names and stores it in the session", async () => {
    const id = await newSession();
    expect((await send(id, { provider: "deepseek", model: "deepseek-v4-pro" })).status).toBe(201);
    let [turn] = await turnRequests(1);
    expect([turn.host, turn.body.model]).toEqual(["second", "deepseek-v4-pro"]);
    // the generic key belongs to the configured provider only
    expect(turn.auth).toBe("Bearer second-key");
    expect(await session(id)).toMatchObject({ provider: "deepseek", model: "deepseek-v4-pro" });

    expect((await send(id, { provider: "custom", model: "alpha" })).status).toBe(201);
    turn = (await turnRequests(2))[1];
    expect([turn.host, turn.body.model]).toEqual(["first", "alpha"]);
  });

  it("keeps the model of each queued message", async () => {
    const id = await newSession();
    await send(id, { provider: "deepseek", model: "deepseek-flash" });
    await send(id, { provider: "deepseek", model: "deepseek-v4-pro" });
    const turns = await turnRequests(2);
    expect(turns.map((turn) => turn.body.model)).toEqual(["deepseek-flash", "deepseek-v4-pro"]);
  });

  it("refuses an unknown provider or model with 400", async () => {
    const id = await newSession();
    for (const body of [
      { provider: "nope", model: "alpha" },
      { provider: "deepseek", model: "nope" },
      { model: 7 },
    ]) {
      const answer = await send(id, body);
      expect(answer.status).toBe(400);
    }
    expect(seen).toHaveLength(0);
  });

  it("sends the fast tier only for a fast-capable model and never stays on for later turns", async () => {
    const id = await newSession();
    for (const fastMode of ["yes", 1, {}]) {
      expect((await send(id, { provider: "deepseek", model: "deepseek-v4-pro", fastMode })).status).toBe(400);
    }
    expect(seen).toHaveLength(0);

    await send(id, { provider: "deepseek", model: "deepseek-v4-pro", fastMode: true });
    expect((await turnRequests(1))[0].body.service_tier).toBe("priority");

    await send(id, { provider: "deepseek", model: "deepseek-flash", fastMode: true });
    expect((await turnRequests(2))[1].body).not.toHaveProperty("service_tier");

    await send(id, { provider: "deepseek", model: "deepseek-v4-pro" });
    expect((await turnRequests(3))[2].body).not.toHaveProperty("service_tier");
  });

  it("sends the chosen effort to the provider and keeps it with the session", async () => {
    const id = await newSession();
    const deepseek = { provider: "deepseek", model: "deepseek-flash" };
    await send(id, { ...deepseek, reasoningEffort: "max" });
    expect((await turnRequests(1))[0].body.reasoning_effort).toBe("max");
    expect(await session(id)).toMatchObject({ reasoningEffort: "max" });

    // a message that names nothing keeps what the session has
    await send(id, {});
    expect((await turnRequests(2))[1].body.reasoning_effort).toBe("max");

    // a pick without an effort goes back to the provider's default
    await send(id, deepseek);
    expect((await turnRequests(3))[2].body).not.toHaveProperty("reasoning_effort");
    expect((await session(id)).reasoningEffort).toBeFalsy();
  });

  it("refuses an effort the provider does not offer", async () => {
    const id = await newSession();
    for (const body of [
      { provider: "deepseek", model: "deepseek-flash", reasoningEffort: "medium" },
      { provider: "custom", model: "alpha", reasoningEffort: "high" },
      { reasoningEffort: 3 },
    ]) {
      expect((await send(id, body)).status).toBe(400);
    }
    expect(seen).toHaveLength(0);
  });

  it("lists the efforts of each provider and sends them to OpenAI too", async () => {
    const listed = (
      await request<Array<{ id: string; efforts?: string[] }>>(`${baseUrl}/ai/providers`)
    ).body;
    expect(listed.find((entry) => entry.id === "deepseek")?.efforts).toEqual(["high", "max"]);
    expect(listed.find((entry) => entry.id === "custom")?.efforts).toBeUndefined();
    const { buildOpenAiRequestBody } = await import("../../../src/backend/core/llm/LlmService");
    expect(
      buildOpenAiRequestBody(
        { provider: "openai", model: "gpt-5" } as never,
        { messages: [], reasoning: { effort: "medium" } }
      )
    ).toMatchObject({ reasoning_effort: "medium" });
  });

  it("runs a subagent on the provider, model and effort of its parent", async () => {
    const id = await newSession();
    await send(id, { provider: "deepseek", model: "deepseek-v4-pro", reasoningEffort: "max" });
    await turnRequests(1);
    const subagents = Service.get<SubagentService>("harness-subagents");
    await subagents.fork({ parentSessionId: id, prompt: "delegated" });
    const child = (await turnRequests(2))[1];
    expect([child.host, child.body.model, child.body.reasoning_effort]).toEqual([
      "second",
      "deepseek-v4-pro",
      "max",
    ]);
  });

  it("keeps the provider and effort in a fork", async () => {
    const id = await newSession();
    const pick = { provider: "deepseek", model: "deepseek-v4-pro", reasoningEffort: "high" };
    await send(id, pick);
    await turnRequests(1);
    const events = await waitFor(
      async () =>
        (await request<Array<{ type: string; id: string }>>(`${baseUrl}/sessions/${id}/events`)).body,
      (list) => list.some((event) => event.type === "turn/end"),
      20000
    );
    const messageId = events.find((event) => event.type === "user/message")!.id;
    const fork = await postJson<{ sessionId: string }>(`${baseUrl}/sessions/${id}/fork`, {
      messageId,
    });
    expect(await session(fork.body.sessionId)).toMatchObject(pick);
  });

  it("remembers the last model by workspace and provider, not by the newest session row", async () => {
    const workspace = await postJson<Record<string, any>>(
      `${baseUrl}/workspaces`,
      { path: workspaceRoot, title: "memory" }
    );
    const workspaceId =
      workspace.body.workspace?.workspaceId ?? workspace.body.workspaceId;
    expect(workspaceId).toBeTruthy();
    const open = async (): Promise<string> =>
      (
        await postJson<{ sessionId: string }>(`${baseUrl}/sessions`, {
          workspaceId,
        })
      ).body.sessionId;
    const send = async (id: string, provider: string, model: string) => {
      const sent = await postJson(`${baseUrl}/sessions/${id}/messages`, {
        content: "hi",
        provider,
        model,
      });
      expect(sent.status).toBeLessThan(300);
    };
    const [older, newer] = [await open(), await open()];

    await send(older, "custom", "alpha");
    await send(newer, "deepseek", "deepseek-v4-pro");
    // Same model again: the session row does not change, the memory must.
    await send(older, "custom", "alpha");

    const last = await request<Record<string, any>>(
      `${baseUrl}/sessions/last-used-models`
    );
    expect(last.body.workspaces[workspaceId]).toEqual({
      provider: "custom",
      model: "alpha",
    });
    expect(last.body.providers).toMatchObject({
      custom: "alpha",
      deepseek: "deepseek-v4-pro",
    });
  });
});
