import "reflect-metadata";
import {
  bootHarnessFromLib,
  libService,
  type LibMockLlmService,
} from "../../server/workflow-server-support";
import { postJson, request, serverUrl } from "../../server/server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface AgentView {
  id: string;
  name: string;
  revision: number;
  publishedRevision?: number;
}

interface WorkflowViewShape {
  id: string;
  revision: number;
  publishedRevision?: number;
  badge: string;
  valid: boolean;
  document: Record<string, any>;
}

interface WorkflowVersionShape {
  revision: number;
  contentHash: string;
}

interface WorkflowRunShape {
  id: string;
  status: string;
  pendingNodeId?: string;
  pendingOptions?: string[];
  totalCost: number;
  costByBlock: Record<string, { totalCost: number; calls: number }>;
  results: Array<{ nodeId: string; status: string; cost?: { totalCost: number } }>;
}

interface LlmSelector {
  providerService: LibMockLlmService;
}

const fiveNodeDocument = {
  nodes: [
    { id: "trigger", kind: "trigger", label: "Start" },
    {
      id: "llm",
      kind: "llm",
      label: "Draft",
      prompt: "Summarise {{input}}",
      provider: "deepseek",
      model: "deepseek-flash",
    },
    {
      id: "human",
      kind: "human",
      label: "Approve",
      options: ["approve", "reject"],
    },
    {
      id: "command",
      kind: "command",
      label: "Record",
      command: "echo",
      message: "recorded {{last}}",
    },
    { id: "notify", kind: "notify", label: "Notify", message: "{{last}}" },
  ],
  edges: [
    { from: "trigger", to: "llm" },
    { from: "llm", to: "human" },
    { from: "human", to: "command" },
    { from: "command", to: "notify" },
  ],
  entry: "trigger",
};

describe("M4 REST gate journey over /agents and /workflows", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3314-rest-gate" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);

    const selector = await libService<LlmSelector>("harness-llm");
    selector.providerService.enqueue({
      text: "draft output",
      finishReason: "stop",
      usage: { inputTokens: 1000, outputTokens: 500, totalTokens: 1500 },
    });
  });

  afterAll(async () => {
    await server?.close();
  });

  it("authors an agent, runs the mixed workflow to the gate, approves it, and publishes", async () => {
    // 1. Author the Studio agent through REST.
    const agentCreate = await postJson<AgentView>(`${baseUrl}/agents`, {
      name: "M4 Reviewer",
      persona: "Review the draft.",
      provider: "deepseek",
      model: "deepseek-flash",
      tools: [],
    });
    expect(agentCreate.status).toBe(201);
    expect(agentCreate.body.name).toBe("M4 Reviewer");
    const agentId = agentCreate.body.id;

    const agentList = await request<AgentView[]>(`${baseUrl}/agents`);
    expect(agentList.status).toBe(200);
    expect(agentList.body.map((agent) => agent.id)).toContain(agentId);

    // 2. Validate then create the five-node mixed workflow.
    const validation = await postJson<{
      valid: boolean;
      badge: string;
      order: string[];
    }>(`${baseUrl}/workflows/validate`, { document: fiveNodeDocument });
    expect(validation.status).toBe(201);
    expect(validation.body.valid).toBe(true);
    expect(validation.body.badge).toBe("mixed");
    expect(validation.body.order).toEqual([
      "trigger",
      "llm",
      "human",
      "command",
      "notify",
    ]);

    const created = await postJson<WorkflowViewShape>(`${baseUrl}/workflows`, {
      name: "M4 release gate",
      document: fiveNodeDocument,
    });
    expect(created.status).toBe(201);
    expect(created.body.valid).toBe(true);
    expect(created.body.badge).toBe("mixed");
    const workflowId = created.body.id;

    // 3. Run to the human gate.
    const run = await postJson<WorkflowRunShape>(
      `${baseUrl}/workflows/${workflowId}/run`,
      { input: "hello from parity" }
    );
    expect(run.status).toBe(201);
    expect(run.body.status).toBe("awaiting_human");
    expect(run.body.pendingNodeId).toBe("human");
    expect(run.body.pendingOptions).toEqual(["approve", "reject"]);
    expect(
      run.body.results.find((result) => result.nodeId === "llm")?.status
    ).toBe("succeeded");
    expect(run.body.costByBlock.llm.calls).toBe(1);
    expect(run.body.costByBlock.llm.totalCost).toBeGreaterThan(0);
    expect(run.body.totalCost).toBeGreaterThan(0);
    const runId = run.body.id;

    // The gate must be inert until the decision arrives.
    expect(
      run.body.results.find((result) => result.nodeId === "command")
    ).toBeUndefined();

    // 4. Approve and assert success without a second llm charge.
    const resumed = await postJson<WorkflowRunShape>(
      `${baseUrl}/workflows/runs/${runId}/resume`,
      { decision: "approve" }
    );
    expect(resumed.status).toBe(201);
    expect(resumed.body.status).toBe("succeeded");
    expect(resumed.body.costByBlock.llm.calls).toBe(1);
    expect(resumed.body.totalCost).toBeCloseTo(run.body.totalCost);

    const storedRun = await request<WorkflowRunShape>(
      `${baseUrl}/workflows/runs/${runId}`
    );
    expect(storedRun.status).toBe(200);
    expect(storedRun.body.status).toBe("succeeded");

    const runs = await request<WorkflowRunShape[]>(
      `${baseUrl}/workflows/${workflowId}/runs`
    );
    expect(runs.body.map((entry) => entry.id)).toContain(runId);

    // 5. Publish and assert a new immutable version + revision bump.
    const published = await postJson<WorkflowVersionShape>(
      `${baseUrl}/workflows/${workflowId}/publish`,
      {}
    );
    expect(published.status).toBe(201);
    expect(published.body.revision).toBe(1);
    expect(published.body.contentHash).toMatch(/^[a-f0-9]{64}$/);

    const versions = await request<WorkflowVersionShape[]>(
      `${baseUrl}/workflows/${workflowId}/versions`
    );
    expect(versions.body).toHaveLength(1);
    expect(versions.body[0].revision).toBe(1);

    const fetched = await request<WorkflowViewShape>(
      `${baseUrl}/workflows/${workflowId}`
    );
    expect(fetched.body.revision).toBe(1);
    expect(fetched.body.publishedRevision).toBe(1);
  });
});
