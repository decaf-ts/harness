import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type {
  LlmOfflineResponse,
  LlmRequest,
} from "../../../../src/backend/core/llm/LlmService";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import type { AgentProfileView } from "../../../../src/backend/core/studio/types";
import type { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { removeDir } from "../../../unit/core/tools/support";
import {
  bootHarness,
  postJson,
  request,
  serverUrl,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = mkdtempSync(join(tmpdir(), "harness-run-folder-"));
const serverRoot = join(root, "server-folder");
const workspacePath = join(root, "workspace");
const harnessHome = join(root, "home");
mkdirSync(serverRoot, { recursive: true });
mkdirSync(workspacePath, { recursive: true });
mkdirSync(harnessHome, { recursive: true });

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__SANDBOX__MODE = "workspace-write";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = serverRoot;
process.env.HARNESS__WORKSPACES__ROOTS = root;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function createProfileBody(name: string, persona: string): Record<string, any> {
  return {
    name,
    persona,
    provider: "mock",
    model: "mock-model",
    tools: ["fs_write"],
    settings: {},
  };
}

describe("run folder (real server)", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let rootProfile: AgentProfileView;
  let childProfile: AgentProfileView;
  let workspaceId = "";

  async function createProfile(
    body: Record<string, any>
  ): Promise<AgentProfileView> {
    const response = await postJson<AgentProfileView>(
      `${baseUrl}/agents`,
      body
    );
    expect(response.status).toBe(201);
    return response.body;
  }

  async function runScripted(
    script: (delegateToolName: string) => LlmOfflineResponse[],
    runRequest: Record<string, any>
  ): Promise<{ status: number; view: AgenticRunView; enqueued: boolean }> {
    expect(mock.pendingResponses).toBe(0);
    let enqueued = false;
    const dispose = bus.register(
      "agent/request",
      "waterfall",
      (llmRequest: LlmRequest) => {
        if (enqueued) return undefined;
        const tool = (llmRequest?.tools ?? []).find(
          (entry: any) =>
            typeof entry?.name === "string" &&
            entry.name.startsWith("agent_delegate_")
        );
        if (!tool) return undefined;
        enqueued = true;
        for (const response of script(tool.name)) mock.enqueue(response);
        return undefined;
      }
    );
    try {
      const response = await postJson<AgenticRunView>(
        `${baseUrl}/agents/runs`,
        runRequest
      );
      return { status: response.status, view: response.body, enqueued };
    } finally {
      dispose();
    }
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `run-folder-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    bus = Service.get<EventBus>("harness-event-bus");
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;

    const opened = await postJson<{
      workspace?: { workspaceId: string };
      workspaceId?: string;
    }>(`${baseUrl}/workspaces`, {
      path: workspacePath,
      title: "Run workspace",
    });
    expect(opened.status).toBe(201);
    workspaceId = opened.body.workspace?.workspaceId ?? opened.body.workspaceId ?? "";
    expect(workspaceId).toBeTruthy();

    rootProfile = await createProfile(
      createProfileBody("Team root", "ROOT_INSTRUCTIONS")
    );
    childProfile = await createProfile(
      createProfileBody("Team child", "CHILD_INSTRUCTIONS")
    );
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(root);
    for (const name of [
      "LLM__PROVIDER",
      "GUARD",
      "SANDBOX__MODE",
      "TOOLS__WORKSPACE_ROOT",
      "WORKSPACES__ROOTS",
      "HOME",
    ]) {
      delete process.env[`HARNESS__${name}`];
    }
  });

  it("a team run works in its workspace", async () => {
    const response = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-child",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: childProfile.id,
                prompt: "Write the child file.",
                label: "child write",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 4, outputTokens: 2 },
        },
        {
          toolCalls: [
            {
              id: "child-write",
              name: "fs_write",
              arguments: JSON.stringify({
                path: "child.txt",
                content: "written by child",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 4, outputTokens: 2 },
        },
        {
          text: "CHILD_DONE",
          finishReason: "stop",
          usage: { inputTokens: 2, outputTokens: 1 },
        },
        {
          toolCalls: [
            {
              id: "root-write",
              name: "fs_write",
              arguments: JSON.stringify({
                path: "root.txt",
                content: "written by root",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 4, outputTokens: 2 },
        },
        {
          text: "ROOT_DONE",
          finishReason: "stop",
          usage: { inputTokens: 2, outputTokens: 1 },
        },
      ],
      {
        rootAgentId: rootProfile.id,
        prompt: "Write one file each.",
        childAgentIds: [childProfile.id],
        workspaceId,
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 2,
          maxSteps: 4,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );

    expect(response.status).toBe(201);
    expect(response.enqueued).toBe(true);
    expect(response.view.status).toBe("done");
    expect(response.view.error).toBeUndefined();

    expect(existsSync(join(workspacePath, "root.txt"))).toBe(true);
    expect(existsSync(join(workspacePath, "child.txt"))).toBe(true);
    expect(readFileSync(join(workspacePath, "root.txt"), "utf8")).toBe(
      "written by root"
    );
    expect(readFileSync(join(workspacePath, "child.txt"), "utf8")).toBe(
      "written by child"
    );
    expect(existsSync(join(serverRoot, "root.txt"))).toBe(false);
    expect(existsSync(join(serverRoot, "child.txt"))).toBe(false);

    const rootSession = await server.sessions.getSession(
      response.view.rootSessionId
    );
    expect(rootSession.workspaceId).toBe(workspaceId);
    const childMeta = response.view.sessions.find(
      (session) =>
        session.parentSessionId === response.view.rootSessionId &&
        session.agentId === childProfile.id
    );
    expect(childMeta).toBeDefined();
    const childSession = await server.sessions.getSession(childMeta!.sessionId);
    expect(childSession.workspaceId).toBe(workspaceId);

    const before = (await server.sessions.listSessions()).length;
    const unknown = await postJson(`${baseUrl}/agents/runs`, {
      rootAgentId: rootProfile.id,
      prompt: "This workspace does not exist.",
      workspaceId: "missing-workspace-id",
      wait: true,
    });
    expect(unknown.status).toBe(404);
    expect((await server.sessions.listSessions()).length).toBe(before);
  });

  it("a delegated conversation keeps the workspace", async () => {
    const parentResponse = await postJson<{ sessionId: string }>(
      `${baseUrl}/sessions`,
      {
        title: "Delegated parent",
        model: "mock-model",
        provider: "mock",
        workspaceId,
      }
    );
    expect(parentResponse.status).toBe(201);
    const parentSessionId = parentResponse.body.sessionId;

    expect(mock.pendingResponses).toBe(0);
    mock.enqueue({
      toolCalls: [
        {
          id: "delegated-write",
          name: "fs_write",
          arguments: JSON.stringify({
            path: "delegated.txt",
            content: "written by delegated child",
          }),
        },
      ],
      finishReason: "tool-calls",
      usage: { inputTokens: 4, outputTokens: 2 },
    });
    mock.enqueue({
      text: "DELEGATED_DONE",
      finishReason: "stop",
      usage: { inputTokens: 2, outputTokens: 1 },
    });

    const tools = Service.get<ToolRegistry>("harness-tools");
    const [result] = await tools.execute(parentSessionId, [
      {
        id: "spawn-delegated",
        name: "subagent_spawn",
        args: {
          prompt: "Write the delegated file.",
          label: "delegated write",
        },
      },
    ]);
    expect(result.isError).toBe(false);
    const childSessionId = result.meta?.childSessionId as string | undefined;
    expect(childSessionId).toBeTruthy();
    expect(mock.pendingResponses).toBe(0);

    const childSession = await server.sessions.getSession(childSessionId!);
    expect(childSession.workspaceId).toBe(workspaceId);
    expect(existsSync(join(workspacePath, "delegated.txt"))).toBe(true);
    expect(readFileSync(join(workspacePath, "delegated.txt"), "utf8")).toBe(
      "written by delegated child"
    );
    expect(existsSync(join(serverRoot, "delegated.txt"))).toBe(false);

    const source = await server.sessions.createSession({
      title: "Fork and rewind source",
      model: "mock-model",
      provider: "mock",
      workspaceId,
    });
    const append = (type: string, payload: Record<string, any> = {}) =>
      server.sessions.append(source.sessionId, type, payload);
    await append("turn/start", { turnId: "turn-1" });
    await append("user/message", {
      id: "u-1",
      role: "user",
      content: "first",
    });
    await append("assistant/message", {
      message: { id: "a-1", role: "assistant", content: "reply" },
      stepId: "step-1",
    });
    const turnEnd = await append("turn/end", {
      turnId: "turn-1",
      status: "completed",
    });
    const fork = await server.sessions.forkSession({
      sourceSessionId: source.sessionId,
      boundarySeq: turnEnd.seq,
      origin: "fork",
    });
    expect(fork.session.workspaceId).toBe(workspaceId);

    await append("turn/start", { turnId: "turn-2" });
    await append("user/message", {
      id: "u-2",
      role: "user",
      content: "second",
    });
    const rewind = await server.sessions.forkBeforeMessage({
      sourceSessionId: source.sessionId,
      retractedUserMessageId: "u-2",
      cancelSourceTurns: false,
    });
    expect(rewind.session.origin).toBe("rewind");
    expect(rewind.session.workspaceId).toBe(workspaceId);

    const listed = await request<Array<{ sessionId: string }>>(
      `${baseUrl}/sessions`
    );
    expect(listed.status).toBe(200);
  });
});
