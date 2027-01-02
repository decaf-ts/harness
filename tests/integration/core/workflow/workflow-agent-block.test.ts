import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  REMOTE_VISITOR,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { LlmRequest } from "../../../../src/backend/core/llm/interfaces";
import type { AgentProfileView } from "../../../../src/backend/core/studio/types";
import type { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import { AGENTIC_RUN_START_EVENT } from "../../../../src/backend/core/agentic/events";
import { LLM_FALLBACK_EVENT_TYPE } from "../../../../src/backend/core/ai/routing/LlmRoutingService";
import { WORKFLOW_CHUNK_EVENT } from "../../../../src/backend/core/workflow/events";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  Tool,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../../src/backend/core/tools/Tool";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { WorkflowController } from "../../../../src/backend/server/controllers/workflows.controller";
import {
  bootHarness,
  postJson,
  request,
  serverUrl,
} from "../../server/server-support";
import { waitFor } from "../../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-agent-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-workflow-agent-home-"));
const APPROVAL_TOKEN = "workflow-block-approval-token";
const APPROVAL_HEADERS = { "x-harness-approval-token": APPROVAL_TOKEN };

for (const key of Object.keys(process.env)) {
  if (/^(HARNESS__LLM__|LLM__)|_API_KEY$/.test(key)) delete process.env[key];
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
delete process.env.HARNESS__AUTH__TOKEN;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

class RecordingTool extends Tool {
  readonly description = "A test tool for the workflow agent block";
  readonly parameters = { type: "object", properties: {} };
  readonly requiresApproval = false;
  calls = 0;

  constructor(readonly name: string) {
    super();
  }

  async execute(
    _args: Record<string, any>,
    _context: ToolExecutionContext
  ): Promise<ToolOutput> {
    this.calls += 1;
    return { content: `${this.name} ran` };
  }
}

class FallbackTool extends Tool {
  readonly description = "A test tool that runs the test's callback";
  readonly parameters = { type: "object", properties: {} };
  readonly requiresApproval = false;

  constructor(
    readonly name: string,
    private readonly onCall: (context: ToolExecutionContext) => Promise<void>
  ) {
    super();
  }

  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    await this.onCall(context);
    return { content: `${this.name} ran` };
  }
}

