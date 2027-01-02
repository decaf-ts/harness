/**
 * @module harness/tests/integration/server/agent-talk.test
 * @summary What the person sees of a talk on the real server: the notice with
 * the answer, the approvals of the asked agent, the box that lists and stops
 * a talk, Stop of the conversation, a restart, the rows a wake reads and the
 * limited device that answers no approval of a talk.
 */
import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import {
  REMOTE_VISITOR,
  withRemoteVisitor,
  type ApprovalAccessHeaders,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import { runWithRemoteVisitor } from "../../../src/backend/core/context/device-origin";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import { DEVICE_APPROVAL_WAIT_MESSAGE } from "../../../src/backend/core/interaction/PermissionPresetService";
import { DEVICE_FULL_SESSION_WRITE_MESSAGE } from "../../../src/backend/core/interaction/device-session-write";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { MockLlmClient } from "../../../src/backend/core/llm/MockLlmClient";
import { type LlmOfflineResponse, type LlmRequest, type LlmServiceConfig } from "../../../src/backend/core/llm/interfaces";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SESSION_LIVE_CHANNEL } from "../../../src/backend/core/session/liveState";
import type { AgentHierarchyService } from "../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskFlowService } from "../../../src/backend/core/task/TaskFlowService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { TaskView } from "../../../src/backend/core/task/types";
import type { ApprovalBrokerService } from "../../../src/backend/core/tools/ApprovalBrokerService";
import type { ToolResult } from "../../../src/backend/core/tools/Tool";
import type { WorkspaceRegistry } from "../../../src/backend/core/workspace/WorkspaceRegistry";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { ApprovalsController } from "../../../src/backend/server/controllers/approvals.controller";
import { agentCallNames } from "../../../src/shared/agents";
import { ComputerOnlyError } from "../../../src/shared/errors";
import {
  SESSION_TASKS_UPDATES,
  type SessionTasksAnswer,
} from "../../../src/shared/session/info";
import { CONNECTION_TYPE } from "../../../src/shared/updates";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
  sessionsApi,
} from "./server-support";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const root = mkdtempSync(join(tmpdir(), "harness-agent-talk-"));
const workspaceRoot = join(root, "workspace-root");
const workspacesRoot = join(root, "workspaces");
const mainWorkspaceDir = join(workspacesRoot, "project");
const fullWorkspaceDir = join(workspacesRoot, "full");
const restartWorkspaceDir = join(workspacesRoot, "restart");
const harnessHome = join(root, "home");
const restartDataRoot = join(root, "restart-data");
for (const dir of [
  workspaceRoot,
  workspacesRoot,
  mainWorkspaceDir,
  fullWorkspaceDir,
  restartWorkspaceDir,
  harnessHome,
  restartDataRoot,
]) {
  mkdirSync(dir, { recursive: true });
}

const TOKEN = "agent-talk-token";
const APPROVAL_TOKEN = "agent-talk-approval-token";
const APPROVAL_HEADERS = { "x-harness-approval-token": APPROVAL_TOKEN };

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__BASE_URL",
  "HARNESS__LLM__API_KEY",
  "HARNESS__LLM__MODEL",
  "HARNESS__GUARD",
  "HARNESS__SANDBOX__MODE",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__WORKSPACES__ROOTS",
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS__AUTH__TOKEN",
];
const previousEnv = new Map<string, string | undefined>();
for (const key of ENV_KEYS) previousEnv.set(key, process.env[key]);
for (const key of Object.keys(process.env)) {
  if (/^HARNESS__LLM__/.test(key)) delete process.env[key];
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__SANDBOX__MODE = "workspace-write";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__WORKSPACES__ROOTS = workspacesRoot;
process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
process.env.HARNESS__AUTH__TOKEN = TOKEN;

type MockStream = (
  body: Record<string, unknown>,
  options?: { signal?: AbortSignal }
) => AsyncIterable<string>;

interface Hold {
  persona: string;
  skip: number;
  count: number;
  seen: Promise<void>;
  seenResolve: () => void;
}

const personaScripts = new Map<string, LlmOfflineResponse[]>();
let holds: Hold[] = [];
const holdReleases = new Map<Hold, Array<() => void>>();

function armHold(persona: string, skip = 0): Hold {
  let seenResolve!: () => void;
  const seen = new Promise<void>((resolve) => {
    seenResolve = resolve;
  });
  const hold: Hold = { persona, skip, count: 0, seen, seenResolve };
  holdReleases.set(hold, []);
  holds.push(hold);
  return hold;
}

function releaseHold(hold: Hold): void {
  holds = holds.filter((entry) => entry !== hold);
  for (const resolve of holdReleases.get(hold) ?? []) resolve();
  holdReleases.delete(hold);
}

function releaseHolds(): void {
  for (const hold of [...holds]) releaseHold(hold);
}

function scriptPersona(
  persona: string,
  ...responses: LlmOfflineResponse[]
): void {
  personaScripts.set(persona, [
    ...(personaScripts.get(persona) ?? []),
    ...responses,
  ]);
}

function clearMockQueue(mock: MockLlmService | undefined): void {
  const client = mock?.mockClient as unknown as {
    responses?: unknown[];
    cursor?: number;
  };
  if (client?.responses) client.responses.length = 0;
  if (client && typeof client.cursor === "number") client.cursor = 0;
}

const originalMockStream = (
  MockLlmClient.prototype as unknown as { stream: MockStream }
).stream;

(MockLlmClient.prototype as unknown as { stream: MockStream }).stream =
  async function* (this: MockLlmClient, body, options) {
    const text = JSON.stringify(body?.messages ?? []);
    for (const hold of [...holds]) {
      if (!text.includes(hold.persona)) continue;
      hold.count += 1;
      if (hold.count <= hold.skip) continue;
      hold.seenResolve();
      await new Promise<void>((resolve) => {
        if (options?.signal?.aborted) return resolve();
        const list = holdReleases.get(hold);
        list?.push(resolve);
        options?.signal?.addEventListener("abort", () => resolve(), {
          once: true,
        });
      });
    }
    for (const [persona, queue] of personaScripts) {
      if (!queue.length || !text.includes(persona)) continue;
      const scripted = queue.shift()!;
      const scratch = new MockLlmClient(
        { provider: "mock", model: "mock-model" } as unknown as LlmServiceConfig,
        [scripted]
      );
      yield* originalMockStream.call(scratch, body, options);
      return;
    }
    yield* originalMockStream.call(this, body, options);
  };

interface Captured {
  sessionId?: string;
  messages: LlmRequest["messages"];
}

function parseResult(
  result: ToolResult | undefined
): Record<string, any> | undefined {
  if (!result || result.isError) return undefined;
  try {
    return JSON.parse(result.content) as Record<string, any>;
  } catch {
    return undefined;
  }
}

function clearServices(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache?: Record<PropertyKey, { instance?: unknown }>;
  };
  for (const key of Reflect.ownKeys(registry.cache ?? {})) {
    const entry = (
      registry.cache as Record<PropertyKey, { instance?: unknown }>
    )[key];
    if (entry && typeof entry === "object") entry.instance = undefined;
  }
  resetHarnessProcessState();
}

