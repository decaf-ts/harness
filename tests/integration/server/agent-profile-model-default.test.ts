import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ModelService, Service } from "@decaf-ts/core";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { AgentProfile } from "../../../src/backend/core/studio/models";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  bootHarness,
  postJson,
  request,
  serverUrl,
} from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-agent-profile-model-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-agent-profile-model-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface AgentProfileView {
  id: string;
  name: string;
  model?: string;
}

interface TaskView {
  id: string;
  title: string;
  agentProfileId?: string;
  runId?: string;
  sessionId?: string;
}

interface TaskRouteView {
  taskId: string;
  target: string;
  status: "routed" | "linked";
  agentProfileId?: string;
  runId?: string;
  sessionId?: string;
  runStatus?: string;
}

interface AgenticRunView {
  runId: string;
  status: string;
  error?: string;
}

describe("SAA-3774/SAA-3775 agent profile model default and route defense", () => {
  let server: HarnessServer;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `agent-profile-model-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);

    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.HARNESS__HOME;
  });

  it("stores an empty model pair empty and its routed run completes on the default", async () => {
    const selector = Service.get<LlmSelector>("harness-llm");
    const serverModel = selector.modelName;
    expect(serverModel).toBeTruthy();

    const created = await postJson<AgentProfileView>(`${baseUrl}/agents`, {
      name: "Defaulted Model",
    });
    expect(created.status).toBe(201);
    expect(created.body.provider).toBe("");
    expect(created.body.model).toBe("");

    const task = await postJson<TaskView>(`${baseUrl}/tasks`, {
      title: "P9-E default model routed run",
    });
    expect(task.status).toBe(201);

    const routed = await postJson<TaskRouteView>(
      `${baseUrl}/tasks/${task.body.id}/route`,
      { target: "agent", agentProfileId: created.body.id, wait: true }
    );
    expect(routed.status).toBe(201);
    expect(routed.body).toMatchObject({
      taskId: task.body.id,
      target: "agent",
      status: "routed",
      agentProfileId: created.body.id,
      runStatus: "done",
    });
    expect(typeof routed.body.runId).toBe("string");

    const run = await request<AgenticRunView>(
      `${baseUrl}/agents/runs/${encodeURIComponent(
        routed.body.runId as string
      )}`
    );
    expect(run.status).toBe(200);
    expect(run.body.status).toBe("done");
    expect(run.body.error).toBeUndefined();

    const persisted = await request<TaskView>(
      `${baseUrl}/tasks/${task.body.id}`
    );
    expect(persisted.body.agentProfileId).toBe(created.body.id);
    expect(persisted.body.runId).toBe(routed.body.runId);
  });

  it("runs a legacy empty-model profile on the default model and never answers 500", async () => {
    // Write the row directly through the repository so it bypasses create
    // validation, reproducing a profile persisted before this change.
    const profiles = ModelService.forModel(AgentProfile);
    const now = Date.now();
    const legacy = await profiles.create(
      new AgentProfile({
        id: randomUUID(),
        name: "Legacy No Model",
        persona: "legacy profile",
        model: "",
        tools: [],
        revision: 0,
        createdAt: now,
        updatedAt: now,
      })
    );
    expect(legacy.model).toBe("");

    const stored = await request<AgentProfileView>(
      `${baseUrl}/agents/${legacy.id}`
    );
    expect(stored.status).toBe(200);
    expect(stored.body.model).toBe("");

    const task = await postJson<TaskView>(`${baseUrl}/tasks`, {
      title: "Legacy empty model route",
    });
    expect(task.status).toBe(201);

    const routed = await postJson<TaskRouteView>(
      `${baseUrl}/tasks/${task.body.id}/route`,
      { target: "agent", agentProfileId: legacy.id, wait: true }
    );
    expect(routed.status).toBe(201);
    expect(routed.body).toMatchObject({
      target: "agent",
      status: "routed",
      agentProfileId: legacy.id,
      runStatus: "done",
    });

    const persisted = await request<TaskView>(
      `${baseUrl}/tasks/${task.body.id}`
    );
    expect(persisted.body.agentProfileId).toBe(legacy.id);
    expect(persisted.body.runId).toBe(routed.body.runId);
  });
});