describe("workflow agent block", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let workflows: WorkflowService;
  const disposers: Array<() => void> = [];

  async function createAgent(body: Record<string, any>): Promise<AgentProfileView> {
    const response = await postJson<AgentProfileView>(
      `${baseUrl}/agents`,
      body,
      body.approvalMode ? APPROVAL_HEADERS : {}
    );
    expect(response.status, response.text).toBe(201);
    return response.body;
  }

  async function createWorkflow(
    name: string,
    nodes: Array<Record<string, any>>,
    edges: Array<Record<string, any>>
  ): Promise<string> {
    const response = await postJson<any>(`${baseUrl}/workflows`, {
      name,
      document: { nodes, edges, entry: "trigger" },
    });
    expect(response.status, response.text).toBe(201);
    return response.body.id;
  }

  function oneAgentWorkflow(agentId: string, prompt = "Work"): {
    nodes: Array<Record<string, any>>;
    edges: Array<Record<string, any>>;
  } {
    return {
      nodes: [
        { id: "trigger", kind: "trigger" },
        { id: "agent", kind: "agent", agentId, prompt },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "agent" },
        { from: "agent", to: "notify" },
      ],
    };
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `workflow-agent-${randomUUID()}` },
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
    sessions = Service.get<SessionLogService>("harness-sessions");
    tools = Service.get<ToolRegistry>("harness-tools");
    workflows = Service.get<WorkflowService>("harness-workflows");
  });

  afterAll(async () => {
    for (const dispose of disposers.splice(0)) dispose();
    await server?.close();
  });

  it("the agent of a block uses its tools and the block has its answer", async () => {
    const tool = new RecordingTool("block_tool");
    disposers.push(tools.register(tool));
    const agent = await createAgent({
      name: "Block tool agent",
      persona: "BLOCK_TOOL_PERSONA",
      provider: "mock",
      model: "mock-model",
      toolsMode: "only",
      tools: [tool.name],
    });
    const document = oneAgentWorkflow(agent.id);
    const workflowId = await createWorkflow(
      "Tool block workflow",
      document.nodes,
      document.edges
    );
    mock.enqueue({
      toolCalls: [{ id: "call-block-tool", name: tool.name, arguments: "{}" }],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "BLOCK_TOOL_ANSWER", finishReason: "stop" });
    const ran = await workflows.run(workflowId, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    expect(ran.output).toBe("BLOCK_TOOL_ANSWER");
    expect(tool.calls).toBe(1);
  });

  it("cancelling the workflow stops the run", async () => {
    const agent = await createAgent({
      name: "Block cancel agent",
      persona: "BLOCK_CANCEL_PERSONA",
      provider: "mock",
      model: "mock-model",
    });
    const document = oneAgentWorkflow(agent.id);
    const workflowId = await createWorkflow(
      "Cancel block workflow",
      document.nodes,
      document.edges
    );
    let requested!: () => void;
    const requestSeen = new Promise<void>((resolve) => {
      requested = resolve;
    });
    const dispose = bus.register("agent/request", "waterfall", () => {
      requested();
      return undefined;
    });
    try {
      mock.enqueue({ text: "NEVER_DELIVERED", finishReason: "stop", delayMs: 30000 });
      const started = await workflows.run(workflowId, {
        input: "go",
        wait: false,
      });
      expect(started.status).toBe("running");
      await requestSeen;
      await waitFor(
        () => mock.pendingResponses,
        (pending) => pending === 0,
        5000,
        10
      );
      const cancelled = await workflows.cancelRun(started.id, "stop now");
      expect(cancelled.status).toBe("cancelled");
      const after = await workflows.getRun(started.id);
      expect(after.status).toBe("cancelled");
      const conversation = (await sessions.listSessions()).find(
        (session) =>
          session.origin === "agentic" && session.agentProfileId === agent.id
      );
      expect(conversation).toBeTruthy();
      const history = await sessions.history(conversation!.sessionId);
      const ends = history.filter((event) => event.type === "agentic/run-end");
      expect(ends.at(-1)?.payload?.status).toBe("cancelled");
    } finally {
      dispose();
    }
  });

  it("the cost of a block is counted once", async () => {
    const agent = await createAgent({
      name: "Block cost agent",
      persona: "BLOCK_COST_PERSONA",
      provider: "mock",
      model: "mock-model",
    });
    const document = oneAgentWorkflow(agent.id);
    const workflowId = await createWorkflow(
      "Cost block workflow",
      document.nodes,
      document.edges
    );
    mock.enqueue({
      text: "BLOCK_COST_ANSWER",
      finishReason: "stop",
      usage: { inputTokens: 7, outputTokens: 3 },
    });
    const ran = await workflows.run(workflowId, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    expect(ran.costByBlock.agent).toMatchObject({
      calls: 1,
      inputTokens: 7,
      outputTokens: 3,
    });
    expect(ran.totalTokens).toBe(10);
    const cost = Service.get<{ rows(): Array<Record<string, any>> }>("harness-cost");
    const rows = cost
      .rows()
      .filter((row) => row.blockId === "agent" && row.agentId === agent.id);
    expect(rows).toHaveLength(1);
  });

  it("a block with an input of 50,000 characters runs", async () => {
    const agent = await createAgent({
      name: "Block long agent",
      persona: "BLOCK_LONG_PERSONA",
      provider: "mock",
      model: "mock-model",
    });
    const document = oneAgentWorkflow(agent.id);
    const workflowId = await createWorkflow(
      "Long block workflow",
      document.nodes,
      document.edges
    );
    const requests: LlmRequest[] = [];
    const dispose = bus.register(
      "agent/request",
      "waterfall",
      (llmRequest: LlmRequest) => {
        requests.push(llmRequest);
        return undefined;
      }
    );
    try {
      const input = `${"x".repeat(50_000)}TAIL_MARKER`;
      mock.enqueue({ text: "BLOCK_LONG_ANSWER", finishReason: "stop" });
      const ran = await workflows.run(workflowId, { input });
      expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
      expect(ran.output).toBe("BLOCK_LONG_ANSWER");
      const sent = JSON.stringify(requests[0]?.messages ?? []);
      expect(sent.length).toBeGreaterThan(50_000);
      expect(sent).toContain("TAIL_MARKER");
    } finally {
      dispose();
    }
  });

  it("the conversation of a block is in no list", async () => {
    const agent = await createAgent({
      name: "Block unlisted agent",
      persona: "BLOCK_UNLISTED_PERSONA",
      provider: "mock",
      model: "mock-model",
    });
    const document = oneAgentWorkflow(agent.id);
    const workflowId = await createWorkflow(
      "Unlisted block workflow",
      document.nodes,
      document.edges
    );
    mock.enqueue({ text: "BLOCK_UNLISTED_ANSWER", finishReason: "stop" });
    const ran = await workflows.run(workflowId, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    const raw = await sessions.listSessions();
    const conversation = raw.find(
      (session) =>
        session.origin === "agentic" && session.agentProfileId === agent.id
    );
    expect(conversation).toBeTruthy();
    const listed = await request<{
      rows: Array<{ sessionId: string }>;
      pinned: Array<{ sessionId: string }>;
      orchestrations: Array<{ sessionId: string }>;
    }>(`${baseUrl}/sessions/page?limit=600`);
    expect(listed.status, listed.text).toBe(200);
    const ids = [
      ...listed.body.rows,
      ...listed.body.pinned,
      ...listed.body.orchestrations,
    ].map((row) => row.sessionId);
    expect(ids).not.toContain(conversation!.sessionId);
    const archived = await request<{ rows: Array<{ sessionId: string }> }>(
      `${baseUrl}/sessions/archived?limit=600`
    );
    expect(archived.status, archived.text).toBe(200);
    expect(archived.body.rows.map((row) => row.sessionId)).not.toContain(
      conversation!.sessionId
    );
  });

  it("a wide agent of a run nobody approved does not start", async () => {
    const agent = await createAgent({
      name: "Block wide agent",
      persona: "BLOCK_WIDE_PERSONA",
      provider: "mock",
      model: "mock-model",
      approvalMode: "full",
    });
    const document = oneAgentWorkflow(agent.id);
    const workflowId = await createWorkflow(
      "Wide block workflow",
      document.nodes,
      document.edges
    );
    const ran = await workflows.run(workflowId, { input: "go" });
    expect(ran.status).toBe("failed");
    expect(ran.error ?? "").toContain("start the workflow yourself");
    const conversations = await sessions.listSessions();
    expect(
      conversations.some(
        (session) =>
          session.origin === "agentic" && session.agentProfileId === agent.id
      )
    ).toBe(false);
  });

  it("a limited device does not start one", async () => {
    const agent = await createAgent({
      name: "Block limited agent",
      persona: "BLOCK_LIMITED_PERSONA",
      provider: "mock",
      model: "mock-model",
    });
    const document = oneAgentWorkflow(agent.id);
    const workflowId = await createWorkflow(
      "Limited device block workflow",
      document.nodes,
      document.edges
    );
    const limited: RemoteVisitor = {
      id: "device-workflow",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = { [REMOTE_VISITOR]: limited } as unknown as Record<string, string>;
    const controller = new WorkflowController(new DecafRequestContext({} as any));
    const refused = await controller
      .run(workflowId, { input: "go" }, headers)
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect((refused as { code?: number } | undefined)?.code).toBe(403);

    const gatedId = await createWorkflow(
      "Limited device gated workflow",
      [
        { id: "trigger", kind: "trigger" },
        { id: "agent", kind: "agent", agentId: agent.id, prompt: "Work" },
        { id: "gate", kind: "human", options: ["approve", "reject"] },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      [
        { from: "trigger", to: "agent" },
        { from: "agent", to: "gate" },
        { from: "gate", to: "notify" },
      ]
    );
    mock.enqueue({ text: "GATE_BLOCK_ANSWER", finishReason: "stop" });
    const paused = await workflows.run(gatedId, { input: "go" });
    expect(paused.status).toBe("awaiting_human");
    const resumeRefused = await controller
      .resume(paused.id, { decision: "approve" }, headers)
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect((resumeRefused as { code?: number } | undefined)?.code).toBe(403);
    const stored = await workflows.getRun(paused.id);
    expect(stored.status).toBe("awaiting_human");
  });

  it("a limited device does not run a published revision with an agent block", async () => {
    const agent = await createAgent({
      name: "Block published agent",
      persona: "BLOCK_PUBLISHED_PERSONA",
      provider: "mock",
      model: "mock-model",
    });
    const document = oneAgentWorkflow(agent.id);
    const workflowId = await createWorkflow(
      "Published block workflow",
      document.nodes,
      document.edges
    );
    const published = await workflows.publish(workflowId);
    await workflows.update(workflowId, {
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [{ from: "trigger", to: "notify" }],
        entry: "trigger",
      },
    });
    const limited: RemoteVisitor = {
      id: "device-published",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = { [REMOTE_VISITOR]: limited } as unknown as Record<string, string>;
    const controller = new WorkflowController(new DecafRequestContext({} as any));
    const refused = await controller
      .run(workflowId, { input: "go", revision: published.revision }, headers)
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect((refused as { code?: number } | undefined)?.code).toBe(403);
    expect(await workflows.listRuns(workflowId)).toHaveLength(0);
  });

  it("a limited device does not resume a run whose draft lost the agent block", async () => {
    const agent = await createAgent({
      name: "Block resume agent",
      persona: "BLOCK_RESUME_PERSONA",
      provider: "mock",
      model: "mock-model",
    });
    const gatedId = await createWorkflow(
      "Resume block workflow",
      [
        { id: "trigger", kind: "trigger" },
        { id: "gate", kind: "human", options: ["approve", "reject"] },
        { id: "agent", kind: "agent", agentId: agent.id, prompt: "Work" },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      [
        { from: "trigger", to: "gate" },
        { from: "gate", to: "agent" },
        { from: "agent", to: "notify" },
      ]
    );
    const paused = await workflows.run(gatedId, { input: "go" });
    expect(paused.status).toBe("awaiting_human");
    await workflows.update(gatedId, {
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [{ from: "trigger", to: "notify" }],
        entry: "trigger",
      },
    });
    const limited: RemoteVisitor = {
      id: "device-resume",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = { [REMOTE_VISITOR]: limited } as unknown as Record<string, string>;
    const controller = new WorkflowController(new DecafRequestContext({} as any));
    const refused = await controller
      .resume(paused.id, { decision: "approve" }, headers)
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect((refused as { code?: number } | undefined)?.code).toBe(403);
    const stored = await workflows.getRun(paused.id);
    expect(stored.status).toBe("awaiting_human");
  });

  it("a fallback restarts only the block of its own run", async () => {
    let starts = 0;
    let releaseStarts!: () => void;
    const bothStarts = new Promise<void>((resolve) => (releaseStarts = resolve));
    let toolCalls = 0;
    let releaseTools!: () => void;
    const bothTools = new Promise<void>((resolve) => (releaseTools = resolve));
    const runOfSession = new Map<string, string>();
    let targetRunId: string | undefined;
    const originalAppend = sessions.append.bind(sessions);
    sessions.append = (async (
      sessionId: string,
      type: string,
      payload: Record<string, any> = {},
      ...rest: any[]
    ) => {
      if (type === AGENTIC_RUN_START_EVENT) {
        starts += 1;
        const blockRunId = payload?.block?.runId as string | undefined;
        if (blockRunId) {
          runOfSession.set(sessionId, blockRunId);
          targetRunId ??= blockRunId;
        }
        if (starts === 2) releaseStarts();
        await bothStarts;
      }
      return originalAppend(sessionId, type, payload, ...rest);
    }) as typeof sessions.append;
    const tool = new FallbackTool("block_fallback_tool", async (context) => {
      toolCalls += 1;
      if (toolCalls === 2) releaseTools();
      await bothTools;
      if (runOfSession.get(context.sessionId) === targetRunId) {
        await originalAppend(context.sessionId, LLM_FALLBACK_EVENT_TYPE, {
          to: { provider: "mock", model: "mock-model" },
        });
      }
    });
    const disposeTool = tools.register(tool);
    try {
      const agent = await createAgent({
        name: "Block fallback agent",
        persona: "BLOCK_FALLBACK_PERSONA",
        provider: "mock",
        model: "mock-model",
        toolsMode: "only",
        tools: [tool.name],
      });
      const workflow = (blockId: string) => ({
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: blockId, kind: "agent", agentId: agent.id, prompt: "Same work" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: blockId },
          { from: blockId, to: "notify" },
        ],
      });
      const first = workflow("agentA");
      const second = workflow("agentB");
      const workflowA = await createWorkflow(
        "Fallback block A",
        first.nodes,
        first.edges
      );
      const workflowB = await createWorkflow(
        "Fallback block B",
        second.nodes,
        second.edges
      );
      for (let index = 0; index < 2; index += 1) {
        mock.enqueue({
          text: "working",
          toolCalls: [
            { id: `call-fallback-${index}`, name: tool.name, arguments: "{}" },
          ],
          finishReason: "tool-calls",
        });
      }
      for (let index = 0; index < 2; index += 1) {
        mock.enqueue({ text: "done", finishReason: "stop" });
      }
      const runs = await Promise.all([
        workflows.run(workflowA, {}),
        workflows.run(workflowB, {}),
      ]);
      for (const ran of runs) {
        expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
      }
      const restartsOf = async (workflowId: string): Promise<number> => {
        const [ran] = await workflows.listRuns(workflowId);
        const events = await workflows.listRunEvents(ran.id);
        return events.filter(
          (event) =>
            event.type === WORKFLOW_CHUNK_EVENT &&
            (event.payload as { restart?: boolean })?.restart === true
        ).length;
      };
      const owner = (await workflows.listRuns(workflowA)).some(
        (ran) => ran.id === targetRunId
      )
        ? workflowA
        : workflowB;
      const other = owner === workflowA ? workflowB : workflowA;
      expect(targetRunId).toBeTruthy();
      expect(await restartsOf(owner)).toBe(1);
      expect(await restartsOf(other)).toBe(0);
    } finally {
      sessions.append = originalAppend as typeof sessions.append;
      disposeTool();
    }
  });
});