function consultNotices(
  events: Array<Record<string, any>>
): Array<Record<string, any>> {
  return events.filter(
    (event) =>
      event.type === "user/message" && event.payload?.source?.kind === "consult"
  );
}

interface StoreSelectRecord {
  filtered: boolean;
  stack: string;
}

function watchSelects(
  service: TaskService,
  store: "tasks" | "dependencies" | "messages"
): { records: StoreSelectRecord[]; restore: () => void } {
  const records: StoreSelectRecord[] = [];
  const holder = service as unknown as Record<
    typeof store,
    () => { select: () => unknown }
  >;
  const repo = holder[store]();
  const originalSelect = repo.select.bind(repo);
  const spy = vi.spyOn(repo, "select").mockImplementation(() => {
    const statement = originalSelect() as {
      whereCondition?: unknown;
      execute: (...args: unknown[]) => unknown;
    };
    const proxy: unknown = new Proxy(statement, {
      get(target, prop, receiver) {
        if (prop === "execute") {
          return (...args: unknown[]) => {
            records.push({
              filtered: Boolean(target.whereCondition),
              stack: new Error("select").stack ?? "",
            });
            return Reflect.apply(target.execute, target, args);
          };
        }
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === "function") {
          return (...args: unknown[]) => {
            const result = Reflect.apply(value, target, args);
            return result === target ? proxy : result;
          };
        }
        return value;
      },
    });
    return proxy;
  });
  return { records, restore: () => spy.mockRestore() };
}

