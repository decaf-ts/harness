import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { LlmOfflineResponse, LlmRequest } from "../../../../src/backend/core/llm/LlmService";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import {
  AGENTIC_RUN_END_EVENT,
  AGENTIC_RUN_START_EVENT,
} from "../../../../src/backend/core/agentic/events";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { AgentProfileView } from "../../../../src/backend/core/studio/types";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { Tool, type ToolExecutionContext, type ToolOutput } from "../../../../src/backend/core/tools/Tool";
import type { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { bootHarness, postJson, request, serverUrl } from "../../server/server-support";
import { waitFor } from "../../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-agentic-stop-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-agentic-stop-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

type SessionEventLike = {
  type: string;
  payload: Record<string, any>;
};

/** Runs until its signal is aborted. */
class HoldTool extends Tool {
  override readonly name = "hold";
  override readonly description = "Runs until it is stopped";
  override readonly parameters = { type: "object", properties: {} };
  readonly held = new Set<string>();

  override async execute(_args: Record<string, any>, context: ToolExecutionContext): Promise<ToolOutput> {
    this.held.add(context.sessionId);
    await new Promise<void>((resolve) => {
      if (context.signal?.aborted) return resolve();
      context.signal?.addEventListener("abort", () => resolve(), { once: true });
    });
    this.held.delete(context.sessionId);
    throw new Error("stopped");
  }
}

function createProfileBody(
  name: string,
  persona: string,
  tools: string[] = [],
  settings: Record<string, any> = {}
): Record<string, any> {
  return {
    name,
    persona,
    provider: "mock",
    model: "mock-model",
    tools,
    settings,
  };
}

describe("stopping a conversation of an agentic run", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let releaseHold: () => void;
  let root: AgentProfileView;
  let alpha: AgentProfileView;
  const hold = new HoldTool();

  async function createProfile(body: Record<string, any>): Promise<AgentProfileView> {
    const response = await postJson<AgentProfileView>(`${baseUrl}/agents`, body);
    expect(response.status).toBe(201);
    return response.body;
  }

  async function readEvents(sessionId: string): Promise<SessionEventLike[]> {
    const response = await request<SessionEventLike[]>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function readRun(runId: string): Promise<AgenticRunView> {
    const response = await request<AgenticRunView>(
      `${baseUrl}/agents/runs/${encodeURIComponent(runId)}`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function stopSession(sessionId: string): Promise<boolean> {
    const response = await postJson<{ cancelled: boolean }>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
      {}
    );
    expect(response.status).toBe(201);
    return response.body.cancelled;
  }

  /** Starts a run while scripting the mock provider once the delegate tool appears. */
  async function startScripted(
    script: (delegateToolName: string) => LlmOfflineResponse[],
    runRequest: Record<string, any>
  ): Promise<AgenticRunView> {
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
      const response = await postJson<AgenticRunView>(`${baseUrl}/agents/runs`, runRequest);
      expect(response.status).toBe(201);
      await waitFor(() => enqueued, Boolean, 10000);
      return response.body;
    } finally {
      dispose();
    }
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `agentic-stop-${randomUUID()}` },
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
    releaseHold = (Service.get("harness-tools") as ToolRegistry).register(hold);
    alpha = await createProfile(createProfileBody("Alpha", "ALPHA_PERSONA", ["hold"]));
    root = await createProfile(
      createProfileBody("Root", "ROOT_PERSONA", ["hold"], { delegates: [alpha.id] })
    );
  });

  afterEach(async () => {
    await waitFor(() => mock.pendingResponses, (pending) => pending === 0, 10000);
  });

  afterAll(async () => {
    releaseHold?.();
    await server?.close();
  });

  it("records a run whose root conversation was stopped as cancelled, not done", async () => {
    mock.enqueue({
      toolCalls: [{ id: `call-${randomUUID()}`, name: "hold", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    const started = await postJson<AgenticRunView>(`${baseUrl}/agents/runs`, {
      rootAgentId: root.id,
      prompt: "Hold until stopped",
    });
    expect(started.status).toBe(201);
    expect(started.body.status).toBe("running");
    await waitFor(() => hold.held.has(started.body.rootSessionId), Boolean, 10000);

    expect(await stopSession(started.body.rootSessionId)).toBe(true);
    const view = await waitFor(
      () => readRun(started.body.runId),
      (run) => run.status !== "running",
      10000
    );

    expect(view.status).toBe("cancelled");
    const events = await readEvents(view.rootSessionId);
    const end = events.filter((event) => event.type === "agentic/run-end").at(-1);
    expect(end?.payload.status).toBe("cancelled");
  });

  it("tells the parent that a child stopped alone is cancelled, not done", async () => {
    const started = await startScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha-stop",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Hold until stopped",
                label: "alpha-hold",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          toolCalls: [{ id: `call-${randomUUID()}`, name: "hold", arguments: "{}" }],
          finishReason: "tool-calls",
          usage: { inputTokens: 8, outputTokens: 4 },
        },
        {
          text: "ROOT_AFTER_STOPPED_CHILD",
          finishReason: "stop",
          usage: { inputTokens: 9, outputTokens: 4 },
        },
      ],
      {
        rootAgentId: root.id,
        prompt: "Delegate to alpha",
        budget: {
          maxDepth: 1,
          maxChildren: 2,
          maxSteps: 4,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );
    const child = await waitFor(
      async () => {
        const view = await readRun(started.runId);
        return view.sessions.find((session) => session.depth === 1);
      },
      (session) => Boolean(session),
      10000
    );
    await waitFor(() => hold.held.has(child!.sessionId), Boolean, 10000);

    expect(await stopSession(child!.sessionId)).toBe(true);
    const childEnd = await waitFor(
      async () =>
        (await readEvents(started.rootSessionId))
          .filter((event) => event.type === "agentic/child-end")
          .at(-1),
      (event) => Boolean(event),
      10000
    );

    expect(childEnd?.payload.status).toBe("cancelled");
  });

  it("keeps an older run recorded as done at done", async () => {
    const sessions = Service.get<SessionLogService>("harness-sessions");
    const runId = `agentic-legacy-${randomUUID()}`;
    const now = Date.now();
    await sessions.createSession({
      sessionId: runId,
      title: "Legacy run",
      model: "mock-model",
      status: "active",
    });
    await sessions.append(runId, AGENTIC_RUN_START_EVENT, {
      runId,
      rootSessionId: runId,
      rootAgentId: root.id,
      prompt: "Old run",
      session: {
        sessionId: runId,
        parentSessionId: null,
        agentId: root.id,
        label: "Root",
        depth: 0,
      },
      startedAt: now,
    });
    await sessions.append(runId, AGENTIC_RUN_END_EVENT, {
      runId,
      status: "done",
      finishedAt: now,
    });

    const view = await readRun(runId);
    expect(view.status).toBe("done");
  });
});
