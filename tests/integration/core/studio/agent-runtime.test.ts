import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { AgentProfile, AgentProfileVersion } from "../../../../src/backend/core/studio/models";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import {
  AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT,
  agentCallName,
  agentCallNames,
  composeAgentSystemPrompt,
} from "../../../../src/shared/agents";
import { withRemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import {
  request,
  resetHarnessProcessState,
  serverUrl,
} from "../../server/server-support";
import { resetStudioWorkflowSingletons } from "../workflow/support";
import {
  ChatCompletionsLlmService,
  registerAdapters,
} from "../../../support/llm-adapters";
import { removeDir } from "../../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

interface Json {
  status: number;
  body: any;
  text: string;
}

interface TestServer {
  server: import("../../../../src/backend/server/bootstrap").HarnessServer;
  baseUrl: string;
}

const seen: Array<{ host: "a" | "b"; body: any }> = [];

function fixture(host: "a" | "b"): Server {
  return createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      seen.push({ host, body: JSON.parse(raw || "{}") });
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        `data: ${JSON.stringify({
          choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
        })}\n\ndata: [DONE]\n\n`
      );
    });
  });
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-agent-runtime-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-agent-runtime-home-"));
const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__BASE_URL",
  "HARNESS__LLM__API_KEY",
  "HARNESS__LLM__MODEL",
  "HARNESS__GUARD",
  "HARNESS__SANDBOX__MODE",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__APPROVAL__TOKEN",
];
const previousEnv = new Map<string, string | undefined>();
let fixtureA: Server;
let fixtureB: Server;
let urlA = "";
let urlB = "";

let dynamicImportCounter = Date.now();

beforeAll(async () => {
  for (const key of ENV_KEYS) previousEnv.set(key, process.env[key]);
  for (const key of Object.keys(process.env)) {
    if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
  }
  fixtureA = fixture("a");
  fixtureB = fixture("b");
  urlA = await listen(fixtureA);
  urlB = await listen(fixtureB);
  process.env.HARNESS__HOME = harnessHome;
  process.env.HARNESS__LLM__PROVIDER = "custom";
  process.env.HARNESS__LLM__BASE_URL = urlA;
  process.env.HARNESS__LLM__API_KEY = "fixture-key";
  process.env.HARNESS__LLM__MODEL = "alpha";
  process.env.HARNESS__GUARD = "auto";
  process.env.HARNESS__SANDBOX__MODE = "workspace-write";
  process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
  delete process.env.HARNESS__AUTH__TOKEN;
  delete process.env.HARNESS__APPROVAL__TOKEN;
});