describe("agent talk on the real server", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let mock: MockLlmService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let tasks: TaskService;
  let flow: TaskFlowService;
  let registry: WorkspaceRegistry;
  let broker: ApprovalBrokerService;
  let workspaceId = "";
  let counter = 0;
  const requests: Captured[] = [];
  const liveNotified: string[] = [];
  const stops: Array<() => void> = [];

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

  async function callWithApproval(
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: any; text: string }> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${TOKEN}`,
      ...APPROVAL_HEADERS,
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
      persona: `${prefix.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_${counter}_PERSONA`,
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

  const openMain = async (agentId: string): Promise<any> => {
    const opened = await call("POST", "/agent-conversations", {
      agentId,
      workspaceId,
    });
    expect(opened.status, opened.text).toBe(201);
    return opened.body;
  };

  const send = async (sessionId: string, content: string): Promise<void> => {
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
      .map((event) => event.payload.result as ToolResult);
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
  ): Promise<TaskView> =>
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

  const startWriteTalk = async (
    label: string
  ): Promise<{
    asker: any;
    target: any;
    main: any;
    talkId: string;
    workSessionId: string;
  }> => {
    const slug = label.toLowerCase().replace(/\s+/g, "-");
    const asker = await newProfile(`${label} Asker`);
    const target = await newProfile(`${label} Writer`, {
      toolsMode: "only",
      tools: ["fs_write"],
      approvalMode: "agent",
    });
    scriptPersona(
      String(target.persona),
      {
        toolCalls: [
          {
            id: `call-write-${slug}`,
            name: "fs_write",
            arguments: JSON.stringify({
              path: `${slug}.txt`,
              content: "written by the asked agent",
            }),
          },
        ],
        finishReason: "tool-calls",
      },
      { text: "WRITTEN_AFTER_APPROVAL", finishReason: "stop" }
    );
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);
    const widened = await callWithApproval(
      "POST",
      `/sessions/${encodeURIComponent(main.sessionId)}/permission`,
      { mode: "full" }
    );
    expect(widened.status, widened.text).toBeLessThan(300);
    await toolTurn(main.sessionId, `@agent:${targetCall} write the file`, [
      {
        id: `call-talk-${label.toLowerCase().replace(/\s+/g, "-")}`,
        name: "task_talk",
        args: { agent: targetCall, message: `write ${label}` },
      },
    ]);
    const results = await waitToolResults(main.sessionId, 1);
    expect(results[0].isError).toBe(false);
    const talkId = String(parseResult(results[0])?.taskId ?? "");
    expect(talkId).toBeTruthy();
    const talk = await waitFor(
      () => tasks.get(talkId),
      (task) => Boolean(task?.sessionId),
      30_000,
      25
    );
    return { asker, target, main, talkId, workSessionId: String(talk.sessionId) };
  };

  const pendingApprovals = async (
    sessionId: string
  ): Promise<Array<Record<string, any>>> =>
    waitFor(
      async () =>
        (
          await call(
            "GET",
            `/sessions/${encodeURIComponent(sessionId)}/approvals`
          )
        ).body as Array<Record<string, any>>,
      (list) => Array.isArray(list) && list.length > 0,
      30_000,
      25
    );

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "agent-talk" },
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
    sessions = Service.get<SessionLogService>("harness-sessions");
    tasks = Service.get<TaskService>("harness-tasks");
    flow = Service.get<TaskFlowService>("harness-task-flow");
    registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    broker = Service.get<ApprovalBrokerService>("harness-approval-broker");
    const created = await call("POST", "/workspaces", {
      path: mainWorkspaceDir,
      title: "Agent talk",
    });
    expect(created.status, created.text).toBe(201);
    workspaceId =
      created.body.workspace?.workspaceId ?? created.body.workspaceId ?? "";
    expect(workspaceId.length).toBeGreaterThan(0);
    bus.register("agent/request", "serial", (payload: LlmRequest) => {
      requests.push({
        ...(payload.sessionId ? { sessionId: payload.sessionId } : {}),
        messages: [...(payload.messages ?? [])],
      });
      return undefined;
    });
    bus.register<{ sessionId?: string }>(
      SESSION_LIVE_CHANNEL,
      "emit",
      (change) => {
        if (change?.sessionId) liveNotified.push(change.sessionId);
        return undefined;
      }
    );
  });

  afterEach(async () => {
    releaseHolds();
    personaScripts.clear();
    while (stops.length) stops.pop()!();
    clearMockQueue(mock);
    if (tasks && flow) {
      const open = (await tasks.list({ kinds: ["talk"] }).catch(() => []))
        .filter(
          (task) => task.status !== "done" && task.status !== "cancelled"
        );
      for (const talk of open) {
        await flow
          .cancel(talk.id, { by: "test", reason: "cleanup" })
          .catch(() => undefined);
      }
      if (open.length) {
        await waitFor(
          async () =>
            (await tasks.list({ kinds: ["talk"] }).catch(() => [])).filter(
              (task) =>
                task.status !== "done" && task.status !== "cancelled"
            ).length,
          (count: number) => count === 0,
          15_000,
          25
        ).catch(() => undefined);
      }
    }
    await sleep(60);
  });

  afterAll(async () => {
    await server?.close();
  });

  it("an agent asks another and the person reads the answer", async () => {
    const asker = await newProfile("Notice Asker");
    const target = await newProfile("Notice Target");
    scriptPersona(String(target.persona), {
      text: "THE_ANSWER_77",
      finishReason: "stop",
    });
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);
    await toolTurn(main.sessionId, `@agent:${targetCall} ask it`, [
      {
        id: "call-notice-talk",
        name: "task_talk",
        args: { agent: targetCall, message: "What is the answer?" },
      },
    ]);
    const results = await waitToolResults(main.sessionId, 1);
    expect(results[0].isError).toBe(false);
    const talkId = String(parseResult(results[0])?.taskId ?? "");
    expect(talkId).toBeTruthy();
    const talk = await waitTalk(talkId);
    const workSessionId = String(talk.sessionId);
    await waitRequests(workSessionId, 1);
    await waitRequests(main.sessionId, 3);
    await waitTurnEnds(main.sessionId, 2);
    await waitIdle(main.sessionId);
    await waitIdle(workSessionId);

    const mainTurns = await turnEnds(main.sessionId);
    const workTurns = await turnEnds(workSessionId);
    expect(mainTurns).toBe(2);
    expect(workTurns).toBe(1);
    expect(mainTurns + workTurns).toBe(3);

    const mainHistory = await history(main.sessionId);
    const userMessages = mainHistory.filter(
      (event) => event.type === "user/message"
    );
    const personMessages = userMessages.filter(
      (event) => event.payload?.source?.kind === undefined
    );
    expect(personMessages).toHaveLength(1);
    expect(personMessages[0].payload?.content).toBe(
      `@agent:${targetCall} ask it`
    );
    const notices = consultNotices(mainHistory);
    expect(notices).toHaveLength(1);
    expect(notices[0].payload?.source).toEqual({
      kind: "consult",
      taskId: talkId,
    });
    expect(String(notices[0].payload?.content)).toContain(
      `- ${target.name} [${talkId}]:`
    );
    expect(String(notices[0].payload?.content)).toContain("THE_ANSWER_77");

    const thread = await tasks.wholeThread(talkId);
    expect(
      [...thread].reverse().find((row) => row.kind === "report")?.text
    ).toBe("THE_ANSWER_77");
    expect(flow.talkAskerOf(workSessionId)).toBeUndefined();
  });

  it("an approval of the asked agent waits in the conversation that asked", async () => {
    const { target, main, talkId, workSessionId } =
      await startWriteTalk("Approval Talk");
    const pending = await pendingApprovals(main.sessionId);
    const request = pending[0];
    expect(request.sessionId).toBe(workSessionId);
    expect(request.tool).toBe("fs_write");

    const direct = (
      await call(
        "GET",
        `/sessions/${encodeURIComponent(workSessionId)}/approvals`
      )
    ).body as Array<Record<string, any>>;
    const directReason = direct.find((row) => row.id === request.id)?.reason as
      | string
      | undefined;
    if (directReason) {
      expect(request.reason).toBe(`${target.name}: ${directReason}`);
    } else {
      expect(request.reason).toBe(target.name);
    }
    const stored = (broker.pending() as Array<Record<string, any>>).find(
      (row) => row.id === request.id
    );
    expect(stored?.reason).toBe(directReason);

    await waitFor(
      () => registry.liveState(main.sessionId),
      (state) => state.waiting === true,
      15_000,
      25
    );
    expect((await registry.liveState(main.sessionId)).waiting).toBe(true);
    await waitFor(
      () => liveNotified.filter((id) => id === main.sessionId).length,
      (count) => count >= 1,
      15_000,
      25
    );
    expect(flow.talkAskerOf(workSessionId)).toBe(main.sessionId);

    const answer = await callWithApproval(
      "POST",
      `/approvals/${encodeURIComponent(String(request.id))}`,
      { approved: true }
    );
    expect(answer.status, answer.text).toBeLessThan(400);

    await waitTalk(talkId, "done");
    await waitRequests(main.sessionId, 3);
    await waitTurnEnds(main.sessionId, 2);
    await waitIdle(main.sessionId);
    const file = join(
      mainWorkspaceDir,
      "approval-talk.txt"
    );
    await waitFor(
      () => existsSync(file),
      (present) => present === true,
      15_000,
      25
    );
    expect(readFileSync(file, "utf8")).toBe("written by the asked agent");
    const notice = consultNotices(await history(main.sessionId))[0];
    expect(String(notice?.payload?.content)).toContain(
      `- ${target.name} [${talkId}]:`
    );
    expect(String(notice?.payload?.content)).toContain(
      "WRITTEN_AFTER_APPROVAL"
    );
    await waitFor(
      () => registry.liveState(main.sessionId),
      (state) => state.waiting === false,
      15_000,
      25
    );
    expect(flow.talkAskerOf(workSessionId)).toBeUndefined();
  });

  it("the box lists it and stops it", async () => {
    const asker = await newProfile("Box Asker");
    const target = await newProfile("Box Target");
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);

    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let taskChanges = 0;
    const stopUpdates = adapter.item(
      SESSION_TASKS_UPDATES,
      main.sessionId,
      () => {
        taskChanges += 1;
      }
    );
    stops.push(stopUpdates);
    await waitFor(() => taskChanges, (count) => count >= 1, 15_000, 20);
    const beforeStart = taskChanges;

    const hold = armHold(String(target.persona), 0);
    await toolTurn(main.sessionId, `@agent:${targetCall} ask it`, [
      {
        id: "call-box-talk",
        name: "task_talk",
        args: { agent: targetCall, message: "What is the plan?" },
      },
    ]);
    const results = await waitToolResults(main.sessionId, 1);
    expect(results[0].isError).toBe(false);
    const talkId = String(parseResult(results[0])?.taskId ?? "");
    expect(talkId).toBeTruthy();
    const talk = await waitFor(
      () => tasks.get(talkId),
      (task) => Boolean(task?.sessionId),
      30_000,
      25
    );
    const workSessionId = String(talk.sessionId);
    await hold.seen;
    await waitTurnEnds(main.sessionId, 1);
    await waitIdle(main.sessionId);
    await waitFor(
      () => taskChanges,
      (count) => count > beforeStart,
      15_000,
      25
    );

    const listed = await call(
      "GET",
      `/sessions/${encodeURIComponent(main.sessionId)}/tasks`
    );
    expect(listed.status, listed.text).toBe(200);
    const box = listed.body as SessionTasksAnswer;
    const entry = box.running.find((task) => task.id === talkId);
    expect(entry).toMatchObject({
      id: talkId,
      kind: "subagent",
      label: `${target.name}: What is the plan?`,
      stopping: false,
    });
    expect(typeof entry?.startedAt).toBe("number");
    const workBox = (
      await call("GET", `/sessions/${encodeURIComponent(workSessionId)}/tasks`)
    ).body as SessionTasksAnswer;
    expect(workBox.running.some((task) => task.id === talkId)).toBe(false);

    const otherAsker = await newProfile("Box Other");
    const other = await openMain(otherAsker.id);
    const refused = await call(
      "POST",
      `/sessions/${encodeURIComponent(other.sessionId)}/tasks/${encodeURIComponent(talkId)}/stop`,
      {}
    );
    expect(refused.status).toBe(404);
    const otherBox = (
      await call("GET", `/sessions/${encodeURIComponent(other.sessionId)}/tasks`)
    ).body as SessionTasksAnswer;
    expect(otherBox.running.some((task) => task.id === talkId)).toBe(false);

    const beforeStop = taskChanges;
    const mainRequestsBeforeStop = sessionRequests(main.sessionId).length;
    const stopped = await call(
      "POST",
      `/sessions/${encodeURIComponent(main.sessionId)}/tasks/${encodeURIComponent(talkId)}/stop`,
      {}
    );
    expect(stopped.status, stopped.text).toBe(200);
    expect(stopped.body).toEqual({ stopped: true });
    releaseHold(hold);
    await waitTalk(talkId, "cancelled");
    const ended = await tasks.get(talkId);
    expect(ended.endedBy).toBe("stopped");
    expect(ended.notice).toBe("due");
    const thread = await tasks.wholeThread(talkId);
    expect(
      [...thread].reverse().find((row) => row.kind === "report")?.text
    ).toBe("The person stopped this agent.");
    await waitFor(
      () => flow.talkAskerOf(workSessionId),
      (value) => value === undefined,
      15_000,
      25
    );
    await waitFor(
      () => taskChanges,
      (count) => count > beforeStop,
      15_000,
      25
    );
    await waitFor(
      async () =>
        (
          await call(
            "GET",
            `/sessions/${encodeURIComponent(main.sessionId)}/tasks`
          )
        ).body as SessionTasksAnswer,
      (answer) => !answer.running.some((task) => task.id === talkId),
      15_000,
      25
    );

    // The conversation of the person is told in its next wake, not started by the stop.
    await sleep(300);
    expect(consultNotices(await history(main.sessionId))).toHaveLength(0);
    expect(await turnEnds(main.sessionId)).toBe(1);
    expect(sessionRequests(main.sessionId).length).toBe(mainRequestsBeforeStop);

    scriptPersona(String(target.persona), {
      text: "SECOND_ANSWER_77",
      finishReason: "stop",
    });
    const beforeSecond = (await toolResults(main.sessionId)).length;
    await toolTurn(main.sessionId, `@agent:${targetCall} ask again`, [
      {
        id: "call-box-second",
        name: "task_talk",
        args: { agent: targetCall, message: "second question" },
      },
    ]);
    const secondResults = await waitToolResults(main.sessionId, beforeSecond + 1);
    const secondTalkId = String(
      parseResult(secondResults[beforeSecond])?.taskId ?? ""
    );
    expect(secondTalkId).toBeTruthy();
    await waitTalk(secondTalkId, "done");
    await waitTurnEnds(main.sessionId, 3);
    await waitIdle(main.sessionId);
    const notices = consultNotices(await history(main.sessionId));
    expect(notices).toHaveLength(1);
    const content = String(notices[0].payload?.content);
    expect(content).toContain(`- ${target.name} [${talkId}]:`);
    expect(content).toContain("The person stopped this agent.");
    expect(content).toContain(`- ${target.name} [${secondTalkId}]:`);
    expect(content).toContain("SECOND_ANSWER_77");
  });

  it("the stop of the conversation stops what it asked", async () => {
    const asker = await newProfile("Stop Asker");
    const target = await newProfile("Stop Target");
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);
    const askerHold = armHold(String(asker.persona), 1);
    const targetHold = armHold(String(target.persona), 0);
    await toolTurn(main.sessionId, `@agent:${targetCall} ask and wait`, [
      {
        id: "call-stop-conversation",
        name: "task_talk",
        args: { agent: targetCall, message: "work while the turn stops" },
      },
    ]);
    const results = await waitToolResults(main.sessionId, 1);
    const talkId = String(parseResult(results[0])?.taskId ?? "");
    expect(talkId).toBeTruthy();
    const talk = await waitFor(
      () => tasks.get(talkId),
      (task) => Boolean(task?.sessionId),
      30_000,
      25
    );
    const workSessionId = String(talk.sessionId);
    await targetHold.seen;
    await askerHold.seen;
    expect(await turnEnds(main.sessionId)).toBe(0);
    const askerRequests = sessionRequests(main.sessionId).length;
    const workRequests = sessionRequests(workSessionId).length;

    const cancelled = await call(
      "POST",
      `/sessions/${encodeURIComponent(main.sessionId)}/turns/current/cancel`,
      {}
    );
    expect(cancelled.status, cancelled.text).toBeLessThan(300);
    expect(cancelled.body?.cancelled).toBe(true);
    releaseHolds();

    await waitTalk(talkId, "cancelled");
    const stopped = await tasks.get(talkId);
    expect(stopped.endedBy).toBe("stopped");
    expect(stopped.notice).toBe("sent");
    const thread = await tasks.wholeThread(talkId);
    expect(
      [...thread].reverse().find((row) => row.kind === "report")?.text
    ).toBe("The agent was stopped.");
    await waitFor(
      () => flow.talkAskerOf(workSessionId),
      (value) => value === undefined,
      15_000,
      25
    );
    await waitTurnEnds(main.sessionId, 1);
    await waitIdle(main.sessionId);
    await waitIdle(workSessionId);

    await sleep(400);
    expect(consultNotices(await history(main.sessionId))).toHaveLength(0);
    expect(sessionRequests(main.sessionId).length).toBe(askerRequests);
    expect(sessionRequests(workSessionId).length).toBe(workRequests);
    expect((await tasks.get(talkId)).status).toBe("cancelled");
    expect(flow.talkAskerOf(workSessionId)).toBeUndefined();
  });

  it("a long conversation reads only its own rows", async () => {
    const asker = await newProfile("Long Asker");
    const target = await newProfile("Long Target");
    const main = await openMain(asker.id);
    const long = main.sessionId as string;
    for (let index = 0; index < 200; index += 1) {
      const talk = await tasks.createTalk({
        title: `Ended talk ${index}`,
        description: `Old request ${index}`,
        agentProfileId: target.id,
        requesterSessionId: long,
        workspaceId,
      });
      await tasks.settle(talk.id, { status: "done", notice: "sent" });
    }
    const due = await tasks.createTalk({
      title: "The answer due",
      description: "The question that waits",
      agentProfileId: target.id,
      requesterSessionId: long,
      workspaceId,
    });
    await tasks.say({
      taskId: due.id,
      kind: "report",
      author: target.id,
      text: "THE_LONG_ANSWER",
    });
    await tasks.settle(due.id, { status: "done", notice: "due" });
    const otherAsker = await newProfile("Long Other");
    const other = await openMain(otherAsker.id);
    const otherTalk = await tasks.createTalk({
      title: "Other answer due",
      description: "Other question",
      agentProfileId: target.id,
      requesterSessionId: other.sessionId,
      workspaceId,
    });
    await tasks.say({
      taskId: otherTalk.id,
      kind: "report",
      author: target.id,
      text: "OTHER_ANSWER",
    });
    await tasks.settle(otherTalk.id, { status: "done", notice: "due" });
    for (let index = 0; index < 5_000; index += 1) {
      await sessions.append(long, "request/context", { index });
    }
    expect((await history(long)).length).toBeGreaterThanOrEqual(5_000);

    const listRecords: Array<{ filter: unknown; stack?: string }> = [];
    const realList = tasks.list.bind(tasks);
    const listSpy = vi.spyOn(tasks, "list").mockImplementation(
      async (filter, ...rest) => {
        listRecords.push({
          filter,
          stack: new Error("list").stack ?? "",
        });
        return realList(filter, ...rest);
      }
    );
    const threadSpy = vi.spyOn(tasks, "wholeThread");
    const graphSpy = vi.spyOn(tasks, "graph");
    const taskStore = watchSelects(tasks, "tasks");
    const dependencyStore = watchSelects(tasks, "dependencies");
    const messageStore = watchSelects(tasks, "messages");
    await flow.wake(long);
    await waitFor(
      async () => consultNotices(await history(long)).length,
      (count: number) => count >= 1,
      60_000,
      50
    );
    await waitRequests(long, 1);
    await waitTurnEnds(long, 1);
    await waitIdle(long);
    const threadCalls = threadSpy.mock.calls.map((args) => String(args[0]));
    const graphCalls = graphSpy.mock.calls.map(
      ([filter]) => filter as Record<string, unknown> | undefined
    );
    const storeSelects = [
      ...taskStore.records,
      ...dependencyStore.records,
      ...messageStore.records,
    ];
    listSpy.mockRestore();
    threadSpy.mockRestore();
    graphSpy.mockRestore();
    taskStore.restore();
    dependencyStore.restore();
    messageStore.restore();

    const wakeCalls = listRecords.filter((record) =>
      (record.stack ?? "").includes("TaskFlowService.wake")
    );
    expect(wakeCalls.length).toBeGreaterThan(0);
    for (const record of wakeCalls) {
      const filter = record.filter as { requesterSessionId?: string } | undefined;
      expect(filter?.requesterSessionId, record.stack).toBe(long);
    }
    expect(
      graphCalls.filter((filter) => !filter || !Object.keys(filter).length)
    ).toHaveLength(0);
    const wakeSelects = storeSelects.filter((record) =>
      (record.stack ?? "").includes("TaskFlowService.wake")
    );
    expect(wakeSelects.length).toBeGreaterThan(0);
    for (const record of wakeSelects) {
      expect(record.filtered, record.stack).toBe(true);
    }
    expect(threadCalls.length).toBeGreaterThan(0);
    for (const id of threadCalls) expect(id).toBe(due.id);
    const content = String(
      consultNotices(await history(long))[0]?.payload?.content
    );
    expect(content).toContain(`- ${target.name} [${due.id}]:`);
    expect(content).toContain("THE_LONG_ANSWER");
    expect(content).not.toContain("OTHER_ANSWER");
    expect((await tasks.get(otherTalk.id)).notice).toBe("due");
  });

  it("a long lead conversation reads only its own rows", async () => {
    const lead = await newProfile("Lead Asker");
    const worker = await newProfile("Lead Worker");
    const hierarchies = Service.get<AgentHierarchyService>(
      "harness-agent-hierarchies"
    );
    const team = await hierarchies.create({
      name: "Long lead team",
      rootAgentId: lead.id,
      nodes: [{ agentProfileId: worker.id, parentAgentProfileId: lead.id }],
    });
    const opened = await call("POST", "/orchestrations", {
      workspaceId,
      teamId: team.id,
      title: "Long lead chat",
    });
    expect(opened.status, opened.text).toBe(201);
    const leadSession = String(opened.body.sessionId);
    const mainTask = await tasks.create({
      title: "Long lead main task",
      description: "The main task of the lead",
      status: "in_progress",
      kind: "work",
      workspaceId,
      agentProfileId: lead.id,
    });
    await tasks.settle(mainTask.id, {
      sessionId: leadSession,
      teamId: team.id,
    });
    for (let index = 0; index < 200; index += 1) {
      const talk = await tasks.createTalk({
        title: `Ended lead talk ${index}`,
        description: `Old lead request ${index}`,
        agentProfileId: worker.id,
        requesterSessionId: leadSession,
        workspaceId,
      });
      await tasks.settle(talk.id, { status: "done", notice: "sent" });
    }
    const due = await tasks.createTalk({
      title: "The lead answer due",
      description: "The lead question that waits",
      agentProfileId: worker.id,
      requesterSessionId: leadSession,
      workspaceId,
    });
    await tasks.say({
      taskId: due.id,
      kind: "report",
      author: worker.id,
      text: "LEAD_LONG_ANSWER",
    });
    await tasks.settle(due.id, { status: "done", notice: "due" });
    const otherAsker = await newProfile("Lead Other");
    const other = await openMain(otherAsker.id);
    const otherTalk = await tasks.createTalk({
      title: "Other lead answer due",
      description: "Other lead question",
      agentProfileId: worker.id,
      requesterSessionId: other.sessionId,
      workspaceId,
    });
    await tasks.say({
      taskId: otherTalk.id,
      kind: "report",
      author: worker.id,
      text: "LEAD_OTHER_ANSWER",
    });
    await tasks.settle(otherTalk.id, { status: "done", notice: "due" });
    for (let index = 0; index < 5_000; index += 1) {
      await sessions.append(leadSession, "request/context", { index });
    }
    expect((await history(leadSession)).length).toBeGreaterThanOrEqual(5_000);

    const listRecords: Array<{ filter: unknown; stack?: string }> = [];
    const realList = tasks.list.bind(tasks);
    const listSpy = vi.spyOn(tasks, "list").mockImplementation(
      async (filter, ...rest) => {
        listRecords.push({ filter, stack: new Error("list").stack ?? "" });
        return realList(filter, ...rest);
      }
    );
    const graphSpy = vi.spyOn(tasks, "graph");
    const taskStore = watchSelects(tasks, "tasks");
    const dependencyStore = watchSelects(tasks, "dependencies");
    const messageStore = watchSelects(tasks, "messages");
    await flow.wake(leadSession);
    const wakeMessage = async (): Promise<Record<string, any> | undefined> =>
      (await history(leadSession)).find(
        (event) =>
          event.type === "user/message" &&
          String(event.payload?.content ?? "").includes("LEAD_LONG_ANSWER")
      );
    await waitFor(
      wakeMessage,
      (event) => Boolean(event),
      60_000,
      50
    );
    await waitRequests(leadSession, 1);
    await waitTurnEnds(leadSession, 1);
    await waitIdle(leadSession);
    const graphCalls = graphSpy.mock.calls.map(
      ([filter]) => filter as Record<string, unknown> | undefined
    );
    const storeSelects = [
      ...taskStore.records,
      ...dependencyStore.records,
      ...messageStore.records,
    ];
    listSpy.mockRestore();
    graphSpy.mockRestore();
    taskStore.restore();
    dependencyStore.restore();
    messageStore.restore();

    const wakeCalls = listRecords.filter((record) =>
      (record.stack ?? "").includes("TaskFlowService.wake")
    );
    expect(wakeCalls.length).toBeGreaterThan(0);
    for (const record of wakeCalls) {
      const filter = record.filter as
        | { requesterSessionId?: string; sessionId?: string }
        | undefined;
      expect(
        filter?.requesterSessionId === leadSession ||
          filter?.sessionId === leadSession,
        record.stack
      ).toBe(true);
    }
    expect(
      graphCalls.filter((filter) => !filter || !Object.keys(filter).length)
    ).toHaveLength(0);
    for (const filter of graphCalls) {
      expect(filter?.sessionId, JSON.stringify(filter)).toBe(leadSession);
    }
    const wakeSelects = storeSelects.filter((record) =>
      (record.stack ?? "").includes("TaskFlowService.wake")
    );
    expect(wakeSelects.length).toBeGreaterThan(0);
    for (const record of wakeSelects) {
      expect(record.filtered, record.stack).toBe(true);
    }
    const content = String((await wakeMessage())?.payload?.content ?? "");
    expect(content).toContain(`- ${worker.name} [${due.id}]:`);
    expect(content).toContain("LEAD_LONG_ANSWER");
    expect(content).not.toContain("LEAD_OTHER_ANSWER");
    expect((await tasks.get(otherTalk.id)).notice).toBe("due");
  });

  it("a limited device waits for a widening approval of a talk", async () => {
    const asker = await newProfile("Device Asker");
    const target = await newProfile("Device Agent", {
      toolsMode: "only",
      tools: ["permission_preset"],
      approvalMode: "agent",
    });
    scriptPersona(
      String(target.persona),
      {
        toolCalls: [
          {
            id: "call-device-preset",
            name: "permission_preset",
            arguments: JSON.stringify({
              action: "set",
              preset: "danger-full-access",
            }),
          },
        ],
        finishReason: "tool-calls",
      },
      { text: "WIDENED_AFTER_APPROVAL", finishReason: "stop" }
    );
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);
    await toolTurn(main.sessionId, `@agent:${targetCall} widen`, [
      {
        id: "call-device-talk",
        name: "task_talk",
        args: { agent: targetCall, message: "widen the mode" },
      },
    ]);
    const results = await waitToolResults(main.sessionId, 1);
    expect(results[0].isError).toBe(false);
    const talkId = String(parseResult(results[0])?.taskId ?? "");
    expect(talkId).toBeTruthy();
    const talk = await waitFor(
      () => tasks.get(talkId),
      (task) => Boolean(task?.sessionId),
      30_000,
      25
    );
    const workSessionId = String(talk.sessionId);
    const pending = await pendingApprovals(main.sessionId);
    const request = pending[0];
    expect(request.sessionId).toBe(workSessionId);
    expect(request.tool).toBe("permission_preset");
    expect((await registry.liveState(main.sessionId)).waiting).toBe(true);

    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = {
      ...APPROVAL_HEADERS,
      [REMOTE_VISITOR]: limited,
    } as unknown as ApprovalAccessHeaders;
    let refusal: unknown;
    try {
      await runWithRemoteVisitor(limited, () =>
        new ApprovalsController().respond(
          String(request.id),
          { approved: true },
          headers
        )
      );
    } catch (error: unknown) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(ComputerOnlyError);
    expect((refusal as ComputerOnlyError).code).toBe(403);
    expect((refusal as ComputerOnlyError).message).toContain(
      DEVICE_APPROVAL_WAIT_MESSAGE
    );
    const still = (
      await call(
        "GET",
        `/sessions/${encodeURIComponent(main.sessionId)}/approvals`
      )
    ).body as Array<Record<string, any>>;
    expect(still.some((row) => row.id === request.id)).toBe(true);
    expect((await tasks.get(talkId)).status).toBe("in_progress");
    expect((await registry.liveState(main.sessionId)).waiting).toBe(true);

    const answer = await callWithApproval(
      "POST",
      `/approvals/${encodeURIComponent(String(request.id))}`,
      { approved: true }
    );
    expect(answer.status, answer.text).toBeLessThan(400);
    await waitTalk(talkId, "done");
    await waitTurnEnds(main.sessionId, 2);
    await waitIdle(main.sessionId);
    const notice = consultNotices(await history(main.sessionId))[0];
    expect(String(notice?.payload?.content)).toContain(
      "WIDENED_AFTER_APPROVAL"
    );
  });

  it("a limited device reads the conversation of a talk as it reads any other", async () => {
    const asker = await newProfile("Read Asker");
    const target = await newProfile("Read Agent");
    scriptPersona(String(target.persona), {
      text: "READABLE_TALK_ANSWER",
      finishReason: "stop",
    });
    const targetCall = await callNameOf(target.id);
    const main = await openMain(asker.id);
    await toolTurn(main.sessionId, `@agent:${targetCall} answer`, [
      {
        id: "call-read-talk",
        name: "task_talk",
        args: { agent: targetCall, message: "say it" },
      },
    ]);
    const results = await waitToolResults(main.sessionId, 1);
    expect(results[0].isError).toBe(false);
    const talkId = String(parseResult(results[0])?.taskId ?? "");
    expect(talkId).toBeTruthy();
    const talk = await waitTalk(talkId, "done");
    const workSessionId = String(talk.sessionId);
    expect(workSessionId).toBeTruthy();
    await waitIdle(workSessionId);
    const limited: RemoteVisitor = {
      id: "device-reader",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const injectLimited = (incoming: {
      headers: Record<string | symbol, unknown>;
    }) => withRemoteVisitor(incoming.headers, limited);
    server.app.getHttpServer().prependListener("request", injectLimited);
    try {
      const readTask = await call(
        "GET",
        `/tasks/${encodeURIComponent(talkId)}`
      );
      expect(readTask.status, readTask.text).toBe(200);
      expect(readTask.body.sessionId).toBe(workSessionId);
      expect(readTask.body.kind).toBe("talk");
      const readSession = await call(
        "GET",
        `/sessions/${encodeURIComponent(workSessionId)}`
      );
      expect(readSession.status, readSession.text).toBe(200);
      const events = await call(
        "GET",
        `/sessions/${encodeURIComponent(workSessionId)}/events`
      );
      expect(events.status, events.text).toBe(200);
      expect(JSON.stringify(events.body)).toContain("READABLE_TALK_ANSWER");
      const page = await call(
        "GET",
        `/sessions/${encodeURIComponent(workSessionId)}/history`
      );
      expect(page.status, page.text).toBe(200);
      expect(JSON.stringify(page.body)).toContain("READABLE_TALK_ANSWER");
    } finally {
      server.app.getHttpServer().removeListener("request", injectLimited);
    }
  });
});

describe("a talk on a server in full mode", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let mock: MockLlmService;
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let tasks: TaskService;
  let flow: TaskFlowService;
  let registry: WorkspaceRegistry;
  let workspaceId = "";
  let counter = 0;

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

  async function callWithApproval(
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: any; text: string }> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${TOKEN}`,
      ...APPROVAL_HEADERS,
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
      persona: `${prefix.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_${counter}_PERSONA`,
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

  const history = async (sessionId: string): Promise<any[]> =>
    sessions.history(sessionId);

  const waitIdle = async (sessionId: string): Promise<void> => {
    const api = await sessionsApi(server);
    await api.whenIdle(sessionId);
  };

  const waitTurnEnds = async (
    sessionId: string,
    count: number
  ): Promise<void> => {
    await waitFor(
      async () =>
        (await history(sessionId)).filter(
          (event) => event.type === "turn/end"
        ).length,
      (value: number) => value >= count,
      30_000,
      25
    );
  };

  const waitToolResults = async (
    sessionId: string,
    count: number
  ): Promise<ToolResult[]> =>
    waitFor(
      async () =>
        (await history(sessionId))
          .filter((event) => event.type === "tool/result")
          .map((event) => event.payload.result as ToolResult),
      (list) => list.length >= count,
      30_000,
      25
    );

  beforeAll(async () => {
    clearServices();
    process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "agent-talk-full" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [...DEFAULT_ENABLED_PLUGINS],
    });
    baseUrl = serverUrl(server);
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    sessions = Service.get<SessionLogService>("harness-sessions");
    tasks = Service.get<TaskService>("harness-tasks");
    flow = Service.get<TaskFlowService>("harness-task-flow");
    registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    const created = await call("POST", "/workspaces", {
      path: fullWorkspaceDir,
      title: "Agent talk full",
    });
    expect(created.status, created.text).toBe(201);
    workspaceId =
      created.body.workspace?.workspaceId ?? created.body.workspaceId ?? "";
    expect(workspaceId.length).toBeGreaterThan(0);
  });

  afterEach(async () => {
    releaseHolds();
    personaScripts.clear();
    clearMockQueue(mock);
    if (tasks && flow) {
      const open = (await tasks.list({ kinds: ["talk"] }).catch(() => []))
        .filter(
          (task) => task.status !== "done" && task.status !== "cancelled"
        );
      for (const talk of open) {
        await flow
          .cancel(talk.id, { by: "test", reason: "cleanup" })
          .catch(() => undefined);
      }
      if (open.length) {
        await waitFor(
          async () =>
            (await tasks.list({ kinds: ["talk"] }).catch(() => [])).filter(
              (task) =>
                task.status !== "done" && task.status !== "cancelled"
            ).length,
          (count: number) => count === 0,
          15_000,
          25
        ).catch(() => undefined);
      }
    }
    await sleep(60);
  });

  afterAll(async () => {
    await server?.close();
    clearServices();
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
  });

  it("a limited device answers no approval of a talk", async () => {
    const asker = await newProfile("Full Device Asker");
    const target = await newProfile("Full Device Agent", {
      toolsMode: "only",
      tools: ["fs_write"],
    });
    scriptPersona(
      String(target.persona),
      {
        toolCalls: [
          {
            id: "call-device-write",
            name: "fs_write",
            arguments: JSON.stringify({
              path: "device-talk.txt",
              content: "WRITTEN_AFTER_APPROVAL",
            }),
          },
        ],
        finishReason: "tool-calls",
      },
      { text: "WRITTEN_AFTER_APPROVAL", finishReason: "stop" }
    );
    const targetCall = await callNameOf(target.id);
    const opened = await call("POST", "/agent-conversations", {
      agentId: asker.id,
      workspaceId,
    });
    expect(opened.status, opened.text).toBe(201);
    const mainSessionId = String(opened.body.sessionId);
    expect(mock.pendingResponses).toBe(0);
    mock.enqueue({
      toolCalls: [
        {
          id: "call-device-talk",
          name: "task_talk",
          arguments: JSON.stringify({
            agent: targetCall,
            message: "write the file",
          }),
        },
      ],
      finishReason: "tool-calls",
    });
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(mainSessionId)}/messages`,
      { content: `@agent:${targetCall} write the file` }
    );
    expect(sent.status, sent.text).toBe(201);
    const results = await waitToolResults(mainSessionId, 1);
    expect(results[0].isError).toBe(false);
    const talkId = String(parseResult(results[0])?.taskId ?? "");
    expect(talkId).toBeTruthy();
    const talk = await waitFor(
      () => tasks.get(talkId),
      (task) => Boolean(task?.sessionId),
      30_000,
      25
    );
    const workSessionId = String(talk.sessionId);
    const pending = await waitFor(
      async () =>
        (
          await call(
            "GET",
            `/sessions/${encodeURIComponent(mainSessionId)}/approvals`
          )
        ).body as Array<Record<string, any>>,
      (list) => Array.isArray(list) && list.length > 0,
      30_000,
      25
    );
    const request = pending[0];
    expect(request.sessionId).toBe(workSessionId);
    expect(request.tool).toBe("fs_write");
    expect((await registry.liveState(mainSessionId)).waiting).toBe(true);

    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = {
      ...APPROVAL_HEADERS,
      [REMOTE_VISITOR]: limited,
    } as unknown as ApprovalAccessHeaders;
    let refusal: unknown;
    try {
      await runWithRemoteVisitor(limited, () =>
        new ApprovalsController().respond(
          String(request.id),
          { approved: true },
          headers
        )
      );
    } catch (error: unknown) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(ComputerOnlyError);
    expect((refusal as ComputerOnlyError).code).toBe(403);
    expect((refusal as ComputerOnlyError).message).toContain(
      DEVICE_FULL_SESSION_WRITE_MESSAGE
    );
    const still = (
      await call(
        "GET",
        `/sessions/${encodeURIComponent(mainSessionId)}/approvals`
      )
    ).body as Array<Record<string, any>>;
    expect(still.some((row) => row.id === request.id)).toBe(true);
    expect((await tasks.get(talkId)).status).toBe("in_progress");
    expect((await registry.liveState(mainSessionId)).waiting).toBe(true);

    const answer = await callWithApproval(
      "POST",
      `/approvals/${encodeURIComponent(String(request.id))}`,
      { approved: true }
    );
    expect(answer.status, answer.text).toBeLessThan(400);
    await waitFor(
      () => tasks.get(talkId),
      (task) => task.status === "done",
      30_000,
      25
    );
    await waitTurnEnds(mainSessionId, 2);
    await waitIdle(mainSessionId);
    const notice = consultNotices(await history(mainSessionId))[0];
    expect(String(notice?.payload?.content)).toContain(
      "WRITTEN_AFTER_APPROVAL"
    );
    const written = join(fullWorkspaceDir, "device-talk.txt");
    await waitFor(
      () => existsSync(written),
      (present) => present === true,
      15_000,
      25
    );
    expect(readFileSync(written, "utf8")).toBe("WRITTEN_AFTER_APPROVAL");
  });
});

describe("a talk across a restart", () => {
  const token = TOKEN;

  function boot(): Promise<HarnessServer> {
    return bootHarness({
      persistence: {
        adapter: "fs",
        root: restartDataRoot,
        alias: "agent-talk-restart",
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
  }

  afterEach(() => {
    releaseHolds();
    personaScripts.clear();
  });

  afterAll(() => {
    clearServices();
  });

  it("the server closes while the other works: after the start one answer and one wake", async () => {
    process.env.HARNESS__AUTH__TOKEN = token;
    clearServices();
    let mainSessionId!: string;
    let workSessionId!: string;
    let talkId!: string;
    let mainTurnEndsBefore!: number;
    let targetPersona!: string;
    const first = await boot();
    try {
      const base = serverUrl(first);
      const headers = (): Record<string, string> => ({
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      });
      const selector = Service.get<LlmSelector>("harness-llm");
      await selector.ensureReady();
      const mock = selector.providerService as unknown as MockLlmService;
      const profiles = Service.get<AgentProfileService>(
        "harness-agent-profiles"
      );
      const sessions = Service.get<SessionLogService>("harness-sessions");
      const tasks = Service.get<TaskService>("harness-tasks");
      const flow = Service.get<TaskFlowService>("harness-task-flow");
      const asker = await profiles.create({
        name: "Restart Asker",
        description: "Asks",
        persona: "RESTART_ASKER_PERSONA",
        provider: "mock",
        model: "mock-model",
        tools: [],
      });
      const target = await profiles.create({
        name: "Restart Target",
        description: "Answers",
        persona: "RESTART_TARGET_PERSONA",
        provider: "mock",
        model: "mock-model",
        tools: [],
      });
      targetPersona = String(target.persona ?? "");
      const callNames = agentCallNames(await profiles.list());
      const targetCall = callNames.get(target.id) ?? target.id;
      const workspace = await request<Record<string, any>>(
        `${base}/workspaces`,
        {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            path: restartWorkspaceDir,
            title: "Restart workspace",
          }),
        }
      );
      expect(workspace.status, workspace.text).toBe(201);
      const workspaceId =
        workspace.body?.workspace?.workspaceId ??
        workspace.body?.workspaceId ??
        "";
      const opened = await request<Record<string, any>>(
        `${base}/agent-conversations`,
        {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ agentId: asker.id, workspaceId }),
        }
      );
      expect(opened.status, opened.text).toBe(201);
      mainSessionId = String(opened.body.sessionId);
      const hold = armHold(targetPersona, 0);
      mock.enqueue({
        toolCalls: [
          {
            id: "call-restart-talk",
            name: "task_talk",
            arguments: JSON.stringify({
              agent: targetCall,
              message: "answer after the restart",
            }),
          },
        ],
        finishReason: "tool-calls",
      });
      const sent = await request<Record<string, any>>(
        `${base}/sessions/${encodeURIComponent(mainSessionId)}/messages`,
        {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ content: `@agent:${targetCall} ask it` }),
        }
      );
      expect(sent.status, sent.text).toBe(201);
      const api = await sessionsApi(first);
      const toolResult = await waitFor(
        async () =>
          (await sessions.history(mainSessionId)).find(
            (event) => event.type === "tool/result"
          ),
        (event) => Boolean(event),
        30_000,
        25
      );
      const parsed = parseResult(
        (toolResult?.payload as Record<string, any>)?.result as ToolResult
      );
      talkId = String(parsed?.taskId ?? "");
      expect(talkId).toBeTruthy();
      const talk = await waitFor(
        () => tasks.get(talkId),
        (task) => Boolean(task?.sessionId),
        30_000,
        25
      );
      workSessionId = String(talk.sessionId);
      await hold.seen;
      expect(flow.talkAskerOf(workSessionId)).toBe(mainSessionId);
      await waitFor(
        async () =>
          (await sessions.history(mainSessionId)).filter(
            (event) => event.type === "turn/end"
          ).length,
        (count: number) => count >= 1,
        30_000,
        25
      );
      await api.whenIdle(mainSessionId);
      mainTurnEndsBefore = (await sessions.history(mainSessionId)).filter(
        (event) => event.type === "turn/end"
      ).length;
      const workEvents = await sessions.history(workSessionId);
      expect(workEvents.some((event) => event.type === "turn/start")).toBe(
        true
      );
      expect(workEvents.some((event) => event.type === "turn/end")).toBe(
        false
      );
    } finally {
      await first.close();
    }

    releaseHolds();
    clearServices();
    scriptPersona(targetPersona, {
      text: "RESTART_ANSWER_55",
      finishReason: "stop",
    });
    const holdAgain = armHold(targetPersona, 0);
    const second = await boot();
    try {
      const selector = Service.get<LlmSelector>("harness-llm");
      await selector.ensureReady();
      const sessions = Service.get<SessionLogService>("harness-sessions");
      const tasks = Service.get<TaskService>("harness-tasks");
      const flow = Service.get<TaskFlowService>("harness-task-flow");
      await holdAgain.seen;
      expect(flow.talkAskerOf(workSessionId)).toBe(mainSessionId);
      releaseHold(holdAgain);
      await waitFor(
        () => tasks.get(talkId),
        (task) => task.status === "done",
        60_000,
        50
      );
      await waitFor(
        async () =>
          (await sessions.history(mainSessionId)).filter(
            (event) => event.type === "turn/end"
          ).length,
        (count: number) => count >= mainTurnEndsBefore + 1,
        60_000,
        50
      );
      const api = await sessionsApi(second);
      await api.whenIdle(mainSessionId);
      await waitFor(
        async () => consultNotices(await sessions.history(mainSessionId)).length,
        (count: number) => count >= 1,
        30_000,
        25
      );
      await sleep(300);
      const mainEvents = await sessions.history(mainSessionId);
      expect(consultNotices(mainEvents)).toHaveLength(1);
      expect(
        mainEvents.filter((event) => event.type === "turn/end")
      ).toHaveLength(mainTurnEndsBefore + 1);
      const content = String(
        consultNotices(mainEvents)[0]?.payload?.content
      );
      expect(content).toContain(`- Restart Target [${talkId}]:`);
      expect(content).toContain("RESTART_ANSWER_55");
      const workEvents = await sessions.history(workSessionId);
      const answers = workEvents.filter(
        (event) => event.type === "assistant/message"
      );
      expect(answers).toHaveLength(1);
      expect(JSON.stringify(answers[0]?.payload ?? {})).toContain(
        "RESTART_ANSWER_55"
      );
      const thread = await tasks.wholeThread(talkId);
      const reports = thread.filter((row) => row.kind === "report");
      expect(reports).toHaveLength(1);
      expect(reports[0].text).toBe("RESTART_ANSWER_55");
      expect(flow.talkAskerOf(workSessionId)).toBeUndefined();
    } finally {
      releaseHolds();
      await second.close();
    }
  });
});

afterAll(async () => {
  resetHarnessProcessState();
  await removeDir(root);
  for (const key of ENV_KEYS) {
    const value = previousEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
