import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type {
  LlmOfflineResponse,
  LlmRequest,
} from "../../../../src/backend/core/llm/LlmService";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import type { AgentProfileView } from "../../../../src/backend/core/studio/types";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type {
  AgentHierarchyView,
  ResolvedAgentHierarchy,
  TeamRules,
} from "../../../../src/backend/core/hierarchy/types";
import type { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  assistantText,
  bootHarness,
  postJson,
  request,
  serverUrl,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-hierarchy-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-hierarchy-home-"));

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

const ALPHA_PERSONA = "ALPHA_PERSONA: you are the alpha analyst.";
const BETA_PERSONA = "BETA_PERSONA: you are the beta writer.";
const ROOT_PERSONA = "ROOT_PERSONA: you orchestrate the team.";
const ALPHA_INSTRUCTIONS = "ALPHA_INSTRUCTIONS: cite every source inline.";
const BETA_INSTRUCTIONS = "BETA_INSTRUCTIONS: reply as a haiku.";

function createProfileBody(
  name: string,
  persona: string
): Record<string, any> {
  return {
    name,
    persona,
    provider: "mock",
    model: "mock-model",
    tools: [],
  };
}

async function patchJson<T = any>(
  url: string,
  body: unknown
): Promise<{ status: number; body: T; text: string }> {
  return request<T>(url, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
}

describe("persisted agent hierarchies drive studio runs (mock LLM, RAM persistence)", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let root: AgentProfileView;
  let alpha: AgentProfileView;
  let beta: AgentProfileView;
  let gamma: AgentProfileView;

  async function createProfile(
    body: Record<string, any>
  ): Promise<AgentProfileView> {
    const response = await postJson<AgentProfileView>(`${baseUrl}/agents`, body);
    expect(response.status).toBe(201);
    return response.body;
  }

  async function createHierarchy(
    body: Record<string, any>
  ): Promise<AgentHierarchyView> {
    const response = await postJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies`,
      body
    );
    expect(response.status).toBe(201);
    return response.body;
  }

  async function listHierarchies(
    namespace: string
  ): Promise<AgentHierarchyView[]> {
    const response = await request<AgentHierarchyView[]>(
      `${baseUrl}/hierarchies?namespace=${encodeURIComponent(namespace)}`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function readEvents(sessionId: string): Promise<SessionEventLike[]> {
    const response = await request<SessionEventLike[]>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function systemText(sessionId: string): Promise<string> {
    const events = await readEvents(sessionId);
    return events
      .filter((event) => event.type === "system/message")
      .map((event) => String(event.payload?.message?.content ?? ""))
      .join("\n");
  }

  async function assistantMessages(sessionId: string): Promise<string> {
    const events = await readEvents(sessionId);
    return events
      .filter((event) => event.type === "assistant/message")
      .map((event) => assistantText(event.payload))
      .join("\n");
  }

  function childSession(
    view: AgenticRunView,
    agentId: string
  ): { sessionId: string; parentSessionId: string | null; agentId: string; depth: number } | undefined {
    return view.sessions.find(
      (session) => session.agentId === agentId && session.depth === 1
    );
  }

  /**
   * Runs one agentic run while scripting the booted mock provider. The delegate
   * tool name is generated per run, so the first `agent/request` dispatch learns
   * it from the offered tool schemas and then queues the whole FIFO script; tool
   * calls execute sequentially, so the queue order is deterministic.
   */
  async function runScripted(
    script: (delegateToolName: string) => LlmOfflineResponse[],
    runRequest: Record<string, any>
  ): Promise<{ view: AgenticRunView; enqueued: boolean }> {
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
      expect(response.status).toBe(201);
      return { view: response.body, enqueued };
    } finally {
      dispose();
    }
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `hierarchy-${randomUUID()}` },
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

    gamma = await createProfile(
      createProfileBody("Gamma grandchild", "GAMMA_PERSONA: you are the grandchild.")
    );
    beta = await createProfile(createProfileBody("Beta writer", BETA_PERSONA));
    alpha = await createProfile(createProfileBody("Alpha analyst", ALPHA_PERSONA));
    root = await createProfile(createProfileBody("Root orchestrator", ROOT_PERSONA));
  });

  afterAll(async () => {
    await server?.close();
  });

  it("creates a hierarchy view with parent links, depth, contiguous order and per-node instructions", async () => {
    const namespace = `crud-${randomUUID()}`;
    const view = await createHierarchy({
      name: "Crud tree",
      rootAgentId: root.id,
      namespace,
      nodes: [
        {
          agentProfileId: alpha.id,
          parentAgentProfileId: root.id,
          instructions: ALPHA_INSTRUCTIONS,
          label: "alpha",
          order: 1,
        },
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          instructions: BETA_INSTRUCTIONS,
          label: "beta",
          order: 0,
        },
      ],
    });

    expect(view.rootAgentId).toBe(root.id);
    expect(view.namespace).toBe(namespace);
    expect(view.maxDepth).toBe(3);
    expect(view.maxNodes).toBe(32);
    expect(view.nodeCount).toBe(3);
    expect(view.nodes).toHaveLength(3);

    const rootNode = view.nodes.find((node) => node.agentProfileId === root.id)!;
    expect(rootNode.depth).toBe(0);
    expect(rootNode.order).toBe(0);
    expect(rootNode.parentAgentProfileId).toBeUndefined();

    const alphaNode = view.nodes.find((node) => node.agentProfileId === alpha.id)!;
    expect(alphaNode.parentAgentProfileId).toBe(root.id);
    expect(alphaNode.depth).toBe(1);
    expect(alphaNode.order).toBe(1);
    expect(alphaNode.instructions).toBe(ALPHA_INSTRUCTIONS);
    expect(alphaNode.label).toBe("alpha");

    const betaNode = view.nodes.find((node) => node.agentProfileId === beta.id)!;
    expect(betaNode.parentAgentProfileId).toBe(root.id);
    expect(betaNode.depth).toBe(1);
    expect(betaNode.order).toBe(0);
    expect(betaNode.instructions).toBe(BETA_INSTRUCTIONS);
    expect(betaNode.label).toBe("beta");

    const fetched = await request<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body.nodeCount).toBe(3);
    expect(fetched.body.nodes).toHaveLength(3);

    const scoped = await listHierarchies(namespace);
    expect(scoped.map((row) => row.id)).toEqual([view.id]);
    const otherNamespace = await listHierarchies(`${namespace}-other`);
    expect(otherNamespace).toHaveLength(0);
  });

  it("resolves the tree with each child's own persona plus its node instructions", async () => {
    const view = await createHierarchy({
      name: "Resolve tree",
      rootAgentId: root.id,
      namespace: `resolve-${randomUUID()}`,
      maxDepth: 2,
      nodes: [
        {
          agentProfileId: alpha.id,
          parentAgentProfileId: root.id,
          instructions: ALPHA_INSTRUCTIONS,
          order: 0,
        },
        {
          agentProfileId: gamma.id,
          parentAgentProfileId: alpha.id,
          instructions: "GAMMA_INSTRUCTIONS: expand every bullet.",
          order: 0,
        },
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          instructions: BETA_INSTRUCTIONS,
          order: 1,
        },
      ],
    });

    const resolved = await request<ResolvedAgentHierarchy>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/resolve`
    );
    expect(resolved.status).toBe(200);
    const tree = resolved.body;
    expect(tree.hierarchyId).toBe(view.id);
    expect(tree.rootAgentId).toBe(root.id);
    expect(tree.maxDepth).toBe(2);
    expect(tree.root.agentProfileId).toBe(root.id);
    expect(tree.root.persona).toContain("ROOT_PERSONA");
    expect(tree.root.depth).toBe(0);
    expect(tree.root.children).toHaveLength(2);

    const byAgent = new Map(
      tree.root.children.map((node) => [node.agentProfileId, node])
    );
    const resolvedAlpha = byAgent.get(alpha.id)!;
    expect(resolvedAlpha.persona).toContain("ALPHA_PERSONA");
    expect(resolvedAlpha.instructions).toBe(ALPHA_INSTRUCTIONS);
    expect(resolvedAlpha.depth).toBe(1);
    expect(resolvedAlpha.order).toBe(0);
    expect(resolvedAlpha.children).toHaveLength(1);
    expect(resolvedAlpha.children[0].agentProfileId).toBe(gamma.id);
    expect(resolvedAlpha.children[0].instructions).toBe(
      "GAMMA_INSTRUCTIONS: expand every bullet."
    );
    expect(resolvedAlpha.children[0].persona).toContain("GAMMA_PERSONA");

    const resolvedBeta = byAgent.get(beta.id)!;
    expect(resolvedBeta.persona).toContain("BETA_PERSONA");
    expect(resolvedBeta.instructions).toBe(BETA_INSTRUCTIONS);
    expect(resolvedBeta.depth).toBe(1);
    expect(resolvedBeta.order).toBe(1);
    expect(resolvedBeta.children).toHaveLength(0);
  });

  it("runs a hierarchy-driven delegation, injecting each child's persona and node instructions", async () => {
    const view = await createHierarchy({
      name: "Run tree",
      rootAgentId: root.id,
      namespace: `run-${randomUUID()}`,
      nodes: [
        {
          agentProfileId: alpha.id,
          parentAgentProfileId: root.id,
          instructions: ALPHA_INSTRUCTIONS,
          order: 0,
        },
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          instructions: BETA_INSTRUCTIONS,
          order: 1,
        },
      ],
    });

    const { view: run, enqueued } = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Produce the alpha findings.",
                label: "alpha-work",
              }),
            },
            {
              id: "call-beta",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: beta.id,
                prompt: "Produce the beta prose.",
                label: "beta-work",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 20, outputTokens: 10 },
        },
        {
          text: "ALPHA_REPLY: alpha findings delivered.",
          finishReason: "stop",
          usage: { inputTokens: 12, outputTokens: 8 },
        },
        {
          text: "BETA_REPLY: beta prose delivered.",
          finishReason: "stop",
          usage: { inputTokens: 12, outputTokens: 8 },
        },
        {
          text: "ROOT_FINAL: combined alpha and beta.",
          finishReason: "stop",
          usage: { inputTokens: 18, outputTokens: 9 },
        },
      ],
      {
        hierarchyId: view.id,
        rootAgentId: root.id,
        prompt: "Delegate to alpha and beta using the hierarchy, then summarize.",
        label: "hierarchy-run",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 4,
          maxSteps: 4,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );

    expect(enqueued).toBe(true);
    expect(mock.pendingResponses).toBe(0);
    expect(run.status).toBe("done");
    expect(run.error).toBeUndefined();
    expect(run.hierarchyId).toBe(view.id);
    expect(run.sessions.length).toBeGreaterThanOrEqual(3);

    const rootSession = run.sessions.find(
      (session) => session.sessionId === run.rootSessionId
    );
    expect(rootSession?.parentSessionId).toBeNull();
    expect(rootSession?.depth).toBe(0);
    expect(rootSession?.agentId).toBe(root.id);

    const alphaSession = childSession(run, alpha.id);
    const betaSession = childSession(run, beta.id);
    expect(alphaSession).toBeDefined();
    expect(betaSession).toBeDefined();
    expect(alphaSession!.parentSessionId).toBe(run.rootSessionId);
    expect(betaSession!.parentSessionId).toBe(run.rootSessionId);

    const fetched = await request<AgenticRunView>(
      `${baseUrl}/agents/runs/${encodeURIComponent(run.runId)}`
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body.status).toBe("done");
    expect(fetched.body.hierarchyId).toBe(view.id);
    const fetchedAlpha = fetched.body.sessions.find(
      (session) => session.agentId === alpha.id
    );
    expect(fetchedAlpha?.parentSessionId).toBe(fetched.body.rootSessionId);
    expect(fetchedAlpha?.depth).toBe(1);

    const alphaSystem = await systemText(alphaSession!.sessionId);
    expect(alphaSystem).toContain("ALPHA_PERSONA");
    expect(alphaSystem).toContain(ALPHA_INSTRUCTIONS);
    expect(alphaSystem).not.toContain(BETA_INSTRUCTIONS);
    expect(await assistantMessages(alphaSession!.sessionId)).toContain(
      "ALPHA_REPLY"
    );

    const betaSystem = await systemText(betaSession!.sessionId);
    expect(betaSystem).toContain("BETA_PERSONA");
    expect(betaSystem).toContain(BETA_INSTRUCTIONS);
    expect(betaSystem).not.toContain(ALPHA_INSTRUCTIONS);
    expect(await assistantMessages(betaSession!.sessionId)).toContain(
      "BETA_REPLY"
    );

    const rootEvents = await readEvents(run.rootSessionId);
    const runStart = rootEvents.find(
      (event) => event.type === "agentic/run-start"
    );
    expect(runStart?.payload?.hierarchyId).toBe(view.id);
    const delegations = rootEvents.filter(
      (event) => event.type === "agentic/delegate"
    );
    expect(delegations.map((event) => event.payload?.agentId).sort()).toEqual(
      [alpha.id, beta.id].sort()
    );
    const runEnd = rootEvents.find((event) => event.type === "agentic/run-end");
    expect(runEnd?.payload?.status).toBe("done");
    expect(runEnd?.payload?.hierarchyId).toBe(view.id);
  });

  it("bounds recursion at the depth cap and enforces maxChildren and maxNodes", async () => {
    // Structural depth cap: root -> alpha -> gamma (depth 2), but the run budget
    // is capped at depth 1, so the runtime must never delegate to gamma.
    const depthTree = await createHierarchy({
      name: "Depth tree",
      rootAgentId: root.id,
      namespace: `depth-${randomUUID()}`,
      maxDepth: 2,
      nodes: [
        {
          agentProfileId: alpha.id,
          parentAgentProfileId: root.id,
          instructions: ALPHA_INSTRUCTIONS,
          order: 0,
        },
        {
          agentProfileId: gamma.id,
          parentAgentProfileId: alpha.id,
          instructions: "GAMMA_INSTRUCTIONS: go deeper.",
          order: 0,
        },
      ],
    });

    const depthRun = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha-depth",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Delegate down the tree.",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          text: "ALPHA_DEPTH_REPLY",
          finishReason: "stop",
          usage: { inputTokens: 8, outputTokens: 4 },
        },
        {
          text: "ROOT_DEPTH_FINAL",
          finishReason: "stop",
          usage: { inputTokens: 9, outputTokens: 4 },
        },
      ],
      {
        hierarchyId: depthTree.id,
        rootAgentId: root.id,
        prompt: "Delegate to alpha and let it try to recurse.",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 4,
          maxSteps: 4,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );

    expect(depthRun.view.status).toBe("done");
    expect(depthRun.view.budget.maxDepth).toBe(1);
    expect(depthRun.view.sessions).toHaveLength(2);
    expect(
      depthRun.view.sessions.some((session) => session.agentId === gamma.id)
    ).toBe(false);
    expect(
      depthRun.view.sessions.some(
        (session) => session.agentId === alpha.id && session.depth === 1
      )
    ).toBe(true);

    // Runtime fan-out cap: only one of the two children may be offered.
    const fanTree = await createHierarchy({
      name: "Fan-out tree",
      rootAgentId: root.id,
      namespace: `fan-${randomUUID()}`,
      nodes: [
        {
          agentProfileId: alpha.id,
          parentAgentProfileId: root.id,
          order: 0,
        },
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          order: 1,
        },
      ],
    });

    const fanRun = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha-fan",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Only one child is allowed.",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          text: "ALPHA_FAN_REPLY",
          finishReason: "stop",
          usage: { inputTokens: 8, outputTokens: 4 },
        },
        {
          text: "ROOT_FAN_FINAL",
          finishReason: "stop",
          usage: { inputTokens: 9, outputTokens: 4 },
        },
      ],
      {
        hierarchyId: fanTree.id,
        rootAgentId: root.id,
        prompt: "Delegate with a one-child cap.",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 1,
          maxSteps: 4,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );

    expect(fanRun.view.status).toBe("done");
    expect(fanRun.view.sessions).toHaveLength(2);
    expect(
      fanRun.view.sessions.some((session) => session.agentId === beta.id)
    ).toBe(false);

    // Structural node-count cap: maxNodes below the supplied node count is rejected.
    const namespace = `nodes-${randomUUID()}`;
    const overrun = await postJson(`${baseUrl}/hierarchies`, {
      name: "Node overrun",
      rootAgentId: root.id,
      namespace,
      maxNodes: 2,
      nodes: [
        { agentProfileId: alpha.id, parentAgentProfileId: root.id },
        { agentProfileId: beta.id, parentAgentProfileId: root.id },
      ],
    });
    expect(overrun.status).toBe(422);
    expect(await listHierarchies(namespace)).toHaveLength(0);
  });

  it("rejects invalid trees with 4xx and leaves no partial rows", async () => {
    const namespace = `reject-${randomUUID()}`;

    const duplicate = await postJson(`${baseUrl}/hierarchies`, {
      name: "Duplicate agents",
      rootAgentId: root.id,
      namespace,
      nodes: [
        { agentProfileId: alpha.id, parentAgentProfileId: root.id },
        { agentProfileId: alpha.id, parentAgentProfileId: root.id },
      ],
    });
    expect(duplicate.status).toBe(422);

    const missingRoot = await postJson(`${baseUrl}/hierarchies`, {
      name: "Missing root",
      rootAgentId: randomUUID(),
      namespace,
    });
    expect(missingRoot.status).toBe(422);
    expect(await listHierarchies(namespace)).toHaveLength(0);

    const tree = await createHierarchy({
      name: "Valid tree",
      rootAgentId: root.id,
      namespace,
      maxDepth: 3,
      nodes: [
        { agentProfileId: alpha.id, parentAgentProfileId: root.id, order: 0 },
        { agentProfileId: beta.id, parentAgentProfileId: alpha.id, order: 0 },
      ],
    });
    const alphaNode = tree.nodes.find((node) => node.agentProfileId === alpha.id)!;
    const betaNode = tree.nodes.find((node) => node.agentProfileId === beta.id)!;

    // Re-parent alpha under its own descendant beta -> cycle.
    const cycle = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(tree.id)}/nodes/${encodeURIComponent(alphaNode.id)}`,
      { parentAgentProfileId: beta.id }
    );
    expect(cycle.status).toBe(422);

    // A parent that belongs to a different hierarchy (or no hierarchy) is rejected.
    const other = await createHierarchy({
      name: "Other tree",
      rootAgentId: gamma.id,
      namespace: `${namespace}-other`,
      nodes: [{ agentProfileId: beta.id, parentAgentProfileId: gamma.id }],
    });
    const crossParent = await postJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(tree.id)}/nodes`,
      { agentProfileId: gamma.id, parentAgentProfileId: gamma.id }
    );
    expect(crossParent.status).toBe(422);
    expect(other.nodeCount).toBe(2);
    const unknownParent = await postJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(tree.id)}/nodes`,
      { agentProfileId: gamma.id, parentAgentProfileId: randomUUID() }
    );
    expect(unknownParent.status).toBe(422);

    // Lowering the ceilings below the current tree is rejected.
    const lowerDepth = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(tree.id)}`,
      { maxDepth: 1 }
    );
    expect(lowerDepth.status).toBe(422);
    const lowerNodes = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(tree.id)}`,
      { maxNodes: 2 }
    );
    expect(lowerNodes.status).toBe(422);

    const unchanged = await request<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(tree.id)}`
    );
    expect(unchanged.status).toBe(200);
    expect(unchanged.body.maxDepth).toBe(3);
    expect(unchanged.body.maxNodes).toBe(32);
    expect(unchanged.body.nodeCount).toBe(3);
    expect(unchanged.body.revision).toBe(tree.revision);
    expect(unchanged.body.nodes.find((node) => node.id === betaNode.id)?.depth).toBe(2);

    // The other hierarchy is untouched by the rejected writes.
    const otherAfter = await request<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(other.id)}`
    );
    expect(otherAfter.body.nodeCount).toBe(2);
  });

  it("refuses a circle, the depth and the number of places", async () => {
    const namespace = `refuse-${randomUUID()}`;
    const tree = await createHierarchy({
      name: "Cycle tree",
      rootAgentId: root.id,
      namespace,
      maxDepth: 2,
      nodes: [
        { agentProfileId: alpha.id, parentAgentProfileId: root.id },
        { agentProfileId: beta.id, parentAgentProfileId: alpha.id },
      ],
    });
    const alphaNode = tree.nodes.find((node) => node.agentProfileId === alpha.id)!;
    const cycle = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(tree.id)}/nodes/${encodeURIComponent(alphaNode.id)}`,
      { parentAgentProfileId: beta.id }
    );
    expect(cycle.status).toBe(422);

    const shallow = await createHierarchy({
      name: "Shallow tree",
      rootAgentId: root.id,
      namespace,
      maxDepth: 1,
      maxNodes: 4,
      nodes: [{ agentProfileId: alpha.id, parentAgentProfileId: root.id }],
    });
    const deep = await postJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(shallow.id)}/nodes`,
      { agentProfileId: beta.id, parentAgentProfileId: alpha.id }
    );
    expect(deep.status).toBe(422);

    const small = await createHierarchy({
      name: "Small tree",
      rootAgentId: root.id,
      namespace,
      maxDepth: 3,
      maxNodes: 2,
      nodes: [{ agentProfileId: alpha.id, parentAgentProfileId: root.id }],
    });
    const full = await postJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(small.id)}/nodes`,
      { agentProfileId: beta.id, parentAgentProfileId: alpha.id }
    );
    expect(full.status).toBe(422);

    const after = await listHierarchies(namespace);
    expect(after.find((entry) => entry.id === tree.id)).toMatchObject({ nodeCount: 3, revision: tree.revision });
    expect(after.find((entry) => entry.id === shallow.id)).toMatchObject({ nodeCount: 2, revision: shallow.revision });
    expect(after.find((entry) => entry.id === small.id)).toMatchObject({ nodeCount: 2, revision: small.revision });
  });

  it("scopes lists by namespace/owner and resolves the tree rooted at an agent", async () => {
    const nsA = `scope-a-${randomUUID()}`;
    const nsB = `scope-b-${randomUUID()}`;
    const ownerA = `owner-a-${randomUUID()}`;

    const rootA = await createProfile(
      createProfileBody("Scoped root A", "ROOT_A_PERSONA: scope A orchestrator.")
    );
    const childA = await createProfile(
      createProfileBody("Scoped child A", "CHILD_A_PERSONA: scope A child.")
    );
    const rootB = await createProfile(
      createProfileBody("Scoped root B", "ROOT_B_PERSONA: scope B orchestrator.")
    );
    const childB = await createProfile(
      createProfileBody("Scoped child B", "CHILD_B_PERSONA: scope B child.")
    );

    const treeA = await createHierarchy({
      name: "Scope tree A",
      rootAgentId: rootA.id,
      namespace: nsA,
      ownerId: ownerA,
      nodes: [
        {
          agentProfileId: childA.id,
          parentAgentProfileId: rootA.id,
          instructions: "CHILD_A_INSTRUCTIONS: stay scoped to A.",
          order: 0,
        },
      ],
    });
    const treeB = await createHierarchy({
      name: "Scope tree B",
      rootAgentId: rootB.id,
      namespace: nsB,
      nodes: [
        {
          agentProfileId: childB.id,
          parentAgentProfileId: rootB.id,
          order: 0,
        },
      ],
    });

    const byNamespaceA = await listHierarchies(nsA);
    expect(byNamespaceA.map((row) => row.id)).toEqual([treeA.id]);
    const byNamespaceB = await listHierarchies(nsB);
    expect(byNamespaceB.map((row) => row.id)).toEqual([treeB.id]);

    const byOwner = await request<AgentHierarchyView[]>(
      `${baseUrl}/hierarchies?ownerId=${encodeURIComponent(ownerA)}`
    );
    expect(byOwner.status).toBe(200);
    expect(byOwner.body.map((row) => row.id)).toEqual([treeA.id]);

    const resolvedByRoot = await request<ResolvedAgentHierarchy>(
      `${baseUrl}/hierarchies/resolve?rootAgentId=${encodeURIComponent(rootA.id)}`
    );
    expect(resolvedByRoot.status).toBe(200);
    expect(resolvedByRoot.body.hierarchyId).toBe(treeA.id);
    expect(resolvedByRoot.body.root.agentProfileId).toBe(rootA.id);
    expect(resolvedByRoot.body.root.children).toHaveLength(1);
    expect(resolvedByRoot.body.root.children[0].agentProfileId).toBe(childA.id);
    expect(resolvedByRoot.body.root.children[0].instructions).toBe(
      "CHILD_A_INSTRUCTIONS: stay scoped to A."
    );

    const resolvedScoped = await request<ResolvedAgentHierarchy>(
      `${baseUrl}/hierarchies/resolve?rootAgentId=${encodeURIComponent(rootB.id)}&namespace=${encodeURIComponent(nsA)}`
    );
    // rootB has no tree in nsA, so the scoped lookup yields an empty body.
    expect(resolvedScoped.status).toBe(200);
    expect(resolvedScoped.body).toBeFalsy();
  });
  const hierarchyService = (): AgentHierarchyService =>
    Service.get<AgentHierarchyService>("harness-agent-hierarchies");

  it("keeps the rules of a team and of a place", async () => {
    const view = await createHierarchy({
      name: "Rules team",
      rootAgentId: root.id,
      namespace: `rules-${randomUUID()}`,
      reviewerAgentId: alpha.id,
      approveSubtasks: "person",
      approveMain: "reviewer",
      reviewRounds: 4,
      tasksAtOnce: 7,
      delivery: "pull-request",
      rules: "Always cite sources.",
      nodes: [
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          reviewerAgentId: gamma.id,
          onFailure: "person",
        },
      ],
    });
    expect(view.reviewerAgentId).toBe(alpha.id);
    expect(view.approveSubtasks).toBe("person");
    expect(view.approveMain).toBe("reviewer");
    expect(view.reviewRounds).toBe(4);
    expect(view.tasksAtOnce).toBe(7);
    expect(view.delivery).toBe("pull-request");
    expect(view.rules).toBe("Always cite sources.");
    const betaNode = view.nodes.find((node) => node.agentProfileId === beta.id)!;
    expect(betaNode.reviewerAgentId).toBe(gamma.id);
    expect(betaNode.onFailure).toBe("person");

    const fetched = await request<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body.reviewerAgentId).toBe(alpha.id);
    expect(fetched.body.reviewRounds).toBe(4);
    expect(fetched.body.rules).toBe("Always cite sources.");
    const fetchedBeta = fetched.body.nodes.find((node) => node.agentProfileId === beta.id)!;
    expect(fetchedBeta.reviewerAgentId).toBe(gamma.id);
    expect(fetchedBeta.onFailure).toBe("person");
  });

  it("null clears, absent keeps", async () => {
    const view = await createHierarchy({
      name: "Clear team",
      rootAgentId: root.id,
      namespace: `clear-${randomUUID()}`,
      reviewerAgentId: alpha.id,
      approveSubtasks: "person",
      approveMain: "reviewer",
      reviewRounds: 4,
      tasksAtOnce: 7,
      delivery: "pull-request",
      rules: "Keep me.",
      nodes: [
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          reviewerAgentId: gamma.id,
          onFailure: "person",
        },
      ],
    });
    const betaNode = view.nodes.find((node) => node.agentProfileId === beta.id)!;

    const cleared = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { reviewerAgentId: null, reviewRounds: null }
    );
    expect(cleared.status).toBe(200);
    expect(cleared.body.reviewerAgentId).toBeUndefined();
    expect(cleared.body.reviewRounds).toBeUndefined();
    expect(cleared.body.approveSubtasks).toBe("person");
    expect(cleared.body.delivery).toBe("pull-request");
    expect(cleared.body.rules).toBe("Keep me.");

    const kept = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { tasksAtOnce: 5 }
    );
    expect(kept.status).toBe(200);
    expect(kept.body.tasksAtOnce).toBe(5);
    expect(kept.body.approveMain).toBe("reviewer");
    expect(kept.body.delivery).toBe("pull-request");
    expect(kept.body.rules).toBe("Keep me.");
    expect(kept.body.reviewerAgentId).toBeUndefined();

    const nodeCleared = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/nodes/${encodeURIComponent(betaNode.id)}`,
      { onFailure: null }
    );
    expect(nodeCleared.status).toBe(200);
    const afterClear = nodeCleared.body.nodes.find((node) => node.id === betaNode.id)!;
    expect(afterClear.onFailure).toBeUndefined();
    expect(afterClear.reviewerAgentId).toBe(gamma.id);

    const nodeKept = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/nodes/${encodeURIComponent(betaNode.id)}`,
      { instructions: "New text." }
    );
    expect(nodeKept.status).toBe(200);
    const afterKeep = nodeKept.body.nodes.find((node) => node.id === betaNode.id)!;
    expect(afterKeep.reviewerAgentId).toBe(gamma.id);
    expect(afterKeep.instructions).toBe("New text.");
  });

  it("a cleared instruction or label is absent from the answers", async () => {
    const view = await createHierarchy({
      name: "Cleared texts",
      rootAgentId: root.id,
      namespace: `cleared-${randomUUID()}`,
      nodes: [
        {
          agentProfileId: alpha.id,
          parentAgentProfileId: root.id,
          instructions: ALPHA_INSTRUCTIONS,
          label: "alpha",
        },
      ],
    });
    const alphaNode = view.nodes.find((node) => node.agentProfileId === alpha.id)!;
    const cleared = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/nodes/${encodeURIComponent(alphaNode.id)}`,
      { instructions: null, label: null }
    );
    expect(cleared.status).toBe(200);
    const clearedNode = cleared.body.nodes.find((entry) => entry.id === alphaNode.id)!;
    expect(clearedNode.instructions).toBeUndefined();
    expect(clearedNode.label).toBeUndefined();

    const fetched = await request<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`
    );
    expect(fetched.status).toBe(200);
    const fetchedNode = fetched.body.nodes.find((entry) => entry.id === alphaNode.id)!;
    expect(fetchedNode.instructions).toBeUndefined();
    expect(fetchedNode.label).toBeUndefined();

    const resolved = await request<ResolvedAgentHierarchy>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/resolve`
    );
    expect(resolved.status).toBe(200);
    expect(resolved.body.root.children).toHaveLength(1);
    const resolvedAlpha = resolved.body.root.children[0];
    expect(resolvedAlpha.agentProfileId).toBe(alpha.id);
    expect(resolvedAlpha.instructions).toBeUndefined();
    expect(resolvedAlpha.label).toBeUndefined();
  });

  it("refuses a reviewer that does not exist and one that reviews itself", async () => {
    const missing = await postJson(`${baseUrl}/hierarchies`, {
      name: "Missing reviewer",
      rootAgentId: root.id,
      namespace: `missing-${randomUUID()}`,
      reviewerAgentId: randomUUID(),
    });
    expect(missing.status).toBe(400);
    expect(missing.text).toContain("reviewerAgentId");

    const selfReview = await postJson(`${baseUrl}/hierarchies`, {
      name: "Self review",
      rootAgentId: root.id,
      namespace: `self-${randomUUID()}`,
      nodes: [
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          reviewerAgentId: beta.id,
        },
      ],
    });
    expect(selfReview.status).toBe(400);
    expect(selfReview.text).toContain("An agent cannot review its own work");

    const view = await createHierarchy({
      name: "Valid rules",
      rootAgentId: root.id,
      namespace: `valid-${randomUUID()}`,
      nodes: [{ agentProfileId: alpha.id, parentAgentProfileId: root.id }],
    });
    const alphaNode = view.nodes.find((node) => node.agentProfileId === alpha.id)!;
    const nodeSelf = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/nodes/${encodeURIComponent(alphaNode.id)}`,
      { reviewerAgentId: alpha.id }
    );
    expect(nodeSelf.status).toBe(400);
    expect(nodeSelf.text).toContain("An agent cannot review its own work");
    const nodeUnknown = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/nodes/${encodeURIComponent(alphaNode.id)}`,
      { reviewerAgentId: randomUUID() }
    );
    expect(nodeUnknown.status).toBe(400);
    expect(nodeUnknown.text).toContain("reviewerAgentId");

    const badChoice = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { approveSubtasks: "nobody" }
    );
    expect(badChoice.status).toBe(400);
    expect(badChoice.text).toContain("approveSubtasks");
    const badNumber = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { reviewRounds: 6 }
    );
    expect(badNumber.status).toBe(400);
    expect(badNumber.text).toContain("reviewRounds");
    const badTasks = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { tasksAtOnce: 0 }
    );
    expect(badTasks.status).toBe(400);
    expect(badTasks.text).toContain("tasksAtOnce");
    const badDelivery = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { delivery: "rebase" }
    );
    expect(badDelivery.status).toBe(400);
    expect(badDelivery.text).toContain("delivery");
    const badFailure = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/nodes/${encodeURIComponent(alphaNode.id)}`,
      { onFailure: "nobody" }
    );
    expect(badFailure.status).toBe(400);
    expect(badFailure.text).toContain("onFailure");
    const longRules = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { rules: "x".repeat(20_001) }
    );
    expect(longRules.status).toBe(400);
    expect(longRules.text).toContain("rules");
  });

  it("a team of before reads with the defaults", async () => {
    const view = await createHierarchy({
      name: "Old team",
      rootAgentId: root.id,
      namespace: `old-${randomUUID()}`,
      nodes: [{ agentProfileId: alpha.id, parentAgentProfileId: root.id }],
    });
    expect(view.reviewerAgentId).toBeUndefined();
    expect(view.approveSubtasks).toBeUndefined();
    expect(view.approveMain).toBeUndefined();
    expect(view.reviewRounds).toBeUndefined();
    expect(view.tasksAtOnce).toBeUndefined();
    expect(view.delivery).toBeUndefined();
    expect(view.rules).toBeUndefined();
    const alphaNode = view.nodes.find((node) => node.agentProfileId === alpha.id)!;
    expect(alphaNode.reviewerAgentId).toBeUndefined();
    expect(alphaNode.onFailure).toBeUndefined();

    const rules = await hierarchyService().rulesOf(view.id);
    expect(rules.teamId).toBe(view.id);
    expect(rules.leadAgentId).toBe(root.id);
    expect(rules.reviewerOf(root.id)).toBeUndefined();
    expect(rules.reviewerOf(alpha.id)).toBeUndefined();
    expect(rules.onFailureOf(alpha.id)).toBe("requester");
    expect(rules.approveSubtasks).toBe("reviewer");
    expect(rules.approveMain).toBe("person");
    expect(rules.reviewRounds).toBe(2);
    expect(rules.tasksAtOnce).toBe(3);
    expect(rules.delivery).toBe("merge");
    expect(rules.rules).toBe("");
    expect(rules.instructionsOf(alpha.id)).toBeUndefined();
  });

  it("the rules of a place win over the ones of the team", async () => {
    const view = await createHierarchy({
      name: "Place rules",
      rootAgentId: root.id,
      namespace: `place-${randomUUID()}`,
      reviewerAgentId: alpha.id,
      approveSubtasks: "person",
      nodes: [
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          reviewerAgentId: gamma.id,
          onFailure: "person",
          instructions: "BETA_PLACE: review carefully.",
        },
        { agentProfileId: gamma.id, parentAgentProfileId: beta.id },
      ],
    });
    const rules: TeamRules = await hierarchyService().rulesOf(view.id);
    expect(rules.reviewerOf(beta.id)).toBe(gamma.id);
    expect(rules.reviewerOf(gamma.id)).toBe(alpha.id);
    expect(rules.reviewerOf(root.id)).toBe(alpha.id);
    expect(rules.onFailureOf(beta.id)).toBe("person");
    expect(rules.onFailureOf(gamma.id)).toBe("requester");
    expect(rules.approveSubtasks).toBe("person");
    expect(rules.instructionsOf(beta.id)).toBe("BETA_PLACE: review carefully.");
  });

  it("under and above follow the tree with three levels", async () => {
    const view = await createHierarchy({
      name: "Three levels",
      rootAgentId: root.id,
      namespace: `levels-${randomUUID()}`,
      nodes: [
        { agentProfileId: alpha.id, parentAgentProfileId: root.id },
        { agentProfileId: gamma.id, parentAgentProfileId: alpha.id },
      ],
    });
    const rules = await hierarchyService().rulesOf(view.id);
    expect(rules.above(root.id)).toBeUndefined();
    expect(rules.above(alpha.id)).toBe(root.id);
    expect(rules.above(gamma.id)).toBe(alpha.id);
    expect(rules.under(root.id)).toEqual([alpha.id, gamma.id]);
    expect(rules.under(alpha.id)).toEqual([gamma.id]);
    expect(rules.under(gamma.id)).toEqual([]);
    expect(rules.members().sort()).toEqual([root.id, alpha.id, gamma.id].sort());
  });

  it("a team created with its places keeps their reviewer and failure", async () => {
    const view = await createHierarchy({
      name: "Places with rules",
      rootAgentId: root.id,
      namespace: `places-${randomUUID()}`,
      nodes: [
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          reviewerAgentId: alpha.id,
          onFailure: "person",
        },
        {
          agentProfileId: gamma.id,
          parentAgentProfileId: beta.id,
          reviewerAgentId: root.id,
          onFailure: "requester",
        },
      ],
    });
    const betaNode = view.nodes.find((node) => node.agentProfileId === beta.id)!;
    const gammaNode = view.nodes.find((node) => node.agentProfileId === gamma.id)!;
    expect(betaNode.reviewerAgentId).toBe(alpha.id);
    expect(betaNode.onFailure).toBe("person");
    expect(gammaNode.reviewerAgentId).toBe(root.id);
    expect(gammaNode.onFailure).toBe("requester");

    const stored = await request<ResolvedAgentHierarchy>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}/resolve`
    );
    expect(stored.status).toBe(200);
    const resolvedBeta = stored.body.root.children[0];
    expect(resolvedBeta.agentProfileId).toBe(beta.id);
    expect(resolvedBeta.reviewerAgentId).toBe(alpha.id);
    expect(resolvedBeta.onFailure).toBe("person");
  });

  it("a reviewer of the team that is one of its agents has no reviewer for its own work", async () => {
    const view = await createHierarchy({
      name: "Reviewer inside",
      rootAgentId: root.id,
      namespace: `inside-${randomUUID()}`,
      reviewerAgentId: beta.id,
      nodes: [
        { agentProfileId: alpha.id, parentAgentProfileId: root.id },
        { agentProfileId: beta.id, parentAgentProfileId: root.id },
      ],
    });
    expect(view.reviewerAgentId).toBe(beta.id);
    const rules = await hierarchyService().rulesOf(view.id);
    expect(rules.reviewerOf(beta.id)).toBeUndefined();
    expect(rules.reviewerOf(alpha.id)).toBe(beta.id);
    expect(rules.reviewerOf(root.id)).toBe(beta.id);
  });

  it("keeps the phases of a team, and refuses a wrong one by its name", async () => {
    const view = await createHierarchy({
      name: "Phases team",
      rootAgentId: root.id,
      namespace: `phases-${randomUUID()}`,
      reviewCriteria: "Check the tests.",
      unlimitedReview: true,
      leadCheckMinutes: 15,
      phases: {
        plan: {
          instructions: "  Split by file.  ",
          skills: ["code-review", "code-review", "git"],
        },
        execute: { instructions: "   " },
        review: { skills: ["review-tools"] },
      },
    });
    expect(view.reviewCriteria).toBe("Check the tests.");
    expect(view.unlimitedReview).toBe(true);
    expect(view.leadCheckMinutes).toBe(15);
    expect(view.phases).toEqual({
      plan: { instructions: "Split by file.", skills: ["code-review", "git"] },
      review: { skills: ["review-tools"] },
    });
    const fetched = await request<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body.phases).toEqual(view.phases);
    expect(fetched.body.reviewCriteria).toBe("Check the tests.");
    expect(fetched.body.unlimitedReview).toBe(true);
    expect(fetched.body.leadCheckMinutes).toBe(15);

    const wrongName = await postJson(`${baseUrl}/hierarchies`, {
      name: "Wrong phase",
      rootAgentId: root.id,
      namespace: `wrong-phase-${randomUUID()}`,
      phases: { deploy: { instructions: "x" } },
    });
    expect(wrongName.status).toBe(400);
    expect(wrongName.text).toContain("phases.deploy");

    const wrongKey = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { phases: { plan: { prompt: "not allowed" } } }
    );
    expect(wrongKey.status).toBe(400);
    expect(wrongKey.text).toContain("phases.plan.prompt");

    const tooManySkills = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      {
        phases: {
          plan: {
            skills: Array.from({ length: 21 }, (_, index) => `skill-${index}`),
          },
        },
      }
    );
    expect(tooManySkills.status).toBe(400);
    expect(tooManySkills.text).toContain("phases.plan.skills");

    const wrongSkill = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { phases: { plan: { skills: ["Not Kebab"] } } }
    );
    expect(wrongSkill.status).toBe(400);
    expect(wrongSkill.text).toContain("phases.plan.skills");

    const empty = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { phases: { plan: { instructions: "   " } } }
    );
    expect(empty.status).toBe(200);
    expect(empty.body.phases).toBeUndefined();

    const badMinutes = await patchJson(
      `${baseUrl}/hierarchies/${encodeURIComponent(view.id)}`,
      { leadCheckMinutes: 4 }
    );
    expect(badMinutes.status).toBe(400);
    expect(badMinutes.text).toContain("leadCheckMinutes");
  });

  it("no limit of rounds is a choice, and absent is the default", async () => {
    const unlimited = await createHierarchy({
      name: "No limit",
      rootAgentId: root.id,
      namespace: `unlimited-${randomUUID()}`,
      reviewRounds: 2,
      unlimitedReview: true,
    });
    expect(unlimited.unlimitedReview).toBe(true);
    expect((await hierarchyService().rulesOf(unlimited.id)).reviewRounds).toBe(
      Number.POSITIVE_INFINITY
    );

    const absent = await createHierarchy({
      name: "Absent limit",
      rootAgentId: root.id,
      namespace: `absent-limit-${randomUUID()}`,
    });
    expect(absent.unlimitedReview).toBeUndefined();
    expect(absent.reviewRounds).toBeUndefined();
    expect(absent.reviewCriteria).toBeUndefined();
    expect(absent.phases).toBeUndefined();
    expect(absent.leadCheckMinutes).toBeUndefined();
    const defaults = await hierarchyService().rulesOf(absent.id);
    expect(defaults.reviewRounds).toBe(2);
    expect(defaults.reviewCriteria).toBe("");
    expect(defaults.leadCheckMinutes).toBeUndefined();

    const limited = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(absent.id)}`,
      { reviewRounds: 0, reviewCriteria: "Cite the line." }
    );
    expect(limited.status).toBe(200);
    expect(limited.body.reviewRounds).toBe(0);
    const rules = await hierarchyService().rulesOf(absent.id);
    expect(rules.reviewRounds).toBe(0);
    expect(rules.reviewCriteria).toBe("Cite the line.");

    const off = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(absent.id)}`,
      { unlimitedReview: false }
    );
    expect(off.status).toBe(200);
    expect(off.body.unlimitedReview).toBeUndefined();
    expect((await hierarchyService().rulesOf(absent.id)).reviewRounds).toBe(0);

    const on = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(absent.id)}`,
      { unlimitedReview: true }
    );
    expect(on.status).toBe(200);
    expect(on.body.unlimitedReview).toBe(true);
    expect((await hierarchyService().rulesOf(absent.id)).reviewRounds).toBe(
      Number.POSITIVE_INFINITY
    );
    const cleared = await patchJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(absent.id)}`,
      { unlimitedReview: null }
    );
    expect(cleared.status).toBe(200);
    expect(cleared.body.unlimitedReview).toBeUndefined();
    expect((await hierarchyService().rulesOf(absent.id)).reviewRounds).toBe(0);
  });

  it("each position has its phases", async () => {
    const view = await createHierarchy({
      name: "Phases by position",
      rootAgentId: root.id,
      namespace: `positions-${randomUUID()}`,
      phases: {
        interview: { instructions: "Ask the person." },
        plan: { instructions: "Plan it." },
        research: { instructions: "Read the code.", skills: ["code-review"] },
        execute: { instructions: "Do the work." },
        verify: { instructions: "Run the tests." },
        repair: { instructions: "Fix it." },
        review: { instructions: "Judge it." },
      },
      nodes: [
        { agentProfileId: alpha.id, parentAgentProfileId: root.id },
        { agentProfileId: beta.id, parentAgentProfileId: alpha.id },
        { agentProfileId: gamma.id, parentAgentProfileId: root.id },
      ],
    });
    const rules = await hierarchyService().rulesOf(view.id);
    expect(rules.positionOf(root.id)).toBe("lead");
    expect(rules.positionOf(alpha.id)).toBe("middle");
    expect(rules.positionOf(beta.id)).toBe("worker");
    expect(rules.positionOf(gamma.id)).toBe("worker");
    expect(rules.positionOf(randomUUID())).toBe("worker");

    expect(rules.phasesOf("lead").map((phase) => phase.name)).toEqual([
      "interview",
      "plan",
      "research",
    ]);
    expect(rules.phasesOf("middle").map((phase) => phase.name)).toEqual([
      "plan",
      "research",
      "execute",
      "verify",
      "repair",
    ]);
    expect(rules.phasesOf("worker").map((phase) => phase.name)).toEqual([
      "execute",
      "verify",
      "repair",
    ]);
    expect(rules.phasesOf("reviewer").map((phase) => phase.name)).toEqual([
      "review",
    ]);
    expect(rules.phasesOf("worker")[0]).toEqual({
      name: "execute",
      instructions: "Do the work.",
      skills: [],
    });
    expect(rules.phasesOf("middle")[1]).toEqual({
      name: "research",
      instructions: "Read the code.",
      skills: ["code-review"],
    });
  });

  it("an agent that reviews a team is not deleted", async () => {
    const reviewer = await createProfile(
      createProfileBody("Team reviewer", "REVIEWER_PERSONA: reviews the team.")
    );
    const placeReviewer = await createProfile(
      createProfileBody("Place reviewer", "PLACE_PERSONA: reviews one place.")
    );
    const free = await createProfile(
      createProfileBody("Free agent", "FREE_PERSONA: no team uses it.")
    );
    const teamReviewer = await createHierarchy({
      name: "Reviewed team",
      rootAgentId: root.id,
      namespace: `reviewer-team-${randomUUID()}`,
      reviewerAgentId: reviewer.id,
      nodes: [{ agentProfileId: alpha.id, parentAgentProfileId: root.id }],
    });
    const refusedTeam = await request(`${baseUrl}/agents/${encodeURIComponent(reviewer.id)}`, {
      method: "DELETE",
    });
    expect(refusedTeam.status).toBe(409);
    expect(refusedTeam.text).toContain(teamReviewer.name);

    const placeTeam = await createHierarchy({
      name: "Reviewed place",
      rootAgentId: root.id,
      namespace: `reviewer-place-${randomUUID()}`,
      nodes: [
        {
          agentProfileId: beta.id,
          parentAgentProfileId: root.id,
          reviewerAgentId: placeReviewer.id,
        },
      ],
    });
    const refusedPlace = await request(
      `${baseUrl}/agents/${encodeURIComponent(placeReviewer.id)}`,
      { method: "DELETE" }
    );
    expect(refusedPlace.status).toBe(409);
    expect(refusedPlace.text).toContain(placeTeam.name);

    const removed = await request(`${baseUrl}/agents/${encodeURIComponent(free.id)}`, {
      method: "DELETE",
    });
    expect(removed.status).toBe(200);
  });

  it("a copy has every field and place, and the original does not change", async () => {
    const reviewer = await createProfile(
      createProfileBody("Copy reviewer", "COPY_REVIEWER: reviews the copies.")
    );
    const source = await createHierarchy({
      name: `Original team ${randomUUID().slice(0, 8)}`,
      description: "Every rule of the team.",
      rootAgentId: root.id,
      maxDepth: 4,
      maxNodes: 12,
      namespace: `copy-${randomUUID()}`,
      ownerId: "owner-copy",
      reviewerAgentId: reviewer.id,
      approveSubtasks: "person",
      approveMain: "reviewer",
      reviewRounds: 3,
      tasksAtOnce: 5,
      delivery: "pull-request",
      rules: "Team rules.",
      reviewCriteria: "Every criterion.",
      unlimitedReview: true,
      leadCheckMinutes: 15,
      phases: {
        plan: { instructions: "Plan it.", skills: ["code-review"] },
        execute: { instructions: "Execute it." },
      },
      nodes: [
        {
          agentProfileId: alpha.id,
          parentAgentProfileId: root.id,
          instructions: "Alpha instructions.",
          label: "Alpha place",
          reviewerAgentId: beta.id,
          onFailure: "person",
        },
        { agentProfileId: beta.id, parentAgentProfileId: alpha.id },
        { agentProfileId: gamma.id, parentAgentProfileId: beta.id },
      ],
    });
    const before = JSON.stringify(source);
    const response = await postJson<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(source.id)}/copy`,
      {}
    );
    expect(response.status).toBe(201);
    const copy = response.body;
    expect(copy.id).not.toBe(source.id);
    expect(copy.name).toBe(`${source.name} (copy)`);
    const fields = [
      "description",
      "rootAgentId",
      "maxDepth",
      "maxNodes",
      "namespace",
      "ownerId",
      "reviewerAgentId",
      "approveSubtasks",
      "approveMain",
      "reviewRounds",
      "tasksAtOnce",
      "delivery",
      "rules",
      "reviewCriteria",
      "unlimitedReview",
      "phases",
      "leadCheckMinutes",
    ] as const;
    for (const field of fields) {
      expect(copy[field], field).toEqual(source[field]);
    }
    const places = (view: AgentHierarchyView) =>
      view.nodes.map((node) => ({
        agentProfileId: node.agentProfileId,
        parentAgentProfileId: node.parentAgentProfileId,
        depth: node.depth,
        order: node.order,
        instructions: node.instructions,
        label: node.label,
        reviewerAgentId: node.reviewerAgentId,
        onFailure: node.onFailure,
      }));
    expect(places(copy)).toEqual(places(source));
    expect(copy.nodeCount).toBe(source.nodeCount);
    const original = await request<AgentHierarchyView>(
      `${baseUrl}/hierarchies/${encodeURIComponent(source.id)}`
    );
    expect(JSON.stringify(original.body)).toBe(before);
  });

  it("the names of the copies do not repeat, and a name of 160 characters is cut", async () => {
    const long = `Copy name ${"x".repeat(160)}`.slice(0, 160);
    const source = await createHierarchy({
      name: long,
      rootAgentId: root.id,
      namespace: `copy-names-${randomUUID()}`,
    });
    const copy = async (id: string): Promise<AgentHierarchyView> => {
      const response = await postJson<AgentHierarchyView>(
        `${baseUrl}/hierarchies/${encodeURIComponent(id)}/copy`,
        {}
      );
      expect(response.status).toBe(201);
      return response.body;
    };
    const first = await copy(source.id);
    expect(first.name.length).toBeLessThanOrEqual(160);
    expect(first.name.endsWith(" (copy)")).toBe(true);
    const second = await copy(source.id);
    expect(second.name.length).toBeLessThanOrEqual(160);
    expect(second.name.endsWith(" (copy 2)")).toBe(true);
    expect(new Set([source.name, first.name, second.name]).size).toBe(3);
    const missing = await postJson(`${baseUrl}/hierarchies/does-not-exist/copy`, {});
    expect(missing.status).toBe(404);
  });

  it("the new fields are the same after the store is opened again", async () => {
    const dir = mkdtempSync(join(tmpdir(), "harness-hierarchy-files-"));
    const alias = `hierarchy-files-${randomUUID()}`;
    const previous = Adapter.current?.alias;
    const reset = (): void => {
      const registry = Injectables.getRegistry() as unknown as {
        cache: Record<symbol, { instance?: unknown }>;
      };
      for (const key of ["harness-agent-hierarchies", "harness-agent-profiles"]) {
        const entry = registry.cache[Symbol.for(key)];
        if (entry) entry.instance = undefined;
      }
      const repositories = (Repository as unknown as { _cache: Record<string, unknown> })
        ._cache;
      for (const key of Object.keys(repositories ?? {})) {
        if (
          [
            "harness_agent_hierarchies",
            "harness_agent_hierarchy_nodes",
            "harness_agent_profiles",
            "harness_agent_profile_versions",
          ].some((prefix) => key.startsWith(prefix))
        ) {
          delete repositories[key];
        }
      }
    };
    const open = async (): Promise<HarnessFilesystemAdapter> => {
      const adapter = new HarnessFilesystemAdapter(
        { user: "harness", rootDir: dir, watch: false },
        alias
      );
      await adapter.initialize();
      Adapter.setCurrent(alias);
      reset();
      return adapter;
    };
    const close = async (adapter: HarnessFilesystemAdapter): Promise<void> => {
      await adapter.shutdown();
      Adapter.unregister(alias);
      reset();
    };
    try {
      const first = await open();
      const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
      const lead = await profiles.create({
        name: "Durable lead",
        persona: "Leads the durable team.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      });
      const hierarchies = Service.get<AgentHierarchyService>("harness-agent-hierarchies");
      const created = await hierarchies.create({
        name: "Durable team",
        rootAgentId: lead.id,
        reviewCriteria: "Durable criteria.",
        unlimitedReview: true,
        leadCheckMinutes: 30,
        phases: {
          plan: { instructions: "Plan it.", skills: ["code-review"] },
          review: { skills: ["review-tools"] },
        },
      });
      await close(first);

      const second = await open();
      try {
        const reopened = Service.get<AgentHierarchyService>("harness-agent-hierarchies");
        const view = await reopened.get(created.id);
        expect(view.reviewCriteria).toBe("Durable criteria.");
        expect(view.unlimitedReview).toBe(true);
        expect(view.leadCheckMinutes).toBe(30);
        expect(view.phases).toEqual({
          plan: { instructions: "Plan it.", skills: ["code-review"] },
          review: { skills: ["review-tools"] },
        });
        const rules = await reopened.rulesOf(created.id);
        expect(rules.reviewCriteria).toBe("Durable criteria.");
        expect(rules.reviewRounds).toBe(Number.POSITIVE_INFINITY);
        expect(rules.leadCheckMinutes).toBe(30);
        expect(rules.phasesOf("middle").map((phase) => phase.name)).toEqual([
          "plan",
        ]);
      } finally {
        await close(second);
      }
    } finally {
      if (previous) Adapter.setCurrent(previous);
      reset();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
