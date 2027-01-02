/**
 * @module harness/tests/integration/server/agent-pause.test
 * @summary Pausing an agent on the real server: the person is still answered, a goal,
 * a schedule and a webhook call no model while paused and the message stays, a workflow
 * is refused with 409 while one that began goes on, a pause changes no content, a second
 * pause keeps its hour and takes the reason, and every route asks who calls.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync } from "node:fs";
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
import { ScheduleService } from "../../../src/backend/core/schedule/ScheduleService";
import type { GoalService } from "../../../src/backend/core/goal/GoalService";
import type { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { LlmRequest } from "../../../src/backend/core/llm/interfaces";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { SessionEvent } from "../../../src/shared/session/models";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { AgentsController } from "../../../plugins/agents/src/backend/agents.controller";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
  sessionsApi,
  toolsOf,
} from "./server-support";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const TOKEN = "agent-pause-token";
const APPROVAL_TOKEN = "agent-pause-approval-token";
const root = mkdtempSync(join(tmpdir(), "harness-agent-pause-"));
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

describe("a paused agent on the real server", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let workspaceId = "";
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let goals: GoalService;
  let agents: AgentLoopService;
  let bus: EventBus;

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

  const newProfile = async (
    name: string,
    extra: Record<string, unknown> = {}
  ): Promise<any> =>
    profiles.create({
      name,
      description: `${name} description`,
      persona: `${name.toUpperCase().replace(/\s+/g, "_")}_PERSONA`,
      provider: "mock",
      model: "mock-model",
      tools: [],
      ...extra,
    });

  const pause = (agentId: string, reason?: string) =>
    call("POST", `/agents/${agentId}/pause`, reason === undefined ? {} : { reason });

  const resume = (agentId: string) => call("POST", `/agents/${agentId}/resume`);

  const openConversation = async (agentId: string): Promise<string> => {
    const opened = await call("POST", "/agent-conversations", {
      agentId,
      workspaceId,
    });
    expect(opened.status, opened.text).toBe(201);
    return opened.body.sessionId as string;
  };

  const mockOf = (): MockLlmService =>
    (Service.get<LlmSelector>("harness-llm").providerService as unknown as MockLlmService);

  const eventsOf = async (sessionId: string): Promise<SessionEvent[]> =>
    sessions.history(sessionId);

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `agent-pause-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [...DEFAULT_ENABLED_PLUGINS],
    });
    baseUrl = serverUrl(server);
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    sessions = Service.get<SessionLogService>("harness-sessions");
    goals = Service.get<GoalService>("harness-goals");
    agents = Service.get<AgentLoopService>("harness-agents");
    bus = Service.get<EventBus>("harness-event-bus");
    await Service.get<LlmSelector>("harness-llm").ensureReady();
    const dir = join(workspacesRoot, "pause-workspace");
    mkdirSync(dir, { recursive: true });
    const created = await call("POST", "/workspaces", {
      path: dir,
      title: "Pause workspace",
    });
    expect(created.status, created.text).toBe(201);
    workspaceId =
      created.body.workspace?.workspaceId ?? created.body.workspaceId;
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

  it("the person is answered by a paused agent", async () => {
    const agent = await newProfile("Answer while paused");
    const sessionId = await openConversation(agent.id);
    const paused = await pause(agent.id, "on holiday");
    expect(paused.status, paused.text).toBe(201);
    expect(paused.body.paused).toMatchObject({ reason: "on holiday" });
    const requests: LlmRequest[] = [];
    const stop = bus.register("agent/request", "serial", (payload: LlmRequest) => {
      requests.push(payload);
      return undefined;
    });
    const api = await sessionsApi(server);
    try {
      mockOf().enqueue({ text: "ANSWER_WHILE_PAUSED", finishReason: "stop" });
      const sent = await call("POST", `/sessions/${sessionId}/messages`, {
        content: "hello while paused",
      });
      expect(sent.status, sent.text).toBe(201);
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toBeUndefined();
      expect(requests).toHaveLength(1);
      const history = await eventsOf(sessionId);
      const answers = history.filter((event) => event.type === "assistant/message");
      expect(answers).toHaveLength(1);
      expect(JSON.stringify(answers[0].payload)).toContain("ANSWER_WHILE_PAUSED");
    } finally {
      stop();
    }
  });

  it("a goal, a schedule and a webhook call no model while paused, and the message stays", async () => {
    const agent = await newProfile("Unasked turns", {});
    const sessionId = await openConversation(agent.id);
    const paused = await pause(agent.id, "resting");
    expect(paused.status, paused.text).toBe(201);
    const pendingBefore = mockOf().pendingResponses;
    // A goal: the round driver starts its turn by itself.
    const goalLine = await call("POST", `/sessions/${sessionId}/commands`, {
      line: "/goal work while paused",
    });
    expect(goalLine.status, goalLine.text).toBe(200);
    const failedEnd = (event: SessionEvent): boolean =>
      event.type === "turn/end" &&
      event.payload?.status === "failed" &&
      String(event.payload?.error?.message ?? "").includes("is paused: resting");
    const goalEnd = await waitFor(
      async () => (await eventsOf(sessionId)).filter(failedEnd),
      (ends) => ends.length >= 1,
      15_000,
      20
    );
    expect(goalEnd).toHaveLength(1);
    const goal = await goals.get(sessionId);
    expect(goal).toMatchObject({ phase: "active", activation: "disarmed" });
    const afterGoal = await eventsOf(sessionId);
    expect(
      afterGoal.some(
        (event) =>
          event.type === "user/message" &&
          (event.payload as Record<string, any>)?.source?.kind === "goal"
      )
    ).toBe(true);
    expect(afterGoal.filter((event) => event.type === "request/header")).toEqual([]);

    // A schedule: keeps its next hour and its message stays.
    const base = Date.now();
    const startAt = base + 3_600_000;
    const createdSchedule = await (
      toolsOf().get("schedule_create") as {
        execute(
          args: object,
          context: object
        ): Promise<{ content: string; isError?: boolean }>;
      }
    ).execute(
      {
        title: "Paused schedule",
        prompt: "SCHEDULED_WHILE_PAUSED",
        timing: { kind: "every", everySeconds: 3600, startAt },
      },
      { sessionId }
    );
    expect(createdSchedule.isError).not.toBe(true);
    const schedules = ScheduleService.current();
    const scheduleBefore = (await schedules.list()).find(
      (view) => view.title === "Paused schedule"
    )!;
    const tick = await schedules.deliverDue(base + 3_600_001, { await: true });
    expect(tick.delivered).toBe(1);
    const scheduleEnd = await waitFor(
      async () => (await eventsOf(sessionId)).filter(failedEnd),
      (ends) => ends.length >= 2,
      15_000,
      20
    );
    expect(scheduleEnd).toHaveLength(2);
    const scheduleAfter = (await schedules.list()).find(
      (view) => view.id === scheduleBefore.id
    )!;
    expect(scheduleAfter.status).toBe("active");
    expect(scheduleBefore.nextRunAt).toBe(startAt);
    expect(scheduleAfter.nextRunAt).toBe(scheduleBefore.nextRunAt);
    expect(scheduleAfter.deliveredCount).toBe(
      (scheduleBefore.deliveredCount ?? 0) + 1
    );
    const afterSchedule = await eventsOf(sessionId);
    expect(
      afterSchedule.some(
        (event) =>
          event.type === "user/message" &&
          (event.payload as Record<string, any>)?.source?.kind === "schedule" &&
          String(event.payload?.content ?? "").includes("SCHEDULED_WHILE_PAUSED")
      )
    ).toBe(true);

    // A webhook: the turn that nobody asked for in a main conversation.
    const webhookMessage = {
      id: `webhook-${randomUUID()}`,
      role: "user" as const,
      content: "WEBHOOK_WHILE_PAUSED",
      source: { kind: "webhook", deliveryId: "delivery-1" },
    };
    const refusal = await agents
      .runTurn(sessionId, {
        content: webhookMessage.content,
        id: webhookMessage.id,
        message: webhookMessage,
      })
      .then(
        () => undefined,
        (error: unknown) => error
      );
    expect(refusal).toBeDefined();
    expect(String((refusal as Error)?.message)).toContain("is paused: resting");
    const afterWebhook = await eventsOf(sessionId);
    expect(
      afterWebhook.some(
        (event) =>
          event.type === "user/message" &&
          event.payload?.id === webhookMessage.id
      )
    ).toBe(true);
    const webhookEnd = afterWebhook
      .filter((event) => event.type === "turn/end")
      .at(-1)!;
    expect(webhookEnd.payload.status).toBe("failed");
    expect(String(webhookEnd.payload.error?.message)).toContain(
      "is paused: resting"
    );
    expect(
      afterWebhook.filter((event) => event.type === "assistant/message")
    ).toEqual([]);
    // No scripted answer was consumed: no model was called.
    expect(mockOf().pendingResponses).toBe(pendingBefore);
    const history = await eventsOf(sessionId);
    expect(history.filter((event) => event.type === "request/header")).toEqual([]);
  });

  it("a workflow with a paused agent is refused with 409, and one that began goes on", async () => {
    const agent = await newProfile("Workflow block");
    const created = await call("POST", "/workflows", {
      name: "Paused agent workflow",
      document: {
        entry: "trigger",
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "agent", kind: "agent", agentId: agent.id, prompt: "Work" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "agent" },
          { from: "agent", to: "notify" },
        ],
      },
    });
    expect(created.status, created.text).toBe(201);
    const workflowId = created.body.id as string;
    expect((await pause(agent.id, "no workflow now")).status).toBe(201);
    const refused = await call("POST", `/workflows/${workflowId}/run`, {
      input: "go",
    });
    expect(refused.status, refused.text).toBe(409);
    expect(refused.text).toContain("is paused: no workflow now");
    expect((await resume(agent.id)).status).toBe(201);

    const requests: LlmRequest[] = [];
    const stop = bus.register("agent/request", "serial", (payload: LlmRequest) => {
      requests.push(payload);
      return undefined;
    });
    try {
      mockOf().enqueue({
        text: "WORKFLOW_WENT_ON",
        finishReason: "stop",
        delayMs: 800,
      });
      const started = await call("POST", `/workflows/${workflowId}/run`, {
        input: "go",
        wait: false,
      });
      expect(started.status, started.text).toBeLessThan(300);
      expect(started.body.status).toBe("running");
      await waitFor(() => requests.length, (count) => count >= 1, 10_000, 20);
      const pausedDuringRun = await pause(agent.id, "paused mid-run");
      expect(pausedDuringRun.status, pausedDuringRun.text).toBe(201);
      const finished = await waitFor(
        async () => {
          const response = await call(
            "GET",
            `/workflows/runs/${started.body.id}`
          );
          return response.status === 200 ? response.body : undefined;
        },
        (run) => run?.status === "succeeded",
        15_000,
        50
      );
      expect(finished.output).toBe("WORKFLOW_WENT_ON");
    } finally {
      stop();
    }
  });

  it("a pause is no change of the agent", async () => {
    const agent = await newProfile("Content agent");
    const published = await call("POST", `/agents/${agent.id}/publish`);
    expect(published.status, published.text).toBe(201);
    const before = await call("GET", `/agents/${agent.id}`);
    expect(before.status, before.text).toBe(200);
    const versionsBefore = await call("GET", `/agents/${agent.id}/versions`);
    expect(versionsBefore.status, versionsBefore.text).toBe(200);
    const paused = await pause(agent.id, "still no content change");
    expect(paused.status, paused.text).toBe(201);
    const after = await call("GET", `/agents/${agent.id}`);
    expect(after.status).toBe(200);
    expect(after.body.state).toBe(before.body.state);
    expect(after.body.revision).toBe(before.body.revision);
    expect(after.body.publishedRevision).toBe(before.body.publishedRevision);
    expect(after.body.updatedAt).toBe(before.body.updatedAt);
    expect(after.body.paused).toMatchObject({
      reason: "still no content change",
      since: expect.any(Number),
    });
    const versionsAfter = await call("GET", `/agents/${agent.id}/versions`);
    expect(versionsAfter.status).toBe(200);
    expect(
      versionsAfter.body.map((version: any) => ({
        revision: version.revision,
        contentHash: version.contentHash,
      }))
    ).toEqual(
      versionsBefore.body.map((version: any) => ({
        revision: version.revision,
        contentHash: version.contentHash,
      }))
    );
    const resumed = await resume(agent.id);
    expect(resumed.status, resumed.text).toBe(201);
    expect(resumed.body.paused).toBeUndefined();
    const stored = await (profiles as any).row(agent.id);
    expect(stored.paused).toBeUndefined();
    expect(await profiles.pausedOf(agent.id)).toBeUndefined();
    expect(resumed.body.state).toBe(before.body.state);
    expect(resumed.body.revision).toBe(before.body.revision);
    expect(resumed.body.updatedAt).toBe(before.body.updatedAt);
  });

  it("paused again keeps the hour and takes the reason", async () => {
    const agent = await newProfile("Twice paused");
    const first = await pause(agent.id, "first reason");
    expect(first.status, first.text).toBe(201);
    const since = first.body.paused.since as number;
    expect(typeof since).toBe("number");
    await sleep(10);
    const again = await call("POST", `/agents/${agent.id}/pause`, {
      reason: "second reason",
    });
    expect(again.status, again.text).toBe(201);
    expect(again.body.paused).toEqual({ reason: "second reason", since });
    const view = await call("GET", `/agents/${agent.id}`);
    expect(view.body.paused).toEqual({ reason: "second reason", since });
    const empty = await call("POST", `/agents/${agent.id}/pause`, {});
    expect(empty.status, empty.text).toBe(201);
    expect(empty.body.paused).toEqual({ reason: "", since });
  });

  it("every route asks who calls", async () => {
    const agent = await newProfile("Route guard agent");
    for (const path of [`/agents/${agent.id}/pause`, `/agents/${agent.id}/resume`]) {
      const anonymous = await call("POST", path, { reason: "x" }, { auth: false });
      expect(anonymous.status, `${path}: ${anonymous.text}`).toBe(401);
    }
    const limited: RemoteVisitor = {
      id: "device-pause",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = { [REMOTE_VISITOR]: limited } as unknown as Record<
      string,
      string
    >;
    const controller = new AgentsController(new DecafRequestContext({} as never));
    await expect(
      Promise.resolve().then(() =>
        controller.pause(agent.id, { reason: "x" }, headers as never)
      )
    ).rejects.toMatchObject({ code: 403 });
    await expect(
      Promise.resolve().then(() => controller.resume(agent.id, headers as never))
    ).rejects.toMatchObject({ code: 403 });
    for (const path of ["/agents/missing-agent/pause", "/agents/missing-agent/resume"]) {
      const missing = await call("POST", path, { reason: "x" });
      expect(missing.status, `${path}: ${missing.text}`).toBe(404);
    }
    const wrongType = await call("POST", `/agents/${agent.id}/pause`, {
      reason: 42,
    });
    expect(wrongType.status, wrongType.text).toBe(400);
    expect(wrongType.text).toContain("reason");
    const tooLong = await call("POST", `/agents/${agent.id}/pause`, {
      reason: "x".repeat(501),
    });
    expect(tooLong.status, tooLong.text).toBe(400);
    expect(tooLong.text).toContain("reason");
  });
});
