/**
 * @module harness/tests/integration/core/task/task-talk-tool.test
 * @summary The tool `task_talk` on the real server: where it is offered, whom it
 * reaches, the refusals and the answer that comes back.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { DEFAULT_ENABLED_PLUGINS } from "../../../../src/backend/core/config";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { AgenticRunService } from "../../../../src/backend/core/agentic/AgenticRunService";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { LlmRequest } from "../../../../src/backend/core/llm/interfaces";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { TaskService } from "../../../../src/backend/core/task/TaskService";
import type { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import {
  agentCallName,
  agentCallNames,
} from "../../../../src/shared/agents";
import type { ToolResult } from "../../../../src/backend/core/tools/Tool";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  bootHarness,
  request,
  serverUrl,
  sessionsApi,
} from "../../server/server-support";
import {
  removeDir,
  sleep,
  waitFor,
} from "../../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const root = mkdtempSync(join(tmpdir(), "harness-task-talk-tool-"));
const workspaceRoot = join(root, "workspace-root");
const harnessHome = join(root, "home");
for (const dir of [workspaceRoot, harnessHome]) mkdirSync(dir, { recursive: true });

const TOKEN = "task-talk-tool-token";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

interface Captured {
  sessionId?: string;
  tools: Array<{ name: string; description: string; parameters: any }>;
  system: string;
  agentInstructions?: string;
  messages: LlmRequest["messages"];
}

function textContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .map((block) => block.text ?? "")
    .join("");
}

function systemOf(request: LlmRequest): string {
  const parts: string[] = [];
  if (typeof request.system === "string" && request.system.length > 0) {
    parts.push(request.system);
  }
  for (const message of request.messages ?? []) {
    if (message.role === "system") parts.push(textContent(message.content));
  }
  return parts.join("\n\n");
}

function userText(request: Captured): string {
  return (request.messages ?? [])
    .filter((message) => message.role === "user")
    .map((message) => textContent(message.content))
    .join("\n");
}

function toolNames(request: Captured): string[] {
  return request.tools.map((tool) => tool.name);
}

function taskTools(request: Captured): string[] {
  return toolNames(request).filter((name) => name.startsWith("task_"));
}

function talkTool(request: Captured): Captured["tools"][number] | undefined {
  return request.tools.find((tool) => tool.name === "task_talk");
}

function talkEnum(request: Captured): string[] {
  const agent = talkTool(request)?.parameters?.properties?.agent as
    | { enum?: string[] }
    | undefined;
  return agent?.enum ?? [];
}

function parseResult(result: ToolResult | undefined): Record<string, any> | undefined {
  if (!result || result.isError) return undefined;
  try {
    return JSON.parse(result.content) as Record<string, any>;
  } catch {
    return undefined;
  }
}

describe("task_talk on the real server", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let mock: MockLlmService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let sessions: SessionLogService;
  let tasks: TaskService;
  let flow: TaskFlowService;
  let runs: AgenticRunService;
  let workspaceId: string;
  let counter = 0;
  const requests: Captured[] = [];
  /** Persona blocked on purpose, the release, and who saw the block. */
  let blockedPersona: string | undefined;
  let releaseBlocked: (() => void) | undefined;
  let blockedSeen: (() => void) | undefined;

  async function call(
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: any; text: string }> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${TOKEN}`,
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    return request(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }

  async function newProfile(
    prefix: string,
    extra: Record<string, unknown> = {}
  ): Promise<any> {
    counter += 1;
    const name = `${prefix} ${counter}`;
    return profiles.create({
      name,
      description: `${prefix} description`,
      persona: `${agentCallName(name).toUpperCase().replace(/-/g, "_")}_PERSONA`,
      provider: "mock",
      model: "mock-model",
      tools: [],
      ...extra,
    });
  }

  async function callNameOf(profileId: string): Promise<string> {
    const list = await profiles.list();
    const names = agentCallNames(list);
    return names.get(profileId) ?? profileId;
  }

  async function newTeam(
    name: string,
    rootAgentId: string,
    nodes: Array<{ agentProfileId: string; parentAgentProfileId?: string }> = [],
    extra: Record<string, unknown> = {}
  ): Promise<string> {
    const created = await hierarchies.create({
      name,
      rootAgentId,
      nodes,
      ...extra,
    });
    return created.id;
  }

  async function newWorkspace(name: string): Promise<string> {
    const dir = join(root, `${name}-${counter}-${Date.now()}`);
    mkdirSync(dir, { recursive: true });
    const created = await call("POST", "/workspaces", {
      path: dir,
      title: name,
    });
    expect(created.status, created.text).toBe(201);
    return created.body.workspace?.workspaceId ?? created.body.workspaceId;
  }

  const openMain = async (agentId: string): Promise<any> => {
    const opened = await call("POST", "/agent-conversations", {
      agentId,
      workspaceId,
    });
    expect(opened.status, opened.text).toBe(201);
    return opened.body;
  };

  const openOrdinary = async (extra: Record<string, unknown> = {}): Promise<any> => {
    const created = await call("POST", "/sessions", {
      title: "Ordinary chat",
      workspaceId,
      ...extra,
    });
    expect(created.status, created.text).toBe(201);
    return created.body;
  };

  const talkSession = async (
    agentProfileId: string,
    requesterSessionId: string,
    options: {
      answerOnly?: boolean;
      teamId?: string;
      description?: string;
    } = {}
  ): Promise<{ talk: any; session: any }> => {
    const talk = await tasks.createTalk({
      title: "Talk",
      description: options.description ?? "Please answer",
      agentProfileId,
      requesterSessionId,
      ...(options.answerOnly ? { answerOnly: true } : {}),
      ...(options.teamId ? { teamId: options.teamId } : {}),
      workspaceId,
    });
    const session = await sessions.createSession({
      title: "Talk conversation",
      model: "mock-model",
      workspaceId,
      agentProfileId,
      taskId: talk.id,
    });
    await tasks.settle(talk.id, {
      sessionId: session.sessionId,
      ...(options.teamId ? { teamId: options.teamId } : {}),
    });
    return { talk: await tasks.get(talk.id), session };
  };

  const taskSession = async (
    agentProfileId: string,
    teamId: string,
    title = "Task of the team"
  ): Promise<{ task: any; session: any }> => {
    const task = await tasks.create({
      title,
      description: "Work of the team",
      status: "todo",
      kind: "work",
      workspaceId,
      agentProfileId,
    });
    const session = await sessions.createSession({
      title,
      model: "mock-model",
      workspaceId,
      agentProfileId,
      taskId: task.id,
    });
    await tasks.settle(task.id, { sessionId: session.sessionId, teamId });
    return { task: await tasks.get(task.id), session };
  };

  const setTalk = async (talk: string): Promise<void> => {
    const answer = await call("PUT", "/agents/settings", { talk });
    expect(answer.status, answer.text).toBe(200);
  };

  const send = async (
    sessionId: string,
    content: string
  ): Promise<void> => {
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/messages`,
      { content }
    );
    expect(sent.status, sent.text).toBe(201);
  };

  const waitIdle = async (sessionId: string): Promise<void> => {
    const api = await sessionsApi(server);
    await api.whenIdle(sessionId);
  };

  const history = async (sessionId: string): Promise<any[]> =>
    sessions.history(sessionId);

  const turnEnds = async (sessionId: string): Promise<number> =>
    (await history(sessionId)).filter((event) => event.type === "turn/end")
      .length;

  const waitTurnEnds = async (
    sessionId: string,
    count: number
  ): Promise<void> => {
    await waitFor(
      () => turnEnds(sessionId),
      (value) => value >= count,
      30_000,
      25
    );
  };

  const toolResults = async (sessionId: string): Promise<ToolResult[]> => {
    const list = await history(sessionId);
    return list
      .filter((event) => event.type === "tool/result")
      .map((event) => (event.payload as any).result as ToolResult);
  };

  const sessionRequests = (sessionId: string): Captured[] =>
    requests.filter((entry) => entry.sessionId === sessionId);

  const waitRequests = async (
    sessionId: string,
    count: number
  ): Promise<Captured[]> =>
    waitFor(
      () => sessionRequests(sessionId),
      (list) => list.length >= count,
      30_000,
      25
    );

  const waitToolResults = async (
    sessionId: string,
    count: number
  ): Promise<ToolResult[]> =>
    waitFor(
      () => toolResults(sessionId),
      (list) => list.length >= count,
      30_000,
      25
    );

  const waitTalk = async (
    talkId: string,
    status: "done" | "cancelled" = "done"
  ): Promise<any> =>
    waitFor(
      () => tasks.get(talkId),
      (task) => task.status === status,
      30_000,
      25
    );

  /** One turn whose first model answer is the given tool calls. */
  const toolTurn = async (
    sessionId: string,
    content: string,
    toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }>
  ): Promise<void> => {
    expect(mock.pendingResponses).toBe(0);
    mock.enqueue({
      toolCalls: toolCalls.map((callInfo) => ({
        id: callInfo.id,
        name: callInfo.name,
        arguments: JSON.stringify(callInfo.args),
      })),
      finishReason: "tool-calls",
    });
    await send(sessionId, content);
  };

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "task-talk-tool" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [...DEFAULT_ENABLED_PLUGINS],
    });
    baseUrl = serverUrl(server);
    bus = Service.get<EventBus>("harness-event-bus");
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    hierarchies = Service.get<AgentHierarchyService>("harness-agent-hierarchies");
    sessions = Service.get<SessionLogService>("harness-sessions");
    tasks = Service.get<TaskService>("harness-tasks");
    flow = Service.get<TaskFlowService>("harness-task-flow");
    runs = Service.get<AgenticRunService>("harness-agentic-runs");
    workspaceId = await newWorkspace("main-workspace");
    bus.register("agent/request", "serial", (payload: LlmRequest) => {
      requests.push({
        ...(payload.sessionId ? { sessionId: payload.sessionId } : {}),
        tools: (payload.tools ?? []).map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: structuredClone(tool.parameters ?? {}),
        })),
        system: systemOf(payload),
        ...(payload.agentInstructions !== undefined
          ? { agentInstructions: payload.agentInstructions }
          : {}),
        messages: [...(payload.messages ?? [])],
      });
      return undefined;
    });
    const client = mock.mockClient as unknown as {
      stream: (
        body: Record<string, unknown>,
        options?: { signal?: AbortSignal }
      ) => AsyncIterable<string>;
    };
    const original = client.stream.bind(client);
    client.stream = async function* (body, options) {
      if (blockedPersona && JSON.stringify(body.messages ?? []).includes(blockedPersona)) {
        const release = new Promise<void>((resolve) => {
          releaseBlocked = resolve;
        });
        blockedSeen?.();
        await release;
      }
      yield* original(body, options);
    };
  });

  afterEach(async () => {
    blockedPersona = undefined;
    releaseBlocked?.();
    releaseBlocked = undefined;
    blockedSeen = undefined;
    const client = mock.mockClient as unknown as {
      responses?: unknown[];
      cursor?: number;
    };
    if (client.responses) client.responses.length = 0;
    if (typeof client.cursor === "number") client.cursor = 0;
    await call("PUT", "/agents/settings", { talk: "under" });
    await sleep(20);
  });

  afterAll(async () => {
    delete process.env.HARNESS__AUTH__TOKEN;
    await server?.close();
    await removeDir(root);
  });

  it("is offered only where somebody may be asked", async () => {
    await setTalk("team");
    const lead = await newProfile("Lead");
    const worker = await newProfile("Worker");
    const other = await newProfile("Other");
    const reviewer = await newProfile("Reviewer");
    const teamId = await newTeam("Offer Team", lead.id, [
      { agentProfileId: worker.id, parentAgentProfileId: lead.id },
      { agentProfileId: other.id, parentAgentProfileId: lead.id },
    ], { reviewerAgentId: reviewer.id });

    // Review: no task tool at all.
    const reviewTask = await tasks.create({
      title: "Reviewed task",
      description: "Do the work",
      status: "todo",
      kind: "work",
      workspaceId,
      agentProfileId: worker.id,
    });
    await tasks.settle(reviewTask.id, { teamId });
    const reviewView = await runs.start({
      taskId: reviewTask.id,
      attempt: 1,
      rootAgentId: reviewer.id,
      prompt: "Review the work",
      role: "review",
      workspaceId,
    });
    const reviewSessionId =
      ((reviewView as any).rootSessionId ?? reviewView.runId) as string;
    const reviewCaptured = await waitRequests(reviewSessionId, 1);
    expect(taskTools(reviewCaptured[0])).toEqual([]);
    await waitIdle(reviewSessionId);
    await runs.cancel(reviewView.runId).catch(() => undefined);

    // Talk with answerOnly: none of the task tools, no talk text.
    const requester = await openMain(lead.id);
    const answerOnly = await talkSession(worker.id, requester.sessionId, {
      answerOnly: true,
      teamId,
      description: "Only answer",
    });
    await send(answerOnly.session.sessionId, "Please answer");
    const answerOnlyCaptured = await waitRequests(answerOnly.session.sessionId, 1);
    expect(taskTools(answerOnlyCaptured[0])).toEqual([]);
    expect(answerOnlyCaptured[0].agentInstructions ?? "").not.toContain(
      "Give the person the result"
    );
    await waitIdle(answerOnly.session.sessionId);

    // Talk: the four tools and the talk text.
    const talk = await talkSession(worker.id, requester.sessionId, {
      teamId,
      description: "Work for the lead",
    });
    expect(flow.settings().talk).toBe("team");
    expect(await flow.talkReachOf(talk.session.sessionId)).toEqual([other.id]);
    await send(talk.session.sessionId, "Do it");
    const talkCaptured = await waitRequests(talk.session.sessionId, 1);
    expect(taskTools(talkCaptured[0]).sort()).toEqual(
      ["task_cancel", "task_list", "task_read", "task_talk"]
    );
    expect(talkEnum(talkCaptured[0])).toContain(await callNameOf(other.id));
    expect(talkEnum(talkCaptured[0])).not.toContain(await callNameOf(worker.id));
    expect(talkEnum(talkCaptured[0])).not.toContain(await callNameOf(lead.id));
    expect(talkTool(talkCaptured[0])?.description).toContain("Agents you may ask: ");
    const talkText = talkCaptured[0].agentInstructions ?? "";
    expect(talkText).toContain("Give ");
    expect(talkText).toContain("the result in your own words");
    await waitIdle(talk.session.sessionId);
    await flow
      .cancel(talk.talk.id, { by: "test", reason: "done" })
      .catch(() => undefined);

    // Lead of an orchestration: as today and task_talk.
    const opened = await call("POST", "/orchestrations", {
      workspaceId,
      teamId,
      title: "Lead chat",
    });
    expect(opened.status, opened.text).toBe(201);
    const leadSessionId = opened.body.sessionId;
    await send(leadSessionId, "hello");
    const leadCaptured = await waitRequests(leadSessionId, 1);
    expect(taskTools(leadCaptured[0])).toContain("task_talk");
    expect(talkEnum(leadCaptured[0])).toContain(await callNameOf(worker.id));
    expect(leadCaptured[0].system).toContain(
      "- To ask something of another agent without giving it a task, use task_talk."
    );
    await waitIdle(leadSessionId);

    // A task of a team: as today and task_talk.
    const assigned = await taskSession(worker.id, teamId);
    await send(assigned.session.sessionId, "hello");
    const taskCaptured = await waitRequests(assigned.session.sessionId, 1);
    expect(taskTools(taskCaptured[0])).toContain("task_talk");
    expect(taskCaptured[0].system).toContain(
      "- To ask something of another agent without giving it a task, use task_talk."
    );
    await waitIdle(assigned.session.sessionId);

    // A main conversation: the four tools, task_code for who leads others, and the main text.
    const main = await openMain(lead.id);
    await send(main.sessionId, "hello");
    const mainCaptured = await waitRequests(main.sessionId, 1);
    expect(taskTools(mainCaptured[0]).sort()).toEqual(
      ["task_cancel", "task_code", "task_list", "task_read", "task_talk"]
    );
    expect(mainCaptured[0].agentInstructions).toContain(
      `You are ${lead.name}. The person talks to you in this conversation, and it stays.`
    );
    await waitIdle(main.sessionId);

    // An ordinary conversation: none of them.
    const ordinary = await openOrdinary();
    await send(ordinary.sessionId, "hello");
    const ordinaryCaptured = await waitRequests(ordinary.sessionId, 1);
    expect(taskTools(ordinaryCaptured[0])).toEqual([]);
    await waitIdle(ordinary.sessionId);

    // With nobody to ask: none of the four and no asking lines in a main conversation or a talk.
    await setTalk("under");
    const solo = await newProfile("Solo");
    const soloMain = await openMain(solo.id);
    await send(soloMain.sessionId, "hello");
    const soloCaptured = await waitRequests(soloMain.sessionId, 1);
    expect(taskTools(soloCaptured[0])).toEqual([]);
    expect(soloCaptured[0].agentInstructions ?? "").not.toContain("task_talk");
    await waitIdle(soloMain.sessionId);
    // Allowed to ask for code with nobody else to ask: task_code alone and the code line.
    const soloCode = await newProfile("Solo Code", { askCode: true });
    const soloCodeMain = await openMain(soloCode.id);
    await send(soloCodeMain.sessionId, "hello");
    const soloCodeCaptured = await waitRequests(soloCodeMain.sessionId, 1);
    expect(taskTools(soloCodeCaptured[0])).toEqual(["task_code"]);
    expect(soloCodeCaptured[0].agentInstructions).toContain(
      "- To change code, use task_code: the change is made in a folder of its own, checked and reviewed. Do not edit files here."
    );
    expect(soloCodeCaptured[0].agentInstructions ?? "").not.toContain("task_talk");
    await waitIdle(soloCodeMain.sessionId);
    const workerLeaf = await newProfile("Leaf");
    const leafTeam = await newTeam("Leaf Team", lead.id, [
      { agentProfileId: workerLeaf.id, parentAgentProfileId: lead.id },
    ]);
    const leafTalk = await talkSession(workerLeaf.id, soloMain.sessionId, {
      teamId: leafTeam,
      description: "Nobody under me",
    });
    await send(leafTalk.session.sessionId, "hello");
    const leafCaptured = await waitRequests(leafTalk.session.sessionId, 1);
    expect(taskTools(leafCaptured[0])).toEqual([]);
    expect(leafCaptured[0].agentInstructions ?? "").not.toContain("task_talk");
    await waitIdle(leafTalk.session.sessionId);
  });

  it("never back to one that waits", async () => {
    await setTalk("team");
    const a = await newProfile("Chain A");
    const b = await newProfile("Chain B");
    const c = await newProfile("Chain C");
    const teamId = await newTeam("Chain Team", a.id, [
      { agentProfileId: b.id, parentAgentProfileId: a.id },
      { agentProfileId: c.id, parentAgentProfileId: a.id },
    ]);
    const aMain = await openMain(a.id);
    const aCall = await callNameOf(a.id);
    const bCall = await callNameOf(b.id);

    // A-A: an agent never asks itself.
    expect(await flow.talkReachOf(aMain.sessionId)).not.toContain(a.id);
    await expect(
      flow.talk(
        { sessionId: aMain.sessionId },
        { agentProfileId: a.id, text: "self" }
      )
    ).rejects.toThrow(/waits for you/);

    // A-B-A: the talk of B cannot ask A back.
    const ab = await talkSession(b.id, aMain.sessionId, {
      teamId,
      description: "A asks B",
    });
    expect(await flow.talkReachOf(ab.session.sessionId)).not.toContain(a.id);
    await expect(
      flow.talk(
        { sessionId: ab.session.sessionId },
        { agentProfileId: a.id, text: "back to A" }
      )
    ).rejects.toThrow(new RegExp(`${aCall} waits for you`));

    // A-B-C-A: the talk of C cannot ask A back, at any distance.
    const bc = await talkSession(c.id, ab.session.sessionId, {
      teamId,
      description: "B asks C",
    });
    const cReach = await flow.talkReachOf(bc.session.sessionId);
    expect(cReach).not.toContain(a.id);
    expect(cReach).not.toContain(b.id);
    await expect(
      flow.talk(
        { sessionId: bc.session.sessionId },
        { agentProfileId: a.id, text: "back to A" }
      )
    ).rejects.toThrow(new RegExp(`${aCall} waits for you`));
    await expect(
      flow.talk(
        { sessionId: bc.session.sessionId },
        { agentProfileId: b.id, text: "back to B" }
      )
    ).rejects.toThrow(new RegExp(`${bCall} waits for you`));

    // Two crossed main conversations are both allowed and answered.
    const other = await newProfile("Crossed Other");
    const mainA = await openMain(a.id);
    const mainB = await openMain(other.id);
    const bOfOther = await callNameOf(other.id);
    await setTalk("under");

    await toolTurn(mainA.sessionId, `@agent:${bOfOther} ask the other`, [
      {
        id: "call-a-b",
        name: "task_talk",
        args: { agent: bOfOther, message: "question from A" },
      },
    ]);
    await waitToolResults(mainA.sessionId, 1);
    const firstResult = await waitFor(
      async () => (await toolResults(mainA.sessionId))[0],
      (result) => Boolean(result) && !result.isError,
      30_000,
      25
    );
    const firstTalkId = String(parseResult(firstResult)?.taskId ?? "");
    expect(firstTalkId).toBeTruthy();
    await waitTalk(firstTalkId);
    const mainARequests = await waitRequests(mainA.sessionId, 3);
    expect(mainARequests.length).toBeGreaterThanOrEqual(3);
    await waitTurnEnds(mainA.sessionId, 2);
    await waitIdle(mainA.sessionId);

    await toolTurn(mainB.sessionId, `@agent:${aCall} ask A`, [
      {
        id: "call-b-a",
        name: "task_talk",
        args: { agent: aCall, message: "question from B" },
      },
    ]);
    await waitToolResults(mainB.sessionId, 1);
    const secondResult = await waitFor(
      async () => (await toolResults(mainB.sessionId))[0],
      (result) => Boolean(result) && !result.isError,
      30_000,
      25
    );
    const secondTalkId = String(parseResult(secondResult)?.taskId ?? "");
    expect(secondTalkId).toBeTruthy();
    await waitTalk(secondTalkId);
    await waitRequests(mainB.sessionId, 3);
    await waitTurnEnds(mainB.sessionId, 2);
    await waitIdle(mainB.sessionId);

    const all = await tasks.list({ kinds: ["talk"] });
    expect(all.find((task) => task.id === firstTalkId)?.status).toBe("done");
    expect(all.find((task) => task.id === secondTalkId)?.status).toBe("done");
  });

  it("a name in the message of the person", async () => {
    await setTalk("under");
    const target = await newProfile("Named Target");
    const targetCall = await callNameOf(target.id);

    // Main conversation: the named agent is the one it may ask, and the mark says task_talk.
    const mainAgent = await newProfile("Named Main");
    const main = await openMain(mainAgent.id);
    await send(main.sessionId, `@agent:${targetCall} please ask it`);
    const mainCaptured = await waitRequests(main.sessionId, 1);
    expect(talkEnum(mainCaptured[0])).toEqual([targetCall]);
    expect(await flow.talkReachOf(main.sessionId)).toEqual([target.id]);
    const marks = (await history(main.sessionId)).filter(
      (event) => event.type === "developer/message"
    );
    expect(
      marks.some((event) =>
        String((event.payload as any)?.message?.content ?? "").includes(
          `Ask it with task_talk, with agent "${targetCall}"`
        )
      )
    ).toBe(true);
    await waitIdle(main.sessionId);

    // Lead: the named agent is added to the ones under it.
    const lead = await newProfile("Named Lead");
    const worker = await newProfile("Named Worker");
    const workerCall = await callNameOf(worker.id);
    const teamId = await newTeam("Named Team", lead.id, [
      { agentProfileId: worker.id, parentAgentProfileId: lead.id },
    ]);
    const opened = await call("POST", "/orchestrations", {
      workspaceId,
      teamId,
      title: "Named lead",
    });
    expect(opened.status, opened.text).toBe(201);
    const leadSessionId = opened.body.sessionId;
    const leadAgent = await newProfile("Named Extra");
    const extraCall = await callNameOf(leadAgent.id);
    await send(leadSessionId, `@agent:${extraCall} help`);
    const leadCaptured = await waitRequests(leadSessionId, 1);
    const leadEnum = talkEnum(leadCaptured[0]);
    expect(leadEnum).toContain(workerCall);
    expect(leadEnum).toContain(extraCall);
    expect(leadEnum.indexOf(extraCall)).toBeGreaterThan(leadEnum.indexOf(workerCall));
    const leadMarks = (await history(leadSessionId)).filter(
      (event) => event.type === "developer/message"
    );
    expect(
      leadMarks.some((event) =>
        String((event.payload as any)?.message?.content ?? "").includes(
          "Ask it with task_talk"
        )
      )
    ).toBe(true);
    await waitIdle(leadSessionId);

    // An ordinary conversation with an agent reads no name at all.
    const ordinaryAgent = await newProfile("Named Ordinary");
    const ordinary = await sessions.createSession({
      title: "Ordinary with agent",
      model: "mock-model",
      workspaceId,
      agentProfileId: ordinaryAgent.id,
    });
    await send(ordinary.sessionId, `@agent:${targetCall} do this`);
    const ordinaryCaptured = await waitRequests(ordinary.sessionId, 1);
    expect(taskTools(ordinaryCaptured[0])).toEqual([]);
    expect(await flow.talkReachOf(ordinary.sessionId)).toEqual([]);
    const ordinaryMarks = (await history(ordinary.sessionId)).filter(
      (event) => event.type === "developer/message"
    );
    expect(
      ordinaryMarks.some((event) =>
        String((event.payload as any)?.message?.content ?? "").includes(
          "calling subagent_spawn"
        )
      )
    ).toBe(true);
    await waitIdle(ordinary.sessionId);
  });

  it("an agent of no team, one message with a name: task_talk is in the first request to the model, with that agent alone, and still in the turn of the wake", async () => {
    await setTalk("under");
    const asker = await newProfile("Alone Asker");
    const target = await newProfile("Alone Target");
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);
    await toolTurn(main.sessionId, `@agent:${targetCall} ask it`, [
      {
        id: "call-alone",
        name: "task_talk",
        args: { agent: targetCall, message: "What do you know?" },
      },
    ]);
    const firstResults = await waitToolResults(main.sessionId, 1);
    expect(firstResults[0].isError).toBe(false);
    expect(parseResult(firstResults[0])?.asked).toBe(targetCall);
    const talkId = String(parseResult(firstResults[0])?.taskId ?? "");
    await waitTalk(talkId);
    const captured = await waitRequests(main.sessionId, 3);
    expect(talkEnum(captured[0])).toEqual([targetCall]);
    for (const request of captured) {
      expect(talkEnum(request), "every turn keeps task_talk").toEqual([targetCall]);
    }
    expect(userText(captured.at(-1)!)).toContain("Mock response");
    await waitTurnEnds(main.sessionId, 2);
    await waitIdle(main.sessionId);
  });

  it("an agent that is not there any more", async () => {
    await setTalk("under");

    const runRefusal = async (
      agentProfileId: string,
      targetCall: string,
      prepare: (targetId: string) => Promise<void>,
      content: string
    ): Promise<{ results: ToolResult[]; added: any[] }> => {
      const main = await openMain(agentProfileId);
      await send(main.sessionId, `@agent:${targetCall} first`);
      const first = await waitRequests(main.sessionId, 1);
      expect(talkEnum(first[0])).toContain(targetCall);
      await waitIdle(main.sessionId);
      const before = (await toolResults(main.sessionId)).length;
      const talksBefore = (await tasks.list({ kinds: ["talk"] })).filter(
        (task) => task.requesterSessionId === main.sessionId
      ).length;
      const target = await profiles.list();
      const targetProfile = target.find(
        (profile) => agentCallNames(target).get(profile.id) === targetCall
      );
      expect(targetProfile).toBeTruthy();
      await prepare(targetProfile!.id);
      await toolTurn(main.sessionId, content, [
        {
          id: `call-refused-${counter}`,
          name: "task_talk",
          args: { agent: targetCall, message: "still there?" },
        },
      ]);
      const results = await waitToolResults(main.sessionId, before + 1);
      const refused = results[before];
      expect(refused.name).toBe("task_talk");
      expect(refused.isError).toBe(true);
      const talksAfter = (await tasks.list({ kinds: ["talk"] })).filter(
        (task) => task.requesterSessionId === main.sessionId
      ).length;
      expect(talksAfter).toBe(talksBefore);
      await waitRequests(main.sessionId, first.length + 2);
      await waitIdle(main.sessionId);
      const api = await sessionsApi(server);
      expect(api.failureOf(main.sessionId)).toBeUndefined();
      return { results, added: [] };
    };

    // Deleted.
    const deleted = await newProfile("Deleted Target");
    const deletedCall = await callNameOf(deleted.id);
    const deletedAsker = await newProfile("Deleted Asker");
    const deletedRun = await runRefusal(
      deletedAsker.id,
      deletedCall,
      async (targetId) => {
        await profiles.remove(targetId);
      },
      `@agent:${deletedCall} again`
    );
    expect(deletedRun.results[0].isError).toBe(true);

    // Paused.
    const paused = await newProfile("Paused Target");
    const pausedCall = await callNameOf(paused.id);
    const pausedAsker = await newProfile("Paused Asker");
    const pausedRun = await runRefusal(
      pausedAsker.id,
      pausedCall,
      async (targetId) => {
        await profiles.pause(targetId, "away");
      },
      `@agent:${pausedCall} again`
    );
    expect(pausedRun.results[0].content.toLowerCase()).toContain("paused");

    // Taken out of the team between two turns.
    await setTalk("team");
    const teamLead = await newProfile("Removed Lead");
    const removed = await newProfile("Removed Worker");
    const removedCall = await callNameOf(removed.id);
    const teamId = await newTeam("Removed Team", teamLead.id, [
      { agentProfileId: removed.id, parentAgentProfileId: teamLead.id },
    ]);
    const removedMain = await openMain(teamLead.id);
    await send(removedMain.sessionId, "first");
    const beforeRequest = await waitRequests(removedMain.sessionId, 1);
    expect(talkEnum(beforeRequest[0])).toContain(removedCall);
    await waitIdle(removedMain.sessionId);
    const view = await hierarchies.get(teamId);
    const node = (view.nodes ?? []).find(
      (entry: any) => entry.agentProfileId === removed.id
    );
    expect(node).toBeTruthy();
    await hierarchies.removeNode(teamId, node.id);
    const talksBefore = (await tasks.list({ kinds: ["talk"] })).filter(
      (task) => task.requesterSessionId === removedMain.sessionId
    ).length;
    await toolTurn(removedMain.sessionId, "try again", [
      {
        id: "call-removed",
        name: "task_talk",
        args: { agent: removedCall, message: "still there?" },
      },
    ]);
    const removedResults = await waitFor(
      async () => {
        const list = await toolResults(removedMain.sessionId);
        return list.length > 0 ? list : undefined;
      },
      (list) => Array.isArray(list) && list[0]?.isError === true,
      30_000,
      25
    );
    expect(removedResults[0].isError).toBe(true);
    const talksAfter = (await tasks.list({ kinds: ["talk"] })).filter(
      (task) => task.requesterSessionId === removedMain.sessionId
    ).length;
    expect(talksAfter).toBe(talksBefore);
    await waitRequests(removedMain.sessionId, beforeRequest.length + 2);
    await waitIdle(removedMain.sessionId);
    const removedApi = await sessionsApi(server);
    expect(removedApi.failureOf(removedMain.sessionId)).toBeUndefined();
    expect((await tasks.list({ kinds: ["talk"] })).filter((task) =>
      task.description === "still there?"
    )).toEqual([]);
  });

  it("the same request twice says so", async () => {
    await setTalk("under");
    const asker = await newProfile("Twice Asker");
    const target = await newProfile("Twice Target");
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);
    await toolTurn(main.sessionId, `@agent:${targetCall} ask twice`, [
      {
        id: "call-once",
        name: "task_talk",
        args: { agent: targetCall, message: "the same request" },
      },
      {
        id: "call-twice",
        name: "task_talk",
        args: { agent: targetCall, message: "the same request" },
      },
    ]);
    const results = await waitToolResults(main.sessionId, 2);
    expect(results).toHaveLength(2);
    const first = parseResult(results[0]);
    const second = parseResult(results[1]);
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(first?.taskId).toBe(second?.taskId);
    expect(first?.note).toBe(
      "The answer arrives by itself. End your turn, or go on with what does not need it."
    );
    expect(second?.note).toBe("You already asked this. The answer arrives by itself.");
    const same = (await tasks.list({ kinds: ["talk"] })).filter(
      (task) =>
        task.requesterSessionId === main.sessionId &&
        task.description === "the same request"
    );
    expect(same).toHaveLength(1);
    await waitTalk(String(first?.taskId ?? ""));
    await waitIdle(main.sessionId);
  });

  it("task_list and task_read hold in a main conversation, and only for what it asked", async () => {
    await setTalk("under");
    const asker = await newProfile("List Asker");
    const target = await newProfile("List Target");
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);
    await toolTurn(main.sessionId, `@agent:${targetCall} ask it`, [
      {
        id: "call-list",
        name: "task_talk",
        args: { agent: targetCall, message: "work to list" },
      },
    ]);
    const first = await waitToolResults(main.sessionId, 1);
    const askedId = String(parseResult(first[0])?.taskId ?? "");
    expect(askedId).toBeTruthy();
    await waitTalk(askedId);
    const unrelated = await tasks.create({
      title: "Unrelated task",
      description: "Not under the main conversation",
      status: "todo",
      kind: "work",
      workspaceId,
    });
    const below = await flow.below(main.sessionId);
    expect(below.below.map((task) => task.id)).toContain(askedId);
    expect(below.below.map((task) => task.id)).not.toContain(unrelated.id);
    const before = (await toolResults(main.sessionId)).length;
    await toolTurn(main.sessionId, "list what I asked", [
      { id: "call-task-list", name: "task_list", args: {} },
      { id: "call-task-read-own", name: "task_read", args: { taskId: askedId } },
      { id: "call-task-read-other", name: "task_read", args: { taskId: unrelated.id } },
    ]);
    const results = await waitToolResults(main.sessionId, before + 3);
    const listed = parseResult(results[before]);
    expect(listed).toBeDefined();
    const listedIds = [
      ...(listed?.open ?? []),
      ...(listed?.ended ?? []),
    ].map((entry: any) => entry.id);
    expect(listedIds).toContain(askedId);
    expect(listedIds).not.toContain(unrelated.id);
    const own = parseResult(results[before + 1]);
    expect(results[before + 1].isError).toBe(false);
    expect(own?.taskId).toBe(askedId);
    const other = results[before + 2];
    expect(other.isError).toBe(true);
    expect(other.content).toContain("not under you");
    await waitIdle(main.sessionId);
  });

  it("the team is deleted while the talk works: it answers all the same", async () => {
    await setTalk("team");
    const lead = await newProfile("Deleted Team Lead");
    const worker = await newProfile("Deleted Team Worker");
    const workerCall = await callNameOf(worker.id);
    const teamId = await newTeam("Working Team", lead.id, [
      { agentProfileId: worker.id, parentAgentProfileId: lead.id },
    ]);
    const main = await openMain(lead.id);
    const workerProfile = (await profiles.list()).find(
      (profile) => profile.id === worker.id
    )!;
    blockedPersona = String(workerProfile.persona ?? "");
    expect(blockedPersona).toBeTruthy();
    const seen = new Promise<void>((resolve) => {
      blockedSeen = resolve;
    });
    await toolTurn(main.sessionId, "ask the worker", [
      {
        id: "call-delete-team",
        name: "task_talk",
        args: { agent: workerCall, message: "What is the answer?" },
      },
    ]);
    const firstResults = await waitToolResults(main.sessionId, 1);
    expect(firstResults[0].isError).toBe(false);
    const talkId = String(parseResult(firstResults[0])?.taskId ?? "");
    expect(talkId).toBeTruthy();
    await seen;
    await hierarchies.remove(teamId);
    releaseBlocked?.();
    await waitTalk(talkId);
    const done = await tasks.get(talkId);
    expect(done.status).toBe("done");
    expect(done.teamId).toBeUndefined();
    const wake = await waitRequests(main.sessionId, 3);
    expect(userText(wake.at(-1)!)).toContain("Mock response");
    await waitTurnEnds(main.sessionId, 2);
    await waitIdle(main.sessionId);
  });
});