afterAll(async () => {
  await removeDir(workspaceRoot);
  await removeDir(harnessHome);
  fixtureA?.close();
  fixtureB?.close();
  for (const key of ENV_KEYS) {
    const value = previousEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function call(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<Json> {
  return request(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function createAgent(
  base: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): Promise<any> {
  const res = await call(base, "POST", "/agents", body, headers);
  expect(res.status, res.text).toBe(201);
  return res.body;
}

async function bootServer(options: { withDevice?: boolean } = {}): Promise<TestServer> {
  const { bootstrapHarnessServer } = await import(
    "../../../../src/backend/server/bootstrap"
  );
  dynamicImportCounter += 1;
  const server = await bootstrapHarnessServer({
    persistence: {
      adapter: "ram",
      alias: `agent-runtime-${dynamicImportCounter}-${randomUUID()}`,
    },
    port: 0,
    host: "127.0.0.1",
    profile: "base",
    patchPath: false,
    pluginRoots: [],
    enabledPlugins: [],
  });
  if (options.withDevice) {
    const device = { id: "device-c6", label: "Phone", terminal: false };
    server.app
      .getHttpServer()
      .prependListener("request", (req: any) =>
        withRemoteVisitor(req.headers, device)
      );
  }
  await server.listen();
  return { server, baseUrl: serverUrl(server) };
}

describe("an older row on the file adapter", () => {
  it("an older row is read with its meaning", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-agent-fs-"));
    const alias = `agent-fs-${randomUUID()}`;
    const boot = async () => {
      const adapter = new HarnessFilesystemAdapter(
        { user: "harness", rootDir: root, watch: false },
        alias
      );
      await adapter.initialize();
      Adapter.setCurrent(alias);
      resetStudioWorkflowSingletons();
      return adapter;
    };
    const dispose = async (adapter: HarnessFilesystemAdapter) => {
      await adapter.shutdown();
      Adapter.unregister(alias);
      resetStudioWorkflowSingletons();
    };
    let adapter = await boot();
    try {
      let agents = Service.get<AgentProfileService>("harness-agent-profiles");
      const full = await agents.create({
        name: "Round Trip",
        role: "Reviewer",
        department: "Engineering",
        description: "Reviews changes",
        persona: "Round trip persona",
        replyStyle: "conversational",
        provider: "custom",
        model: "alpha",
        cheapProvider: "custom",
        cheapModel: "alpha",
        fallbackProvider: "custom",
        fallbackModel: "alpha",
        reasoningEffort: "high",
        maxTokens: 3000,
        toolsMode: "only",
        tools: ["fs_read"],
        skills: ["skill-one"],
        approvalMode: "edits",
        useMemory: false,
        projectInstructions: false,
        memory: "notes",
        handoff: "handoff",
      });
      await dispose(adapter);
      adapter = await boot();
      agents = Service.get<AgentProfileService>("harness-agent-profiles");
      const reloaded = await agents.getStored(full.id);
      expect(reloaded).toMatchObject({
        id: full.id,
        name: "Round Trip",
        role: "Reviewer",
        department: "Engineering",
        description: "Reviews changes",
        persona: "Round trip persona",
        replyStyle: "conversational",
        provider: "custom",
        model: "alpha",
        cheapProvider: "custom",
        cheapModel: "alpha",
        fallbackProvider: "custom",
        fallbackModel: "alpha",
        reasoningEffort: "high",
        maxTokens: 3000,
        toolsMode: "only",
        tools: ["fs_read"],
        skills: ["skill-one"],
        approvalMode: "edits",
        useMemory: false,
        projectInstructions: false,
        memory: "notes",
        handoff: "handoff",
      });

      const raw = ModelService.forModel(AgentProfile) as any;
      const now = Date.now();
      const legacy = await raw.create(
        new AgentProfile({
          id: randomUUID(),
          name: "Legacy Row",
          persona: "legacy persona",
          provider: "legacy-provider",
          model: "legacy-model",
          cheapModel: "cheap-model",
          fallbackModel: "fallback-model",
          tools: ["fs_read"],
          settings: { maxTokens: 2048, temperature: 0.2 },
          revision: 0,
          createdAt: now,
          updatedAt: now,
        })
      );
      const legacyEmpty = await raw.create(
        new AgentProfile({
          id: randomUUID(),
          name: "Legacy Empty Tools",
          persona: "legacy empty tools",
          provider: "legacy-provider",
          model: "legacy-model",
          tools: [],
          revision: 0,
          createdAt: now + 1,
          updatedAt: now + 1,
        })
      );

      const view = await agents.getStored(legacy.id);
      expect(view.toolsMode).toBe("only");
      expect(view.cheapProvider).toBe("legacy-provider");
      expect(view.fallbackProvider).toBe("legacy-provider");
      expect(view.maxTokens).toBe(2048);
      expect(view.skills).toEqual([]);
      expect(view.useMemory).toBe(true);
      expect(view.projectInstructions).toBe(true);

      const runtime = await agents.runtimeOf(legacy.id);
      expect(runtime.toolsMode).toBe("only");
      expect(runtime.tools).toEqual(["fs_read"]);
      expect(runtime.route).toEqual({
        provider: "legacy-provider",
        model: "legacy-model",
      });
      expect(runtime.reserves).toEqual([
        { provider: "legacy-provider", model: "cheap-model" },
        { provider: "legacy-provider", model: "fallback-model" },
      ]);
      expect(runtime.maxTokens).toBe(2048);

      const emptyRuntime = await agents.runtimeOf(legacyEmpty.id);
      expect(emptyRuntime.toolsMode).toBe("only");
      expect(emptyRuntime.tools).toEqual([]);

      // Reading fills in memory and never rewrites the row on disk.
      const stored = await raw.read(legacy.id);
      expect(stored.toolsMode).toBeUndefined();
      expect(stored.cheapProvider).toBeUndefined();
      expect(stored.maxTokens).toBeUndefined();

      // Clearing the limit of an older row also drops the setting it came from.
      const cleared = await agents.update(legacy.id, {
        maxTokens: null as any,
      });
      expect(cleared.maxTokens).toBeUndefined();
      expect((await agents.runtimeOf(legacy.id)).maxTokens).toBeUndefined();
    } finally {
      await dispose(adapter);
      await removeDir(root);
    }
  });
});

describe("agent runtime over the real server", () => {
  let server: TestServer["server"];
  let base = "";
  let selector: LlmSelector;
  let service: AgentProfileService;

  beforeAll(async () => {
    const booted = await bootServer();
    server = booted.server;
    base = booted.baseUrl;
    selector = Service.get<LlmSelector>("harness-llm");
    registerAdapters(selector);
    await selector.rebind();
    class FixtureBService extends (ChatCompletionsLlmService as new () => any) {
      resolveConfig(explicit: any): any {
        return { ...super.resolveConfig(explicit), apiKey: "fixture-key" };
      }
    }
    selector.registerProvider({
      kind: "llm-provider",
      id: "custom",
      models: ["alpha", "alpha-two"],
      defaultModel: "alpha",
    });
    selector.registerProvider({
      kind: "llm-provider",
      id: "fixture-b",
      models: ["b-model"],
      defaultModel: "b-model",
      baseUrl: urlB,
      service: FixtureBService,
    });
    service = Service.get<AgentProfileService>("harness-agent-profiles");
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
  });

  it("the published version is what runs", async () => {
    const agent = await createAgent(base, {
      name: "C1 Agent",
      persona: "draft one",
      provider: "custom",
      model: "alpha",
    });
    const draft = await service.runtimeOf(agent.id);
    expect(draft.revision).toBeUndefined();
    expect(draft.systemPrompt).toBe("draft one");
    expect((await call(base, "GET", `/agents/${agent.id}`)).body).toMatchObject({
      state: "draft",
      callName: "c1-agent",
    });

    const v1 = await call(base, "POST", `/agents/${agent.id}/publish`);
    expect(v1.status, v1.text).toBe(201);
    expect((await call(base, "GET", `/agents/${agent.id}`)).body.state).toBe(
      "published"
    );
    await call(base, "PATCH", `/agents/${agent.id}`, { persona: "draft two" });
    expect((await call(base, "GET", `/agents/${agent.id}`)).body.state).toBe(
      "changed"
    );

    const published = await service.runtimeOf(agent.id);
    expect(published.revision).toBe(1);
    expect(published.systemPrompt).toBe("draft one");
    const asked = await service.runtimeOf(agent.id, 1);
    expect(asked.revision).toBe(1);
    expect(asked.systemPrompt).toBe("draft one");

    const v2 = await call(base, "POST", `/agents/${agent.id}/publish`);
    expect(v2.status, v2.text).toBe(201);
    expect(v2.body.revision).toBe(2);
    expect((await call(base, "GET", `/agents/${agent.id}`)).body.state).toBe(
      "published"
    );
    const next = await service.runtimeOf(agent.id);
    expect(next.revision).toBe(2);
    expect(next.systemPrompt).toBe("draft two");

    await expect(service.runtimeOf(agent.id, 9)).rejects.toMatchObject({
      code: 404,
    });
  });

  it("an empty model follows the default", async () => {
    const agent = await createAgent(base, {
      name: "C2 Agent",
      persona: "empty model",
    });
    expect(agent.provider).toBe("");
    expect(agent.model).toBe("");
    const stored = await call(base, "GET", `/agents/${agent.id}`);
    expect(stored.status).toBe(200);
    expect(stored.body.provider).toBe("");
    expect(stored.body.model).toBe("");

    const first = await service.runtimeOf(agent.id);
    expect(first.route).toEqual({ provider: "custom", model: "alpha" });

    selector.setDefaultSelection({ provider: "fixture-b", model: "b-model" });
    try {
      const second = await service.runtimeOf(agent.id);
      expect(second.route).toEqual({
        provider: "fixture-b",
        model: "b-model",
      });
    } finally {
      selector.setDefaultSelection();
    }

    const before = (await call(base, "GET", "/agents")).body.length;
    for (const body of [
      { name: "half pair", provider: "custom" },
      { name: "half pair", model: "alpha" },
    ]) {
      const res = await call(base, "POST", "/agents", body);
      expect(res.status, res.text).toBe(400);
    }
    expect((await call(base, "GET", "/agents")).body.length).toBe(before);
  });

  it("one system text in one order", async () => {
    const agent = await createAgent(base, {
      name: "C3 Agent",
      persona: "Persona line.",
      replyStyle: "conversational",
      memory: "Notes here",
      handoff: "Handoff here",
      provider: "custom",
      model: "alpha",
    });
    const expected = [
      "Persona line.",
      AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT,
      "Instructions:\nCall the reviewer first.",
      "Memory:\nNotes here",
      "Handoff:\nHandoff here",
    ].join("\n\n");
    expect(
      composeAgentSystemPrompt({
        persona: "Persona line.",
        replyStyle: "conversational",
        placeInstructions: "Call the reviewer first.",
        memory: "Notes here",
        handoff: "Handoff here",
      })
    ).toBe(expected);
    expect(
      composeAgentSystemPrompt({
        persona: "Persona line.",
        replyStyle: "conversational",
        placeInstructions: "   ",
        memory: "Notes here",
        handoff: "",
      })
    ).toBe(
      [
        "Persona line.",
        AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT,
        "Memory:\nNotes here",
      ].join("\n\n")
    );
    expect(composeAgentSystemPrompt({ persona: "Only persona" })).toBe(
      "Only persona"
    );
    expect(
      composeAgentSystemPrompt({ replyStyle: "conversational" })
    ).toBe(AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT);

    const runtime = await service.runtimeOf(agent.id);
    expect(runtime.systemPrompt).toBe(
      [
        "Persona line.",
        AGENT_CONVERSATIONAL_REPLY_STYLE_TEXT,
        "Memory:\nNotes here",
        "Handoff:\nHandoff here",
      ].join("\n\n")
    );
  });

  it("the test goes to the provider of the agent", async () => {
    const agent = await createAgent(base, {
      name: "C4 Agent",
      persona: "Published persona",
      provider: "fixture-b",
      model: "b-model",
      reasoningEffort: "high",
      maxTokens: 3000,
    });
    const published = await call(base, "POST", `/agents/${agent.id}/publish`);
    expect(published.status, published.text).toBe(201);
    const edited = await call(base, "PATCH", `/agents/${agent.id}`, {
      persona: "Draft persona",
    });
    expect(edited.status, edited.text).toBe(200);

    seen.length = 0;
    const res = await call(base, "POST", `/agents/${agent.id}/test`, {
      input: "hello bench",
    });
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({
      agentProfileId: agent.id,
      provider: "fixture-b",
      model: "b-model",
      output: "ok",
    });
    const callsB = seen.filter((entry) => entry.host === "b");
    const callsA = seen.filter((entry) => entry.host === "a");
    expect(callsB).toHaveLength(1);
    expect(callsA).toHaveLength(0);
    expect(callsB[0].body.model).toBe("b-model");
    expect(callsB[0].body.max_tokens).toBe(3000);
    const systemText = JSON.stringify(callsB[0].body.messages);
    expect(systemText).toContain("Draft persona");
    expect(systemText).not.toContain("Published persona");

    const costRows = Service.get<any>("harness-cost").rows();
    const row = costRows.find(
      (entry: any) => entry.blockId === `test-bench:${agent.id}`
    );
    expect(row, JSON.stringify(costRows)).toBeTruthy();
    expect(row).toMatchObject({
      provider: "fixture-b",
      model: "b-model",
      agentId: agent.id,
    });

    // Same provider as the application, another model: the answer and the cost
    // name the model that was asked, not the model of the active client.
    const sameProvider = await createAgent(base, {
      name: "C4 same provider",
      persona: "Same provider persona",
      provider: "custom",
      model: "alpha-two",
    });
    seen.length = 0;
    const sameRes = await call(base, "POST", `/agents/${sameProvider.id}/test`, {
      input: "hello same provider",
    });
    expect(sameRes.status, sameRes.text).toBe(201);
    expect(sameRes.body).toMatchObject({
      agentProfileId: sameProvider.id,
      provider: "custom",
      model: "alpha-two",
      output: "ok",
    });
    const sameCallsA = seen.filter((entry) => entry.host === "a");
    expect(sameCallsA).toHaveLength(1);
    expect(sameCallsA[0].body.model).toBe("alpha-two");
    const sameRow = Service.get<any>("harness-cost")
      .rows()
      .find(
        (entry: any) => entry.blockId === `test-bench:${sameProvider.id}`
      );
    expect(sameRow, JSON.stringify(Service.get<any>("harness-cost").rows())).toBeTruthy();
    expect(sameRow).toMatchObject({
      provider: "custom",
      model: "alpha-two",
      agentId: sameProvider.id,
    });
  });

  it("a wider mode asks for the check", async () => {
    const secret = "c5-approval-token";
    process.env.HARNESS__APPROVAL__TOKEN = secret;
    try {
      const before = (await call(base, "GET", "/agents")).body.length;
      const denied = await call(base, "POST", "/agents", {
        name: "C5 full denied",
        persona: "persona",
        approvalMode: "full",
      });
      expect(denied.status, denied.text).toBe(401);
      expect((await call(base, "GET", "/agents")).body.length).toBe(before);

      const stored = await call(
        base,
        "POST",
        "/agents",
        {
          name: "C5 full ok",
          persona: "persona",
          approvalMode: "full",
        },
        { "x-harness-approval-token": secret }
      );
      expect(stored.status, stored.text).toBe(201);
      expect(stored.body.approvalMode).toBe("full");

      const safe = await createAgent(base, {
        name: "C5 safe",
        persona: "persona",
        approvalMode: "edits",
      });
      const widen = await call(base, "PATCH", `/agents/${safe.id}`, {
        approvalMode: "auto",
      });
      expect(widen.status, widen.text).toBe(401);
      expect(
        (await call(base, "GET", `/agents/${safe.id}`)).body.approvalMode
      ).toBe("edits");
      const widened = await call(
        base,
        "PATCH",
        `/agents/${safe.id}`,
        { approvalMode: "auto" },
        { "x-harness-approval-token": secret }
      );
      expect(widened.status, widened.text).toBe(200);
      expect(widened.body.approvalMode).toBe("auto");

      const fullPublished = await createAgent(
        base,
        {
          name: "C5 restore",
          persona: "persona",
          approvalMode: "full",
        },
        { "x-harness-approval-token": secret }
      );
      const published = await call(
        base,
        "POST",
        `/agents/${fullPublished.id}/publish`
      );
      expect(published.status, published.text).toBe(201);
      const narrowed = await call(base, "PATCH", `/agents/${fullPublished.id}`, {
        approvalMode: "edits",
        persona: "draft changed after publish",
      });
      expect(narrowed.status, narrowed.text).toBe(200);
      const restoreDenied = await call(
        base,
        "POST",
        `/agents/${fullPublished.id}/versions/1/restore`
      );
      expect(restoreDenied.status, restoreDenied.text).toBe(401);
      expect(
        (await call(base, "GET", `/agents/${fullPublished.id}`)).body
          .approvalMode
      ).toBe("edits");
      const restored = await call(
        base,
        "POST",
        `/agents/${fullPublished.id}/versions/1/restore`,
        undefined,
        { "x-harness-approval-token": secret }
      );
      expect(restored.status, restored.text).toBe(201);
      expect(restored.body.approvalMode).toBe("full");
      expect(restored.body.persona).toBe("persona");
    } finally {
      delete process.env.HARNESS__APPROVAL__TOKEN;
    }
  });

  it("publish without a change is refused", async () => {
    const agent = await createAgent(base, {
      name: "C7 Agent",
      persona: "persona",
      provider: "custom",
      model: "alpha",
      department: "Engineering",
    });
    const first = await call(base, "POST", `/agents/${agent.id}/publish`);
    expect(first.status, first.text).toBe(201);
    const again = await call(base, "POST", `/agents/${agent.id}/publish`);
    expect(again.status, again.text).toBe(409);
    const dept = await call(base, "PATCH", `/agents/${agent.id}`, {
      department: "Operations",
    });
    expect(dept.status, dept.text).toBe(200);
    const afterDepartment = await call(
      base,
      "POST",
      `/agents/${agent.id}/publish`
    );
    expect(afterDepartment.status, afterDepartment.text).toBe(409);

    const empty = await createAgent(base, {
      name: "C7 Empty",
      persona: "   ",
    });
    const invalid = await call(base, "POST", `/agents/${empty.id}/publish`);
    expect(invalid.status, invalid.text).toBe(422);

    const raw = ModelService.forModel(AgentProfile) as any;
    const versions = ModelService.forModel(AgentProfileVersion) as any;
    const id = randomUUID();
    const now = Date.now();
    const settings = { maxTokens: 2048, temperature: 0.2 };
    await raw.create(
      new AgentProfile({
        id,
        name: "C7 Legacy",
        description: "legacy",
        persona: "Legacy persona",
        provider: "custom",
        model: "alpha",
        cheapModel: "alpha",
        fallbackModel: "alpha",
        tools: ["fs_read"],
        memory: "m",
        handoff: "h",
        settings,
        revision: 1,
        publishedRevision: 1,
        contentHash: "stale-hash",
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
      })
    );
    await versions.create(
      new AgentProfileVersion({
        id: `${id}:v1`,
        agentProfileId: id,
        revision: 1,
        contentHash: "stale-hash",
        snapshot: {
          name: "C7 Legacy",
          description: "legacy",
          persona: "Legacy persona",
          provider: "custom",
          model: "alpha",
          cheapModel: "alpha",
          fallbackModel: "alpha",
          tools: ["fs_read"],
          memory: "m",
          handoff: "h",
          settings,
        },
        createdAt: now,
      })
    );
    const legacyPublish = await call(base, "POST", `/agents/${id}/publish`);
    expect(legacyPublish.status, legacyPublish.text).toBe(409);
  });

  it("every field has its limit", async () => {
    const before = (await call(base, "GET", "/agents")).body.length;
    const cases: Array<{ label: string; body: Record<string, unknown>; field: string }> = [
      { label: "name long", body: { name: "n".repeat(161) }, field: "name" },
      { label: "name type", body: { name: 12 }, field: "name" },
      { label: "name empty", body: { name: "  " }, field: "name" },
      { label: "role long", body: { name: "ok", role: "r".repeat(81) }, field: "role" },
      { label: "role newline", body: { name: "ok", role: "a\nb" }, field: "role" },
      { label: "role type", body: { name: "ok", role: 4 }, field: "role" },
      {
        label: "description long",
        body: { name: "ok", description: "d".repeat(161) },
        field: "description",
      },
      {
        label: "description type",
        body: { name: "ok", description: 4 },
        field: "description",
      },
      {
        label: "description newline",
        body: { name: "ok", description: "a\rb" },
        field: "description",
      },
      {
        label: "department long",
        body: { name: "ok", department: "d".repeat(41) },
        field: "department",
      },
      {
        label: "department newline",
        body: { name: "ok", department: "a\nb" },
        field: "department",
      },
      {
        label: "department type",
        body: { name: "ok", department: 4 },
        field: "department",
      },
      {
        label: "persona long",
        body: { name: "ok", persona: "p".repeat(50_001) },
        field: "persona",
      },
      { label: "persona type", body: { name: "ok", persona: 5 }, field: "persona" },
      {
        label: "memory long",
        body: { name: "ok", memory: "m".repeat(20_001) },
        field: "memory",
      },
      { label: "memory type", body: { name: "ok", memory: 4 }, field: "memory" },
      {
        label: "handoff long",
        body: { name: "ok", handoff: "h".repeat(20_001) },
        field: "handoff",
      },
      { label: "handoff type", body: { name: "ok", handoff: [] }, field: "handoff" },
      {
        label: "provider long",
        body: { name: "ok", provider: "p".repeat(121), model: "m" },
        field: "provider",
      },
      {
        label: "model long",
        body: { name: "ok", provider: "p", model: "m".repeat(201) },
        field: "model",
      },
      { label: "provider type", body: { name: "ok", provider: 5 }, field: "provider" },
      { label: "model type", body: { name: "ok", model: 5 }, field: "model" },
      {
        label: "provider alone",
        body: { name: "ok", provider: "p" },
        field: "provider",
      },
      {
        label: "model alone",
        body: { name: "ok", model: "m" },
        field: "model",
      },
      {
        label: "cheap provider alone",
        body: { name: "ok", cheapProvider: "p" },
        field: "cheapModel",
      },
      {
        label: "cheap model alone",
        body: { name: "ok", cheapModel: "m" },
        field: "cheapProvider",
      },
      {
        label: "fallback provider alone",
        body: { name: "ok", fallbackProvider: "p" },
        field: "fallbackModel",
      },
      {
        label: "fallback model alone",
        body: { name: "ok", fallbackModel: "m" },
        field: "fallbackProvider",
      },
      {
        label: "cheap provider long",
        body: {
          name: "ok",
          cheapProvider: "p".repeat(121),
          cheapModel: "m",
        },
        field: "cheapProvider",
      },
      {
        label: "cheap model long",
        body: {
          name: "ok",
          cheapProvider: "p",
          cheapModel: "m".repeat(201),
        },
        field: "cheapModel",
      },
      {
        label: "fallback provider long",
        body: {
          name: "ok",
          fallbackProvider: "p".repeat(121),
          fallbackModel: "m",
        },
        field: "fallbackProvider",
      },
      {
        label: "fallback model long",
        body: {
          name: "ok",
          fallbackProvider: "p",
          fallbackModel: "m".repeat(201),
        },
        field: "fallbackModel",
      },
      {
        label: "cheap provider type",
        body: { name: "ok", cheapProvider: 5, cheapModel: "m" },
        field: "cheapProvider",
      },
      {
        label: "fallback model type",
        body: { name: "ok", fallbackProvider: "p", fallbackModel: 5 },
        field: "fallbackModel",
      },
      {
        label: "settings type",
        body: { name: "ok", settings: [] },
        field: "settings",
      },
      {
        label: "reasoning effort long",
        body: { name: "ok", reasoningEffort: "e".repeat(65) },
        field: "reasoningEffort",
      },
      {
        label: "reasoning effort space",
        body: { name: "ok", reasoningEffort: "high max" },
        field: "reasoningEffort",
      },
      {
        label: "reasoning effort type",
        body: { name: "ok", reasoningEffort: 1 },
        field: "reasoningEffort",
      },
      { label: "max tokens zero", body: { name: "ok", maxTokens: 0 }, field: "maxTokens" },
      {
        label: "max tokens over",
        body: { name: "ok", maxTokens: 4097 },
        field: "maxTokens",
      },
      {
        label: "max tokens float",
        body: { name: "ok", maxTokens: 1.5 },
        field: "maxTokens",
      },
      {
        label: "max tokens type",
        body: { name: "ok", maxTokens: "5" },
        field: "maxTokens",
      },
      {
        label: "tools mode unknown",
        body: { name: "ok", toolsMode: "some" },
        field: "toolsMode",
      },
      {
        label: "tools mode type",
        body: { name: "ok", toolsMode: 1 },
        field: "toolsMode",
      },
      {
        label: "tools too many",
        body: {
          name: "ok",
          tools: Array.from({ length: 501 }, (_, index) => `t${index}`),
        },
        field: "tools",
      },
      { label: "tools type", body: { name: "ok", tools: "fs_read" }, field: "tools" },
      {
        label: "tools entry type",
        body: { name: "ok", tools: [1] },
        field: "tools",
      },
      {
        label: "skills too many",
        body: {
          name: "ok",
          skills: Array.from({ length: 201 }, (_, index) => `s${index}`),
        },
        field: "skills",
      },
      { label: "skills type", body: { name: "ok", skills: {} }, field: "skills" },
      {
        label: "approval mode unknown",
        body: { name: "ok", approvalMode: "ask" },
        field: "approvalMode",
      },
      {
        label: "approval mode type",
        body: { name: "ok", approvalMode: 5 },
        field: "approvalMode",
      },
      {
        label: "use memory type",
        body: { name: "ok", useMemory: "yes" },
        field: "useMemory",
      },
      {
        label: "project instructions type",
        body: { name: "ok", projectInstructions: 1 },
        field: "projectInstructions",
      },
      {
        label: "reply style unknown",
        body: { name: "ok", replyStyle: "formal" },
        field: "replyStyle",
      },
      {
        label: "reply style type",
        body: { name: "ok", replyStyle: 5 },
        field: "replyStyle",
      },
      {
        label: "unknown field",
        body: { name: "ok", bogus: true },
        field: "bogus",
      },
      {
        label: "avatar",
        body: { name: "ok", avatar: { url: "x" } },
        field: "avatar",
      },
    ];
    for (const entry of cases) {
      const res = await call(base, "POST", "/agents", entry.body);
      expect(res.status, `${entry.label}: ${res.text}`).toBe(400);
      expect(res.text, entry.label).toContain(entry.field);
    }
    expect((await call(base, "GET", "/agents")).body.length).toBe(before);

    const raw = ModelService.forModel(AgentProfile) as any;
    const longDescription = "d".repeat(5000);
    const id = randomUUID();
    const now = Date.now();
    await raw.create(
      new AgentProfile({
        id,
        name: "Old long description",
        description: longDescription,
        persona: "persona",
        provider: "custom",
        model: "alpha",
        tools: [],
        revision: 0,
        createdAt: now,
        updatedAt: now,
      })
    );
    const renamed = await call(base, "PATCH", `/agents/${id}`, {
      name: "Old long description renamed",
    });
    expect(renamed.status, renamed.text).toBe(200);
    expect(renamed.body.description).toBe(longDescription);
    const edited = await call(base, "PATCH", `/agents/${id}`, {
      description: longDescription,
    });
    expect(edited.status, edited.text).toBe(400);
  });

  it("two edits at once are both kept", async () => {
    for (let index = 0; index < 20; index += 1) {
      const agent = await createAgent(base, {
        name: `C10 Agent ${index}`,
        persona: "persona",
        provider: "custom",
        model: "alpha",
      });
      const [first, second] = await Promise.all([
        call(base, "PATCH", `/agents/${agent.id}`, {
          description: `description ${index}`,
        }),
        call(base, "PATCH", `/agents/${agent.id}`, {
          department: `department ${index}`,
        }),
      ]);
      expect(first.status, first.text).toBe(200);
      expect(second.status, second.text).toBe(200);
      const read = await call(base, "GET", `/agents/${agent.id}`);
      expect(read.body.description).toBe(`description ${index}`);
      expect(read.body.department).toBe(`department ${index}`);
    }
  });

  it("an agent of a team is not deleted", async () => {
    const agent = await createAgent(base, {
      name: "C11 Agent",
      persona: "persona",
      provider: "custom",
      model: "alpha",
    });
    const published = await call(base, "POST", `/agents/${agent.id}/publish`);
    expect(published.status, published.text).toBe(201);
    for (const name of ["Team One", "Team Two"]) {
      const team = await call(base, "POST", "/hierarchies", {
        name,
        rootAgentId: agent.id,
        namespace: `c11-${randomUUID()}`,
      });
      expect(team.status, team.text).toBe(201);
    }
    const denied = await call(base, "DELETE", `/agents/${agent.id}`);
    expect(denied.status, denied.text).toBe(409);
    expect(denied.text).toContain("Team One");
    expect(denied.text).toContain("Team Two");
    expect((await call(base, "GET", `/agents/${agent.id}`)).status).toBe(200);

    const free = await createAgent(base, {
      name: "C11 Free",
      persona: "persona",
      provider: "custom",
      model: "alpha",
    });
    const freePublished = await call(base, "POST", `/agents/${free.id}/publish`);
    expect(freePublished.status, freePublished.text).toBe(201);
    const removed = await call(base, "DELETE", `/agents/${free.id}`);
    expect(removed.status, removed.text).toBe(200);
    expect(removed.body).toEqual({ id: free.id, removed: true });
    const versions = ModelService.forModel(AgentProfileVersion);
    const rows = (await versions.select().execute()) as AgentProfileVersion[];
    expect(rows.some((row) => row.agentProfileId === free.id)).toBe(false);
    expect((await call(base, "GET", `/agents/${free.id}`)).status).toBe(404);
  });

  it("an empty model still runs everywhere", async () => {
    const agent = await createAgent(base, {
      name: "C13 Empty",
      persona: "C13 persona",
    });
    const stored = await call(base, "GET", `/agents/${agent.id}`);
    expect(stored.status).toBe(200);
    expect(stored.body.provider).toBe("");
    expect(stored.body.model).toBe("");

    seen.length = 0;
    const run = await call(base, "POST", "/agents/runs", {
      rootAgentId: agent.id,
      prompt: "hello team",
      wait: true,
    });
    expect(run.status, run.text).toBe(201);
    expect(run.body.status).toBe("done");
    const teamCalls = seen.filter((entry) => entry.host === "a");
    expect(teamCalls.length).toBeGreaterThan(0);
    expect(teamCalls[teamCalls.length - 1].body.model).toBe("alpha");

    seen.length = 0;
    const workflow = await call(base, "POST", "/workflows", {
      name: "C13 workflow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          {
            id: "agent",
            kind: "agent",
            agentId: agent.id,
            prompt: "run {{input}}",
          },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "agent" },
          { from: "agent", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    expect(workflow.status, workflow.text).toBe(201);
    const workflowRun = await call(
      base,
      "POST",
      `/workflows/${workflow.body.id}/run`,
      { input: "hello workflow", wait: true }
    );
    expect(workflowRun.status, workflowRun.text).toBe(201);
    expect(workflowRun.body.status).toBe("succeeded");
    const blockCalls = seen.filter((entry) => entry.host === "a");
    expect(blockCalls).toHaveLength(1);
    expect(blockCalls[0].body.model).toBe("alpha");
  });

  it("call names drop accents and tell equal names apart", () => {
    expect(agentCallName("Code Reviewer")).toBe("code-reviewer");
    expect(agentCallName("  Revisão   Técnica!! ")).toBe("revisao-tecnica");
    expect(agentCallName("   ")).toBe("agent");
    const names = agentCallNames([
      { id: "aaaa1111", name: "Reviewer", createdAt: 2 },
      { id: "bbbb2222", name: "Reviewer", createdAt: 1 },
    ]);
    expect(names.get("bbbb2222")).toBe("reviewer");
    expect(names.get("aaaa1111")).toBe("reviewer-aaaa");
  });
});

describe("agent approval mode over a remote device", () => {
  let server: TestServer["server"];
  let base = "";

  beforeAll(async () => {
    const booted = await bootServer({ withDevice: true });
    server = booted.server;
    base = booted.baseUrl;
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
  });

  it("a device never stores a mode over its ceiling", async () => {
    const before = (await call(base, "GET", "/agents")).body.length;
    const full = await call(base, "POST", "/agents", {
      name: "Device full",
      persona: "persona",
      approvalMode: "full",
    });
    expect(full.status, full.text).toBe(403);
    expect((await call(base, "GET", "/agents")).body.length).toBe(before);

    const auto = await call(base, "POST", "/agents", {
      name: "Device auto",
      persona: "persona",
      approvalMode: "auto",
    });
    expect(auto.status, auto.text).toBe(201);
    expect(auto.body.approvalMode).toBe("auto");

    const patch = await call(base, "PATCH", `/agents/${auto.body.id}`, {
      approvalMode: "full",
    });
    expect(patch.status, patch.text).toBe(403);
    expect(
      (await call(base, "GET", `/agents/${auto.body.id}`)).body.approvalMode
    ).toBe("auto");

    const service = Service.get<AgentProfileService>("harness-agent-profiles");
    const aboveCeiling = await service.create({
      name: "Device full version",
      persona: "persona",
      approvalMode: "full",
    });
    const published = await service.publish(aboveCeiling.id);
    expect(published.revision).toBe(1);
    const narrowed = await call(base, "PATCH", `/agents/${aboveCeiling.id}`, {
      approvalMode: "edits",
    });
    expect(narrowed.status, narrowed.text).toBe(200);
    const restore = await call(
      base,
      "POST",
      `/agents/${aboveCeiling.id}/versions/1/restore`
    );
    expect(restore.status, restore.text).toBe(403);
    expect(
      (await call(base, "GET", `/agents/${aboveCeiling.id}`)).body
        .approvalMode
    ).toBe("edits");
  });
});

describe("the /agents routes ask who calls", () => {
  it("the routes ask who calls", async () => {
    process.env.HARNESS__AUTH__TOKEN = "c12-token";
    let booted = await bootServer();
    try {
      const routes: Array<[string, string, unknown?]> = [
        ["GET", "/agents"],
        ["POST", "/agents", { name: "C12 token", persona: "p" }],
        ["GET", "/agents/id"],
        ["PATCH", "/agents/id", { name: "x" }],
        ["DELETE", "/agents/id"],
        ["POST", "/agents/id/publish"],
        ["GET", "/agents/id/versions"],
        ["GET", "/agents/id/versions/1"],
        ["POST", "/agents/id/versions/1/restore"],
        ["POST", "/agents/id/test", { input: "hi" }],
      ];
      for (const [method, path, body] of routes) {
        const res = await call(booted.baseUrl, method, path, body);
        expect(res.status, `${method} ${path}: ${res.text}`).toBe(401);
      }
    } finally {
      await booted.server.close();
      resetHarnessProcessState();
      delete process.env.HARNESS__AUTH__TOKEN;
    }

    booted = await bootServer();
    try {
      const selector = Service.get<LlmSelector>("harness-llm");
      registerAdapters(selector);
      await selector.rebind();
      const agent = await createAgent(booted.baseUrl, {
        name: "C12 Agent",
        persona: "p",
        provider: "custom",
        model: "alpha",
      });
      const published = await call(
        booted.baseUrl,
        "POST",
        `/agents/${agent.id}/publish`
      );
      expect(published.status, published.text).toBe(201);
      const calls: Array<[string, string, unknown?]> = [
        ["GET", "/agents"],
        ["POST", "/agents", { name: "C12 second", persona: "p" }],
        ["GET", `/agents/${agent.id}`],
        ["PATCH", `/agents/${agent.id}`, { description: "ok" }],
        ["POST", `/agents/${agent.id}/test`, { input: "hi" }],
        ["POST", `/agents/${agent.id}/versions/1/restore`],
        ["GET", `/agents/${agent.id}/versions`],
        ["GET", `/agents/${agent.id}/versions/1`],
        ["DELETE", `/agents/${agent.id}`],
      ];
      for (const [method, path, body] of calls) {
        const res = await call(booted.baseUrl, method, path, body);
        expect(res.status, `${method} ${path}: ${res.text}`).toBeLessThan(300);
      }
    } finally {
      await booted.server.close();
      resetHarnessProcessState();
    }
  });
});
