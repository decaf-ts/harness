/**
 * @module harness/tests/integration/server/agent-conversations.test
 * @summary The main conversation of an agent on the real server: one per agent and
 * workspace, opened at once as one, following the agent's present revision, kept
 * on a rewind, refused for a wide agent without the credential, refused to delete
 * while it has open work, listed with its state, and announced to the pages.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  REMOTE_VISITOR,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { WorkspaceRegistry } from "../../../src/backend/core/workspace/WorkspaceRegistry";
import type { PermissionPresetService } from "../../../src/backend/core/interaction/PermissionPresetService";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { LlmRequest } from "../../../src/backend/core/llm/interfaces";
import { notifySessionLive } from "../../../src/backend/core/session/liveState";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { AgentConversationsController } from "../../../src/backend/server/controllers/agent-conversations.controller";
import {
  DEVICE_ROUTES,
  deviceMayObserveTopic,
} from "../../../src/shared/remote/device-routes";
import {
  AGENT_CONVERSATION_UPDATES,
  CONNECTION_TYPE,
  updateTopic,
} from "../../../src/shared/updates";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import type { RewindService } from "../../../plugins/rewind/src/backend/services/RewindService";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
  sessionsApi,
} from "./server-support";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const TOKEN = "agent-conversations-token";
const APPROVAL_TOKEN = "agent-conversations-approval-token";
const root = mkdtempSync(join(tmpdir(), "harness-agent-conversations-"));
const workspaceRoot = join(root, "workspace-root");
const workspacesRoot = join(root, "workspaces");
const harnessHome = join(root, "home");
for (const dir of [workspaceRoot, workspacesRoot, harnessHome]) {
  mkdirSync(dir, { recursive: true });
}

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
  if (/^(HARNESS__LLM__|LLM__)|_API_KEY$/.test(key)) delete process.env[key];
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__SANDBOX__MODE = "workspace-write";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__WORKSPACES__ROOTS = workspacesRoot;
process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
const SESSION_AUTO_RESUME_PLUGIN = "@decaf-ts/harness-session-auto-resume";

describe("agent conversations on the real server", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let workspaceId = "";
  let secondWorkspaceId = "";
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let tasks: TaskService;
  let workspaces: WorkspaceRegistry;
  let permissions: PermissionPresetService;
  let bus: EventBus;
  const createdAgents: string[] = [];

  const call = async (
    method: string,
    path: string,
    body?: unknown,
    options: { auth?: boolean; headers?: Record<string, string> } = {}
  ) => {
    const headers: Record<string, string> = {
      ...(options.auth === false ? {} : { authorization: `Bearer ${TOKEN}` }),
      ...(options.headers ?? {}),
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    return request(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  };

  const freshGet = (
    path: string
  ): Promise<{ status: number; body: any; text: string }> =>
    new Promise((resolve, reject) => {
      const url = new URL(`${baseUrl}${path}`);
      const req = httpRequest(
        {
          hostname: url.hostname,
          port: url.port,
          path: `${url.pathname}${url.search}`,
          method: "GET",
          agent: false,
          headers: {
            authorization: `Bearer ${TOKEN}`,
            connection: "close",
          },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => {
            text += chunk;
          });
          res.on("end", () => {
            let body: unknown;
            try {
              body = text.length ? JSON.parse(text) : undefined;
            } catch {
              body = text;
            }
            resolve({ status: res.statusCode ?? 0, body, text });
          });
        }
      );
      req.on("error", reject);
      req.end();
    });

  const newProfile = async (
    name: string,
    extra: Record<string, unknown> = {}
  ): Promise<any> => {
    const profile = await profiles.create({
      name,
      description: `${name} description`,
      persona: `${name.toUpperCase().replace(/\s+/g, "_")}_PERSONA`,
      provider: "mock",
      model: "mock-model",
      tools: [],
      ...extra,
    });
    createdAgents.push(profile.id);
    return profile;
  };

  const open = (agentId: string, workspace: string) =>
    call("POST", "/agent-conversations", { agentId, workspaceId: workspace });

  const openOk = async (agentId: string, workspace = workspaceId): Promise<any> => {
    const opened = await open(agentId, workspace);
    expect(opened.status, opened.text).toBe(201);
    return opened.body;
  };

  const newWorkspace = async (name: string): Promise<string> => {
    const dir = join(workspacesRoot, name);
    mkdirSync(dir, { recursive: true });
    const created = await call("POST", "/workspaces", { path: dir, title: name });
    expect(created.status, created.text).toBe(201);
    return created.body.workspace?.workspaceId ?? created.body.workspaceId;
  };

  const captureRequests = (list: LlmRequest[]): (() => void) =>
    bus.register("agent/request", "serial", (payload: LlmRequest) => {
      list.push(payload);
      return undefined;
    });

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "agent-conversations" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [...DEFAULT_ENABLED_PLUGINS, "@decaf-ts/harness-rewind"],
    });
    baseUrl = serverUrl(server);
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    sessions = Service.get<SessionLogService>("harness-sessions");
    tasks = Service.get<TaskService>("harness-tasks");
    workspaces = Service.get<WorkspaceRegistry>("harness-workspace-registry");
    permissions = Service.get<PermissionPresetService>("harness-permissions");
    bus = Service.get<EventBus>("harness-event-bus");
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    workspaceId = await newWorkspace("first");
    secondWorkspaceId = await newWorkspace("second");
    const settings = await call("PUT", "/workspace-settings", {
      deleteConversations: true,
    });
    expect(settings.status, settings.text).toBe(200);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(root);
    for (const key of ENV_KEYS) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("two openings at once make one conversation, and another workspace makes another", async () => {
    const agent = await newProfile("Twin agent");
    const [first, second] = await Promise.all([
      open(agent.id, workspaceId),
      open(agent.id, workspaceId),
    ]);
    expect(first.status, first.text).toBe(201);
    expect(second.status, second.text).toBe(201);
    expect(first.body.sessionId).toBe(second.body.sessionId);
    expect(first.body.agentMain).toBe(true);
    expect(first.body.agentProfileId).toBe(agent.id);
    expect(first.body.workspaceId).toBe(workspaceId);
    const other = await open(agent.id, secondWorkspaceId);
    expect(other.status, other.text).toBe(201);
    expect(other.body.sessionId).not.toBe(first.body.sessionId);
    expect(other.body.workspaceId).toBe(secondWorkspaceId);
    const main = (await sessions.listSessions()).filter(
      (session) => session.agentMain && session.agentProfileId === agent.id
    );
    expect(main).toHaveLength(2);
  });

  it("the next message runs on the agent as it is now and keeps the mode", async () => {
    const agent = await newProfile("Live agent", { persona: "FIRST_PERSONA" });
    const session = await openOk(agent.id);
    const sessionId = session.sessionId as string;
    await permissions.select(sessionId, "ask");
    const requests: LlmRequest[] = [];
    const stop = captureRequests(requests);
    const api = await sessionsApi(server);
    try {
      const firstSent = await call("POST", `/sessions/${sessionId}/messages`, {
        content: "hello",
      });
      expect(firstSent.status, firstSent.text).toBe(201);
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toBeUndefined();
      const before = await sessions.getSession(sessionId);
      expect(before.agentProfileId).toBe(agent.id);
      expect(typeof before.agentRevision).toBe("number");
      expect(before.provider).toBe("mock");
      expect(before.model).toBe("mock-model");
      expect(requests).toHaveLength(1);
      expect(JSON.stringify(requests[0])).toContain("FIRST_PERSONA");
      await profiles.update(agent.id, { persona: "SECOND_PERSONA" });
      const secondSent = await call("POST", `/sessions/${sessionId}/messages`, {
        content: "again",
      });
      expect(secondSent.status, secondSent.text).toBe(201);
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toBeUndefined();
      const after = await sessions.getSession(sessionId);
      expect(after.agentRevision).not.toBe(before.agentRevision);
      expect(requests).toHaveLength(2);
      expect(JSON.stringify(requests[1])).toContain("SECOND_PERSONA");
      expect((await permissions.selection(sessionId)).preset).toBe("ask");
    } finally {
      stop();
    }
  });

  it("the turn that runs ends with the agent it began", async () => {
    const agent = await newProfile("Frozen agent", { persona: "OLD_PERSONA" });
    const session = await openOk(agent.id);
    const sessionId = session.sessionId as string;
    const selector = Service.get<LlmSelector>("harness-llm");
    const mock = selector.providerService as unknown as MockLlmService;
    const requests: LlmRequest[] = [];
    const stop = captureRequests(requests);
    const api = await sessionsApi(server);
    try {
      mock.enqueue({ text: "slow answer", finishReason: "stop", delayMs: 800 });
      const sent = await call("POST", `/sessions/${sessionId}/messages`, {
        content: "first",
      });
      expect(sent.status, sent.text).toBe(201);
      await waitFor(
        async () => requests.length,
        (count) => count >= 1,
        10_000,
        20
      );
      expect(JSON.stringify(requests[0])).toContain("OLD_PERSONA");
      await profiles.update(agent.id, { persona: "NEWER_PERSONA" });
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toBeUndefined();
      expect(JSON.stringify(requests[0])).toContain("OLD_PERSONA");
      const second = await call("POST", `/sessions/${sessionId}/messages`, {
        content: "second",
      });
      expect(second.status, second.text).toBe(201);
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toBeUndefined();
      expect(requests).toHaveLength(2);
      expect(JSON.stringify(requests[1])).toContain("NEWER_PERSONA");
    } finally {
      stop();
    }
  });

  it("a wide agent asks the credential and makes nothing", async () => {
    const agent = await newProfile("Wide agent", { approvalMode: "full" });
    const before = (await sessions.listSessions()).filter(
      (session) => session.agentMain && session.agentProfileId === agent.id
    ).length;
    const refused = await call(
      "POST",
      "/agent-conversations",
      { agentId: agent.id, workspaceId },
      { auth: false }
    );
    expect(refused.status, refused.text).toBe(401);
    const wrong = await call(
      "POST",
      "/agent-conversations",
      { agentId: agent.id, workspaceId },
      {
        headers: {
          authorization: `Bearer ${TOKEN}`,
          "x-harness-approval-token": "wrong-credential",
        },
      }
    );
    expect(wrong.status, wrong.text).toBe(401);
    const afterRefusal = (await sessions.listSessions()).filter(
      (session) => session.agentMain && session.agentProfileId === agent.id
    ).length;
    expect(afterRefusal).toBe(before);
    const allowed = await call(
      "POST",
      "/agent-conversations",
      { agentId: agent.id, workspaceId },
      {
        headers: {
          authorization: `Bearer ${TOKEN}`,
          "x-harness-approval-token": APPROVAL_TOKEN,
        },
      }
    );
    expect(allowed.status, allowed.text).toBe(201);
  });

  it("refuses what does not exist", async () => {
    const agent = await newProfile("Probe agent");
    expect((await call("GET", "/agent-conversations")).status).toBe(400);
    expect(
      (await call("GET", "/agent-conversations?workspaceId=missing-ws")).status
    ).toBe(404);
    const noAgent = await open("", workspaceId);
    expect(noAgent.status, noAgent.text).toBe(400);
    expect(noAgent.text).toContain("agentId");
    const longAgent = await open("a".repeat(201), workspaceId);
    expect(longAgent.status, longAgent.text).toBe(400);
    expect(longAgent.text).toContain("agentId");
    const noWorkspace = await call("POST", "/agent-conversations", {
      agentId: agent.id,
    });
    expect(noWorkspace.status, noWorkspace.text).toBe(400);
    expect(noWorkspace.text).toContain("workspaceId");
    expect((await open("missing-agent", workspaceId)).status).toBe(404);
    expect((await open(agent.id, "missing-workspace")).status).toBe(404);
  });

  it("archived comes back, deleted gives another", async () => {
    const agent = await newProfile("Archive agent");
    const first = (await openOk(agent.id)).sessionId as string;
    const archived = await call(
      "POST",
      `/workspaces/sessions/${first}/archive`
    );
    expect(archived.status, archived.text).toBeLessThan(300);
    expect(await workspaces.isSessionArchived(first)).toBe(true);
    const again = await openOk(agent.id);
    expect(again.sessionId).toBe(first);
    expect(await workspaces.isSessionArchived(first)).toBe(false);
    const deleted = await call("DELETE", `/sessions/${first}?stopActivity=true`);
    expect(deleted.status, deleted.text).toBeLessThan(300);
    const second = await openOk(agent.id);
    expect(second.sessionId).not.toBe(first);
    expect(second.agentMain).toBe(true);
    expect(second.status).toBe("active");
  });

  it("a rewind stays the main one, a fork is ordinary, and the left behind does not come back", async () => {
    const agent = await newProfile("Rewind agent");
    const main = (await openOk(agent.id)).sessionId as string;
    const api = await sessionsApi(server);
    const firstSent = await call("POST", `/sessions/${main}/messages`, {
      content: "first message",
    });
    expect(firstSent.status, firstSent.text).toBe(201);
    await api.whenIdle(main);
    const secondSent = await call("POST", `/sessions/${main}/messages`, {
      content: "retract me",
    });
    expect(secondSent.status, secondSent.text).toBe(201);
    await api.whenIdle(main);
    const rewind = Service.get<RewindService>("harness-rewind");
    const rewound = await rewind.rewind(main, {
      retractedUserMessageId: secondSent.body.messageId,
    });
    const child = rewound.newSessionId;
    expect(child).not.toBe(main);
    expect((await sessions.getSession(child)).agentMain).toBe(true);
    expect((await sessions.getSession(main)).status).toBe("archived");
    const reopened = await openOk(agent.id);
    expect(reopened.sessionId).toBe(child);
    const forked = await call("POST", `/sessions/${child}/fork`, {});
    expect(forked.status, forked.text).toBe(200);
    expect(
      (await sessions.getSession(forked.body.sessionId)).agentMain
    ).toBeUndefined();
    expect((await openOk(agent.id)).sessionId).toBe(child);
    const deleted = await call("DELETE", `/sessions/${child}?stopActivity=true`);
    expect(deleted.status, deleted.text).toBeLessThan(300);
    const fresh = await openOk(agent.id);
    expect(fresh.sessionId).not.toBe(child);
    expect(fresh.sessionId).not.toBe(main);
    expect(fresh.agentMain).toBe(true);
  });

  it("an agent with open work is not deleted; its conversation stays and fails as a gone agent", async () => {
    const agent = await newProfile("Busy agent");
    const main = (await openOk(agent.id)).sessionId as string;
    const task = await tasks.create({
      title: "Open card",
      description: "Work the agent has",
      status: "todo",
      kind: "work",
      workspaceId,
      agentProfileId: agent.id,
    });
    const refused = await call("DELETE", `/agents/${agent.id}`);
    expect(refused.status, refused.text).toBe(409);
    expect(refused.text).toContain("has open work");
    expect(refused.text).toContain("Open card");
    await tasks.settle(task.id, { status: "cancelled" });
    const deleted = await call("DELETE", `/agents/${agent.id}`);
    expect(deleted.status, deleted.text).toBeLessThan(300);
    const read = await call("GET", `/sessions/${main}`);
    expect(read.status, read.text).toBe(200);
    const sent = await call("POST", `/sessions/${main}/messages`, {
      content: "are you there?",
    });
    expect(sent.status, sent.text).toBe(201);
    const api = await sessionsApi(server);
    await api.whenIdle(main);
    expect(api.failureOf(main) ?? "").toContain(agent.id);
    expect(api.failureOf(main) ?? "").toContain("not found");
    const after = await call("GET", `/sessions/${main}`);
    expect(after.status, after.text).toBe(200);
  });

  it("a page that follows the workspace is told", async () => {
    const agent = await newProfile("Followed agent");
    const main = (await openOk(agent.id)).sessionId as string;
    const ordinary = (
      await sessions.createSession({
        title: "Ordinary",
        model: "mock-model",
        provider: "mock",
        workspaceId,
      })
    ).sessionId;
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let notices = 0;
    const stop = adapter.item(AGENT_CONVERSATION_UPDATES, workspaceId, () => {
      notices += 1;
    });
    try {
      await waitFor(async () => notices, (count) => count >= 1, 10_000, 20);
      const beforeOrdinary = notices;
      notifySessionLive(bus, ordinary);
      await sleep(250);
      expect(notices).toBe(beforeOrdinary);
      const beforeMain = notices;
      notifySessionLive(bus, main);
      await waitFor(async () => notices, (count) => count > beforeMain, 10_000, 20);
      const beforeProfile = notices;
      await profiles.update(agent.id, { name: "Followed agent renamed" });
      await waitFor(
        async () => notices,
        (count) => count > beforeProfile,
        10_000,
        20
      );
      const beforeTask = notices;
      await tasks.create({
        title: "State change card",
        description: "Makes the agent wait",
        status: "blocked",
        kind: "work",
        workspaceId,
        agentProfileId: agent.id,
      });
      await waitFor(async () => notices, (count) => count > beforeTask, 10_000, 20);
      await sleep(200);
      expect(notices).toBe(beforeTask + 1);
      const listed = await call(
        "GET",
        `/agent-conversations?workspaceId=${workspaceId}`
      );
      expect(listed.status, listed.text).toBe(200);
      const row = listed.body.find((entry: any) => entry.agentId === agent.id);
      expect(row).toMatchObject({
        agentId: agent.id,
        name: "Followed agent renamed",
        state: "waits",
        on: "State change card",
        sessionId: main,
      });
    } finally {
      stop();
    }
  });

  it("a limited device reads and does not open, and is told when the state changes", async () => {
    const agent = await newProfile("Limited agent");
    const main = (await openOk(agent.id)).sessionId as string;
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    expect(
      DEVICE_ROUTES.some(
        (rule) => rule.method === "GET" && rule.path === "/agent-conversations"
      )
    ).toBe(true);
    expect(
      DEVICE_ROUTES.some(
        (rule) => rule.method === "POST" && rule.path === "/agent-conversations"
      )
    ).toBe(false);
    expect(
      deviceMayObserveTopic(
        limited,
        updateTopic(AGENT_CONVERSATION_UPDATES, workspaceId)
      )
    ).toBe(true);
    const listed = await call(
      "GET",
      `/agent-conversations?workspaceId=${workspaceId}`
    );
    expect(listed.status, listed.text).toBe(200);
    expect(
      listed.body.some(
        (row: any) => row.agentId === agent.id && row.sessionId === main
      )
    ).toBe(true);
    const headers = {
      [REMOTE_VISITOR]: limited,
    } as unknown as Record<string, string>;
    const controller = new AgentConversationsController(
      new DecafRequestContext({} as never)
    );
    await expect(
      Promise.resolve().then(() =>
        controller.create({ agentId: agent.id, workspaceId }, headers as never)
      )
    ).rejects.toMatchObject({ code: 403 });
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let notices = 0;
    const stop = adapter.item(AGENT_CONVERSATION_UPDATES, workspaceId, () => {
      notices += 1;
    });
    try {
      await waitFor(async () => notices, (count) => count >= 1, 10_000, 20);
      const before = notices;
      await tasks.create({
        title: "Device notice card",
        description: "State change",
        status: "blocked",
        kind: "work",
        workspaceId,
        agentProfileId: agent.id,
      });
      await waitFor(async () => notices, (count) => count > before, 10_000, 20);
      await sleep(200);
      expect(notices).toBe(before + 1);
    } finally {
      stop();
    }
  });

  it("three hundred agents take one reading of each", async () => {
    for (let index = 0; index < 300; index += 1) {
      await profiles.create({
        name: `Bulk ${String(index).padStart(3, "0")}`,
        persona: "BULK_PERSONA",
        provider: "mock",
        model: "mock-model",
        tools: [],
      });
    }
    const listSpy = vi.spyOn(AgentProfileService.prototype, "list");
    const sessionsSpy = vi.spyOn(
      SessionLogService.prototype,
      "listSessions"
    );
    try {
      const listed = await freshGet(
        `/agent-conversations?workspaceId=${workspaceId}`
      );
      expect(listed.status, listed.text).toBe(200);
      expect(listSpy).toHaveBeenCalledTimes(1);
      expect(sessionsSpy).toHaveBeenCalledTimes(1);
      expect(listed.body.length).toBeGreaterThanOrEqual(300);
      const names = listed.body.map((row: any) => row.name as string);
      expect(names).toEqual(
        [...names].sort((left, right) => left.localeCompare(right))
      );
      const row = listed.body.find((entry: any) => entry.name === "Bulk 000");
      expect(row).toMatchObject({
        callName: expect.any(String),
        name: "Bulk 000",
        state: "rests",
      });
      expect(row.callName.length).toBeGreaterThan(0);
    } finally {
      listSpy.mockRestore();
      sessionsSpy.mockRestore();
    }
  });

  it("every route asks who calls", async () => {
    const agent = await newProfile("Route agent");
    const routes: Array<[string, string, unknown?]> = [
      ["GET", `/agent-conversations?workspaceId=${workspaceId}`],
      ["POST", "/agent-conversations", { agentId: agent.id, workspaceId }],
    ];
    for (const [method, path, body] of routes) {
      const response = await call(method, path, body, { auth: false });
      expect(response.status, `${method} ${path}: ${response.text}`).toBe(401);
    }
  });
});

describe("a cut turn of a main conversation", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let cutRoot = "";
  let bootOptions: Record<string, unknown> = {};
  const boot = () =>
    bootHarness(bootOptions as never);

  const call = (method: string, path: string, body?: unknown) =>
    request(`${baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${TOKEN}`,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  beforeAll(async () => {
    cutRoot = mkdtempSync(join(tmpdir(), "harness-agent-cut-"));
    process.env.HARNESS__HOME = join(cutRoot, "home");
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__GUARD = "auto";
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = join(cutRoot, "workspace-root");
    process.env.HARNESS__WORKSPACES__ROOTS = join(cutRoot, "workspaces");
    process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
    process.env.HARNESS__AUTH__TOKEN = TOKEN;
    process.env.SESSION_AUTO_RESUME__POLICY = "resume";
    process.env.SESSION_AUTO_RESUME__UNSETTLED_POLICY = "resume";
    mkdirSync(process.env.HARNESS__HOME, { recursive: true });
    mkdirSync(process.env.HARNESS__TOOLS__WORKSPACE_ROOT, { recursive: true });
    mkdirSync(process.env.HARNESS__WORKSPACES__ROOTS, { recursive: true });
    bootOptions = {
      persistence: {
        adapter: "fs",
        alias: "agent-conversations-cut",
        root: join(cutRoot, "data"),
      },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [SESSION_AUTO_RESUME_PLUGIN],
    };
    resetHarnessProcessState();
    server = await boot();
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(cutRoot);
    delete process.env.SESSION_AUTO_RESUME__POLICY;
    delete process.env.SESSION_AUTO_RESUME__UNSETTLED_POLICY;
    for (const key of ENV_KEYS) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("is continued as any conversation after a restart", async () => {
    const workspaceDir = join(cutRoot, "workspaces", "workspace");
    mkdirSync(workspaceDir, { recursive: true });
    const workspace = await call("POST", "/workspaces", {
      path: workspaceDir,
      title: "Cut workspace",
    });
    expect(workspace.status, workspace.text).toBe(201);
    const cutWorkspaceId =
      workspace.body.workspace?.workspaceId ?? workspace.body.workspaceId;
    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const agent = await profiles.create({
      name: "Cut agent",
      description: "Has a cut turn",
      persona: "CUT_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const opened = await call("POST", "/agent-conversations", {
      agentId: agent.id,
      workspaceId: cutWorkspaceId,
    });
    expect(opened.status, opened.text).toBe(201);
    const sessionId = opened.body.sessionId as string;
    const sessions = Service.get<SessionLogService>("harness-sessions");
    await sessions.append(sessionId, "turn/start", { turnId: "cut-turn" });
    await sessions.append(sessionId, "user/message", {
      id: "cut-user-message",
      role: "user",
      content: "carry on",
    });
    await sleep(150);
    await server.close();
    resetHarnessProcessState();
    server = await boot();
    baseUrl = serverUrl(server);
    const resumed = await waitFor(
      async () => {
        const view = await call("GET", "/session-auto-resume");
        return view.body;
      },
      (view) =>
        view?.items?.some(
          (item: any) => item.sessionId === sessionId && item.status === "resumed"
        ),
      30_000,
      100
    );
    expect(
      resumed.items.find((item: any) => item.sessionId === sessionId)?.status
    ).toBe("resumed");
    const events = await call("GET", `/sessions/${sessionId}/events`);
    expect(events.status, events.text).toBe(200);
    const serialized = JSON.stringify(events.body);
    expect(serialized).toContain("session-auto-resume");
    const history = Service.get<SessionLogService>("harness-sessions").history(
      sessionId
    );
    const list = await history;
    expect(
      list.some(
        (event) =>
          event.type === "user/message" &&
          JSON.stringify(event.payload).includes("session-auto-resume")
      )
    ).toBe(true);
  });
});
