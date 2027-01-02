import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { LlmRequest } from "../../../../src/backend/core/llm/interfaces";
import type { AgentProfileView } from "../../../../src/backend/core/studio/types";
import type { TaskService } from "../../../../src/backend/core/task/TaskService";
import type { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import type { WorkflowTriggerService } from "../../../../src/backend/core/workflow/WorkflowTriggerService";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { bootHarness, postJson, request, serverUrl } from "../../server/server-support";
import { waitFor } from "../../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-cards-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-workflow-cards-home-"));

for (const key of Object.keys(process.env)) {
  if (/^(HARNESS__LLM__|LLM__)|_API_KEY$/.test(key)) delete process.env[key];
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
delete process.env.HARNESS__APPROVAL__TOKEN;
delete process.env.HARNESS__AUTH__TOKEN;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

const NOT_A_MAKER = "Only a block of a workflow that makes cards may use this.";
const LIMIT_REACHED = "This block already made 50 cards.";

function toolCall(id: string, tasks: unknown[]) {
  return {
    id,
    name: "board_task_create",
    arguments: JSON.stringify({ tasks }),
  };
}

describe("workflow cards", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let workflows: WorkflowService;
  let triggers: WorkflowTriggerService;
  let tasks: TaskService;
  let projectId = "";
  const disposers: Array<() => void> = [];

  async function createAgent(body: Record<string, any>): Promise<AgentProfileView> {
    const response = await postJson<AgentProfileView>(`${baseUrl}/agents`, body);
    expect(response.status, response.text).toBe(201);
    return response.body;
  }

  async function publishAgent(agent: AgentProfileView): Promise<void> {
    const response = await request(`${baseUrl}/agents/${agent.id}/publish`, {
      method: "POST",
    });
    expect([200, 201]).toContain(response.status);
  }

  async function createWorkflow(
    name: string,
    nodes: Array<Record<string, any>>,
    edges: Array<Record<string, any>>,
    workflowProjectId?: string
  ): Promise<string> {
    const response = await postJson<any>(`${baseUrl}/workflows`, {
      name,
      document: { nodes, edges, entry: "trigger" },
      ...(workflowProjectId ? { projectId: workflowProjectId } : {}),
    });
    expect(response.status, response.text).toBe(201);
    return response.body.id;
  }

  function cardsWorkflow(
    agentId: string,
    trigger?: Record<string, any>
  ): {
    nodes: Array<Record<string, any>>;
    edges: Array<Record<string, any>>;
  } {
    return {
      nodes: [
        { id: "trigger", kind: "trigger", ...(trigger ? { trigger } : {}) },
        {
          id: "agent",
          kind: "agent",
          agentId,
          prompt: "Make cards",
          config: { makesCards: true },
        },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "agent" },
        { from: "agent", to: "notify" },
      ],
    };
  }

  async function cardsOf(runId: string, blockId = "agent") {
    return tasks.cardsMadeBy(runId, blockId);
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `workflow-cards-${randomUUID()}` },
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
    triggers = Service.get<WorkflowTriggerService>("harness-workflow-triggers");
    tasks = Service.get<TaskService>("harness-tasks");
    disposers.push(triggers.useSurface());
    const project = await postJson<{ id: string }>(`${baseUrl}/projects`, {
      name: "Cards project",
      key: "CRDS",
    });
    expect(project.status, project.text).toBe(201);
    projectId = project.body.id;
  });

  afterAll(async () => {
    for (const dispose of disposers.splice(0)) dispose();
    await server?.close();
  });

  it("a block makes its cards, all or none", async () => {
    const worker = await createAgent({
      name: "Cards worker",
      persona: "CARDS_WORKER",
      provider: "mock",
      model: "mock-model",
    });
    await publishAgent(worker);
    const maker = await createAgent({
      name: "Cards maker",
      persona: "CARDS_MAKER",
      provider: "mock",
      model: "mock-model",
    });
    const document = cardsWorkflow(maker.id);
    const workflowId = await createWorkflow(
      "Cards workflow",
      document.nodes,
      document.edges,
      projectId
    );
    const items = [
      {
        title: "First card",
        description: "Do the first thing",
        acceptance: ["It works"],
        priority: "high",
        agent: worker.name,
      },
      { title: "Second card", needs: [1] },
      { title: "Third card", needs: [2] },
    ];
    mock.enqueue({
      toolCalls: [toolCall("call-cards", items)],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "CARDS_ANSWER", finishReason: "stop" });
    const ran = await workflows.run(workflowId, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    const cards = await cardsOf(ran.id);
    expect(cards.map((card) => card.title)).toEqual([
      "First card",
      "Second card",
      "Third card",
    ]);
    expect(ran.results.find((result) => result.nodeId === "agent")?.cards).toEqual(
      cards.map((card) => ({ id: card.id, title: card.title }))
    );
    for (const card of cards) {
      expect(card.status).toBe("backlog");
      expect(card.source).toBe("local");
      expect(card.projectId).toBe(projectId);
      expect(card.madeBy).toEqual({
        workflowId,
        runId: ran.id,
        blockId: "agent",
      });
      const thread = await tasks.wholeThread(card.id);
      expect(
        thread.some(
          (row) =>
            row.kind === "status" &&
            row.author === "program" &&
            row.text === 'Made by the workflow "Cards workflow"'
        )
      ).toBe(true);
    }
    const [first, second, third] = cards;
    expect(first.agentProfileId).toBe(worker.id);
    expect(first.priority).toBe("high");
    expect(first.acceptance).toEqual(["It works"]);
    expect(second.agentProfileId).toBeUndefined();
    expect((await tasks.dependenciesOf(second.id)).map((dep) => dep.id)).toEqual([
      first.id,
    ]);
    expect((await tasks.dependenciesOf(third.id)).map((dep) => dep.id)).toEqual([
      second.id,
    ]);
    expect(first.id).toMatch(/^made-[0-9a-f]{32}$/);

    const badWorkflow = await createWorkflow(
      "Bad cards workflow",
      document.nodes,
      document.edges,
      projectId
    );
    mock.enqueue({
      toolCalls: [
        toolCall("call-bad", [
          { title: "Fine card" },
          { title: "Broken card", needs: [9] },
          { title: "Last card" },
        ]),
      ],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "BAD_DONE", finishReason: "stop" });
    const badRun = await workflows.run(badWorkflow, { input: "go" });
    expect(badRun.status, JSON.stringify(badRun)).toBe("succeeded");
    expect(await cardsOf(badRun.id)).toEqual([]);
    const conversation = (await sessions.listSessions()).find(
      (session) =>
        session.origin === "agentic" && session.agentProfileId === maker.id
    );
    expect(conversation).toBeTruthy();
    const history = await sessions.history(conversation!.sessionId);
    const refused = history.find(
      (event) =>
        event.type === "tool/result" &&
        JSON.stringify(event.payload).includes("tasks[2]")
    );
    expect(refused).toBeTruthy();
  });

  it("a new try makes no second card", async () => {
    const maker = await createAgent({
      name: "Retry maker",
      persona: "RETRY_MAKER",
      provider: "mock",
      model: "mock-model",
    });
    const document = cardsWorkflow(maker.id);
    const workflowId = await createWorkflow(
      "Retry cards workflow",
      document.nodes,
      document.edges
    );
    const items = [{ title: "Once only" }, { title: "Also once" }];
    mock.enqueue({
      toolCalls: [toolCall("call-once-1", items)],
      finishReason: "tool-calls",
    });
    mock.enqueue({
      toolCalls: [toolCall("call-once-2", items)],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "RETRY_DONE", finishReason: "stop" });
    const ran = await workflows.run(workflowId, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    const cards = await cardsOf(ran.id);
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      const thread = await tasks.wholeThread(card.id);
      expect(thread.filter((row) => row.kind === "status")).toHaveLength(1);
    }
  });

  it("the cards wait and nothing starts", async () => {
    const maker = await createAgent({
      name: "Waiting maker",
      persona: "WAITING_MAKER",
      provider: "mock",
      model: "mock-model",
    });
    const worker = await createAgent({
      name: "Waiting worker",
      persona: "WAITING_WORKER",
      provider: "mock",
      model: "mock-model",
    });
    await publishAgent(worker);
    const document = cardsWorkflow(maker.id);
    const workflowId = await createWorkflow(
      "Waiting cards workflow",
      document.nodes,
      document.edges
    );
    mock.enqueue({
      toolCalls: [
        toolCall("call-wait", [
          { title: "Wait card", agent: worker.name },
        ]),
      ],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "WAIT_DONE", finishReason: "stop" });
    const before = (await sessions.listSessions()).length;
    const ran = await workflows.run(workflowId, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    const [card] = await cardsOf(ran.id);
    expect(card.status).toBe("backlog");
    expect(card.startedAt).toBeUndefined();
    expect(card.agentProfileId).toBe(worker.id);
    const after = await sessions.listSessions();
    expect(
      after.some(
        (session) => session.taskId === card.id && session.sessionId !== undefined
      )
    ).toBe(false);
    expect(after.filter((session) => session.taskId === card.id)).toHaveLength(0);
    expect(after.length).toBeGreaterThan(before);
  });

  it("only a block that makes cards has the tool", async () => {
    const plain = await createAgent({
      name: "Plain agent",
      persona: "PLAIN_AGENT",
      provider: "mock",
      model: "mock-model",
    });
    const document = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        { id: "agent", kind: "agent", agentId: plain.id, prompt: "Work" },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "agent" },
        { from: "agent", to: "notify" },
      ],
    };
    const workflowId = await createWorkflow(
      "Plain agent workflow",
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
      mock.enqueue({
        toolCalls: [
          { id: "call-plain", name: "board_task_create", arguments: JSON.stringify({ tasks: [{ title: "Nope" }] }) },
        ],
        finishReason: "tool-calls",
      });
      mock.enqueue({ text: "PLAIN_DONE", finishReason: "stop" });
      const ran = await workflows.run(workflowId, { input: "go" });
      expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
      expect(requests.length).toBeGreaterThan(0);
      for (const sent of requests) {
        const names = (sent.tools ?? []).map((entry) => entry.name);
        expect(names).not.toContain("board_task_create");
      }
      const conversation = (await sessions.listSessions()).find(
        (session) =>
          session.origin === "agentic" && session.agentProfileId === plain.id
      );
      expect(conversation).toBeTruthy();
    } finally {
      dispose();
    }
    // A conversation with no block.
    const plainSession = await sessions.createSession({
      sessionId: `plain-${randomUUID()}`,
      title: "Plain conversation",
      model: "mock-model",
      agentProfileId: plain.id,
      status: "active",
    });
    const refused = await tools.execute(plainSession.sessionId, [
      { id: "call-plain-conv", name: "board_task_create", args: { tasks: [{ title: "No" }] } },
    ]);
    expect(refused[0].isError).toBe(true);
    expect(refused[0].content).toBe(NOT_A_MAKER);
    // A conversation of a team.
    const teamSession = await sessions.createSession({
      sessionId: `team-${randomUUID()}`,
      title: "Team conversation",
      model: "mock-model",
      agentProfileId: plain.id,
      orchestration: { teamId: `missing-team-${randomUUID()}`, worktrees: false },
      status: "active",
    });
    const pre = await bus.dispatch<Record<string, any>>("agent/pre-step", {
      assembly: {
        tools: [
          {
            name: "board_task_create",
            description: "cards",
            parameters: { type: "object" },
          },
        ],
        sections: [],
        contexts: [],
        variables: {},
      },
      request: {},
      sessionId: teamSession.sessionId,
      turnId: "turn-team",
      step: 0,
    });
    expect(
      (pre.assembly.tools as Array<{ name: string }>).map((entry) => entry.name)
    ).not.toContain("board_task_create");
    const refusedTeam = await tools.execute(teamSession.sessionId, [
      { id: "call-team", name: "board_task_create", args: { tasks: [{ title: "No" }] } },
    ]);
    expect(refusedTeam[0].isError).toBe(true);
    expect(refusedTeam[0].content).toBe(NOT_A_MAKER);
  });

  it("a workflow that hears new cards does not start itself, and another one does", async () => {
    const maker = await createAgent({
      name: "Loop maker",
      persona: "LOOP_MAKER",
      provider: "mock",
      model: "mock-model",
    });
    const trigger = { kind: "task", event: "created" };
    const makerDoc = cardsWorkflow(maker.id, trigger);
    const makerId = await createWorkflow(
      "Self hearing maker",
      makerDoc.nodes,
      makerDoc.edges
    );
    const listenerId = await createWorkflow(
      "Cards listener",
      [
        { id: "trigger", kind: "trigger", trigger },
        { id: "notify", kind: "notify", message: "heard {{event.text}}" },
      ],
      [{ from: "trigger", to: "notify" }]
    );
    await workflows.publish(makerId);
    await workflows.publish(listenerId);
    await triggers.set(makerId, { on: true, atOnce: 3, perHour: 50 });
    await triggers.set(listenerId, { on: true, atOnce: 3, perHour: 50 });
    try {
      mock.enqueue({
        toolCalls: [toolCall("call-loop", [{ title: "Loop card" }])],
        finishReason: "tool-calls",
      });
      mock.enqueue({ text: "LOOP_DONE", finishReason: "stop" });
      const ran = await workflows.run(makerId, { input: "go" });
      expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
      await waitFor(
        async () => (await workflows.listRuns(listenerId)).length,
        (count) => count > 0,
        15000,
        50
      );
      const listenerRuns = await workflows.listRuns(listenerId);
      expect(listenerRuns.length).toBeGreaterThan(0);
      const makerRuns = await workflows.listRuns(makerId);
      expect(makerRuns.every((run) => run.id === ran.id)).toBe(true);
      expect(makerRuns).toHaveLength(1);
    } finally {
      await triggers.set(makerId, { on: false });
      await triggers.set(listenerId, { on: false });
    }
  });

  it("at most 50 cards of one block", async () => {
    const maker = await createAgent({
      name: "Limit maker",
      persona: "LIMIT_MAKER",
      provider: "mock",
      model: "mock-model",
    });
    const document = cardsWorkflow(maker.id);
    const workflowId = await createWorkflow(
      "Limit cards workflow",
      document.nodes,
      document.edges
    );
    const batch = (start: number, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        title: `Card ${start + index}`,
      }));
    mock.enqueue({
      toolCalls: [toolCall("call-20-a", batch(0, 20))],
      finishReason: "tool-calls",
    });
    mock.enqueue({
      toolCalls: [toolCall("call-20-b", batch(20, 20))],
      finishReason: "tool-calls",
    });
    mock.enqueue({
      toolCalls: [toolCall("call-10", batch(40, 10))],
      finishReason: "tool-calls",
    });
    mock.enqueue({
      toolCalls: [toolCall("call-10-again", batch(40, 10))],
      finishReason: "tool-calls",
    });
    mock.enqueue({
      toolCalls: [toolCall("call-one-more", batch(50, 1))],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "LIMIT_DONE", finishReason: "stop" });
    const ran = await workflows.run(workflowId, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    const cards = await cardsOf(ran.id);
    expect(cards).toHaveLength(50);
    const conversation = (await sessions.listSessions()).find(
      (session) =>
        session.origin === "agentic" && session.agentProfileId === maker.id
    );
    expect(conversation).toBeTruthy();
    const history = await sessions.history(conversation!.sessionId);
    const refused = history.filter(
      (event) =>
        event.type === "tool/result" &&
        JSON.stringify(event.payload).includes(LIMIT_REACHED)
    );
    expect(refused).toHaveLength(1);
  });
});
