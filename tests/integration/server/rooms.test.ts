/**
 * @module harness/tests/integration/server/rooms.test
 * @summary The routes of a room: who may call them, what they refuse, the room has no model of its own,
 * and a limited device brings nobody in.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { agentCallNames } from "../../../src/shared/agents";
import { withRemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { unzipSync } from "fflate";
import type { LlmRequest } from "../../../src/backend/core/llm/LlmService";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionExportService } from "../../../src/backend/server/services/SessionExportService";
import { RoomsController } from "../../../src/backend/server/controllers/rooms.controller";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { GoalService } from "../../../src/backend/core/goal/GoalService";
import { ScheduleService } from "../../../src/backend/core/schedule/ScheduleService";
import { runWithDeviceOrigin } from "../../../src/backend/core/context/device-origin";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskFlowService } from "../../../src/backend/core/task/TaskFlowService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { RewindService } from "../../../plugins/rewind/src/backend/services/RewindService";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, request, serverUrl } from "./server-support";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const root = mkdtempSync(join(tmpdir(), "harness-rooms-"));
const workspaceRoot = join(root, "workspace-root");
const harnessHome = join(root, "home");
for (const dir of [workspaceRoot, harnessHome]) mkdirSync(dir, { recursive: true });

const TOKEN = "rooms-token";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

describe("rooms routes", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let workspaceId = "";
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let flow: TaskFlowService;
  let tasks: TaskService;
  let mock: MockLlmService;
  const requests: Array<{ text: string; tools: string[] }> = [];

  const call = async (
    method: string,
    path: string,
    body?: unknown,
    auth = true
  ): Promise<{ status: number; body: any; text: string }> => {
    const headers: Record<string, string> = {};
    if (auth) headers.authorization = `Bearer ${TOKEN}`;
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
      description: "room agent",
      persona: `${name.toUpperCase()}_PERSONA`,
      provider: "mock",
      model: "mock-model",
      tools: [],
      ...extra,
    });

  const talksOf = async (roomId: string): Promise<any[]> =>
    (await tasks.list({ kinds: ["talk"] })).filter(
      (task) => task.requesterSessionId === roomId
    );

  const send = async (roomId: string, content: string): Promise<any> => {
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(roomId)}/messages`,
      { content }
    );
    expect(sent.status, sent.text).toBe(201);
    return sent.body;
  };

  const settled = async (roomId: string): Promise<void> => {
    await waitFor(
      async () => {
        const talks = await talksOf(roomId);
        const open = talks.filter(
          (task) => task.status !== "done" && task.status !== "cancelled"
        );
        const due = talks.filter((task) => task.notice === "due");
        const events = await sessions.history(roomId).catch(() => []);
        const starts = events.filter((event) => event.type === "turn/start");
        const ends = events.filter((event) => event.type === "turn/end");
        return (
          open.length === 0 &&
          due.length === 0 &&
          starts.length === ends.length &&
          !sessions.isTurnRunning(roomId)
        );
      },
      (value) => value === true,
      30_000,
      50
    );
  };

  const resetClient = (): void => {
    const client = mock.mockClient as unknown as {
      responses?: unknown[];
      cursor?: number;
    };
    if (client.responses) client.responses.length = 0;
    if (typeof client.cursor === "number") client.cursor = 0;
    requests.length = 0;
  };

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "rooms" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [...DEFAULT_ENABLED_PLUGINS, "@decaf-ts/harness-rewind"],
    });
    baseUrl = serverUrl(server);
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    sessions = Service.get<SessionLogService>("harness-sessions");
    flow = Service.get<TaskFlowService>("harness-task-flow");
    tasks = Service.get<TaskService>("harness-tasks");
    const bus = Service.get<EventBus>("harness-event-bus");
    bus.register("agent/request", "serial", (payload: LlmRequest) => {
      requests.push({
        text: (payload.messages ?? [])
          .filter((message) => message.role === "user")
          .map((message) =>
            typeof message.content === "string"
              ? message.content
              : Array.isArray(message.content)
                ? message.content
                    .map((block: any) =>
                      typeof block?.text === "string" ? block.text : ""
                    )
                    .join("")
                : ""
          )
          .join("\n"),
        tools: (payload.tools ?? []).map((tool) => tool.name),
      });
      return undefined;
    });
    const dir = join(root, `ws-${Date.now()}`);
    mkdirSync(dir, { recursive: true });
    const workspace = await call("POST", "/workspaces", {
      path: dir,
      title: "main",
    });
    workspaceId =
      workspace.body.workspace?.workspaceId ?? workspace.body.workspaceId;
  });

  afterAll(async () => {
    delete process.env.HARNESS__AUTH__TOKEN;
    await server?.close();
    await removeDir(root);
  });

  it("every route asks who calls", async () => {
    expect((await call("POST", "/rooms", { workspaceId }, false)).status).toBe(
      401
    );
    expect(
      (await call("PATCH", "/rooms/any", { add: [] }, false)).status
    ).toBe(401);
  });

  it("creates and changes a room, and refuses what is out of bounds", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const created = await call("POST", "/rooms", { workspaceId, title: "Team" });
    expect(created.status, created.text).toBe(201);
    const roomId = created.body.sessionId;
    expect(created.body.room).toEqual({ members: [] });
    expect(created.body.agentMain).toBeFalsy();
    expect(created.body.agentProfileId).toBeFalsy();

    const patched = await call("PATCH", `/rooms/${roomId}`, {
      add: [a.id, b.id],
      lead: b.id,
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.room).toEqual({ members: [a.id, b.id], lead: b.id });

    const removedLead = await call("PATCH", `/rooms/${roomId}`, {
      remove: [b.id],
    });
    expect(removedLead.status, removedLead.text).toBe(200);
    expect(removedLead.body.room).toEqual({ members: [a.id] });

    const unknownKey = await call("PATCH", `/rooms/${roomId}`, { nope: 1 });
    expect(unknownKey.status, unknownKey.text).toBe(400);
    const badLead = await call("PATCH", `/rooms/${roomId}`, { lead: b.id });
    expect(badLead.status, badLead.text).toBe(400);
    const notRoom = await call("PATCH", "/rooms/does-not-exist", { add: [] });
    expect(notRoom.status, notRoom.text).toBe(404);
    const missing = await call("PATCH", `/rooms/${roomId}`, {
      add: ["agent-that-is-not-there"],
    });
    expect(missing.status, missing.text).toBe(404);
    const badTitle = await call("POST", "/rooms", { workspaceId, title: "" });
    expect(badTitle.status, badTitle.text).toBe(400);

    const many: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      many.push((await newProfile(`many${index}`)).id);
    }
    const tooMany = await call("PATCH", `/rooms/${roomId}`, { add: many });
    expect(tooMany.status, tooMany.text).toBe(400);
    expect(tooMany.text).toContain("A room has at most 12 agents.");
  });

  it("a room runs no model of its own: turn, goal and schedule are refused", async () => {
    const created = await call("POST", "/rooms", { workspaceId });
    const roomId = created.body.sessionId;
    await expect(
      Service.get<AgentLoopService>("harness-agents").runTurn(
        roomId,
        "hello"
      )
    ).rejects.toThrow("A room answers through its agents");
    await expect(
      Service.get<GoalService>("harness-goals").create(roomId, {
        objective: "do it",
      })
    ).rejects.toThrow("A room answers through its agents");
    await expect(
      ScheduleService.current().create({
        title: "Reminder",
        prompt: "Ping",
        timing: { kind: "at", at: Date.now() + 3_600_000 },
        target: { kind: "session", sessionId: roomId },
      })
    ).rejects.toMatchObject({ code: 409 });
  });

  it("a limited device brings nobody in, and no answer to it asks for code", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const c = await newProfile("gamma");
    const created = await call("POST", "/rooms", { workspaceId });
    const roomId = created.body.sessionId;
    expect(
      (
        await call("PATCH", `/rooms/${roomId}`, {
          add: [a.id, b.id],
        })
      ).status
    ).toBe(200);
    const gammaCall = agentCallNames(await profiles.list()).get(c.id);
    const before = (await sessions.history(roomId)).length;
    await expect(
      runWithDeviceOrigin(true, () =>
        flow.sayInRoom(
          { sessionId: roomId },
          { id: "m-new", role: "user", content: `@agent:${gammaCall} hi` }
        )
      )
    ).rejects.toMatchObject({ code: 403 });
    expect((await sessions.history(roomId)).length).toBe(before);

    // A limited device cannot open or change a room through the controller.
    const controller = new RoomsController(undefined as any);
    const headers = withRemoteVisitor(
      {} as Record<string, unknown>,
      { id: "device-1", label: "Phone", terminal: false, access: "limited" }
    );
    expect(() =>
      controller.create({ workspaceId }, headers as any)
    ).toThrow();
    expect(() =>
      controller.update(roomId, { add: [] }, headers as any)
    ).toThrow();
    expect(c).toBeTruthy();
  });

  it("a limited device brings nobody in, and no answer to it asks for code", async () => {
    resetClient();
    const a = await newProfile("alpha", { askCode: true });
    const b = await newProfile("beta", { askCode: true });
    const c = await newProfile("gamma");
    const created = await call("POST", "/rooms", { workspaceId });
    const roomId = created.body.sessionId;
    expect(
      (
        await call("PATCH", `/rooms/${roomId}`, {
          add: [a.id, b.id],
        })
      ).status
    ).toBe(200);
    const names = agentCallNames(await profiles.list());
    const bCall = names.get(b.id);
    const aCall = names.get(a.id);
    const before = (await sessions.history(roomId)).length;
    await expect(
      runWithDeviceOrigin(true, () =>
        flow.sayInRoom(
          { sessionId: roomId },
          { id: "m-new", role: "user", content: `@agent:${names.get(c.id)} hi` }
        )
      )
    ).rejects.toMatchObject({ code: 403 });
    expect((await sessions.history(roomId)).length).toBe(before);

    mock.enqueue({ text: `calling @agent:${bCall}` });
    mock.enqueue({ text: "beta says done" });
    await runWithDeviceOrigin(true, () =>
      flow.sayInRoom(
        { sessionId: roomId },
        { id: "m-limited", role: "user", content: `@agent:${aCall} hi` }
      )
    );
    await settled(roomId);
    expect((await talksOf(roomId)).length).toBeGreaterThanOrEqual(2);
    const limitedRequests = [...requests];
    expect(limitedRequests.length).toBeGreaterThanOrEqual(2);
    for (const entry of limitedRequests) {
      expect(entry.tools).not.toContain("task_code");
    }
    requests.length = 0;
    mock.enqueue({ text: "computer answer" });
    await sendWithMock(roomId, `@agent:${aCall} from the computer`);
    await settled(roomId);
    const computer = requests.find((entry) =>
      entry.text.includes("from the computer")
    );
    expect(computer).toBeTruthy();
    expect(computer?.tools).toContain("task_code");
  });

  it("an attachment of the person reaches the agent", async () => {
    resetClient();
    const a = await newProfile("alpha");
    const created = await call("POST", "/rooms", { workspaceId });
    const roomId = created.body.sessionId;
    expect(
      (await call("PATCH", `/rooms/${roomId}`, { add: [a.id] })).status
    ).toBe(200);
    mock.enqueue({ text: "read it" });
    await flow.sayInRoom(
      { sessionId: roomId },
      {
        id: "m-attachment",
        role: "user",
        content: [
          { type: "text", text: "see the file" },
          {
            type: "file",
            attachment: {
              id: "att-1",
              filename: "notes.txt",
              mimeType: "text/plain",
              size: 5,
            },
          },
        ],
      }
    );
    await settled(roomId);
    const talk = (await talksOf(roomId))[0];
    const runHistory = JSON.stringify(await sessions.history(talk.runId));
    expect(runHistory).toContain("[attachment: notes.txt (att-1)]");
  });

  it("the export of a room has who said what", async () => {
    resetClient();
    const a = await newProfile("alpha");
    const created = await call("POST", "/rooms", { workspaceId });
    const roomId = created.body.sessionId;
    expect(
      (await call("PATCH", `/rooms/${roomId}`, { add: [a.id] })).status
    ).toBe(200);
    mock.enqueue({ text: "exported answer" });
    await sendWithMock(roomId, "exported question");
    await settled(roomId);
    const exporter = new SessionExportService({ sessions });
    const archive = await exporter.exportSession(roomId);
    const files = unzipSync(archive.bytes);
    const log = new TextDecoder().decode(files["session.jsonl"]);
    expect(log).toContain("exported question");
    expect(log).toContain("exported answer");
    expect(log).toContain('"kind":"agent"');
    expect(log).toContain("exported question");
    const assistant = (await sessions.history(roomId)).find(
      (event) => event.type === "assistant/message"
    );
    expect(log).toContain(assistant?.payload?.source?.name ?? "alpha");
  });

  it("archive, delete, fork and rewind leave no open answer", async () => {
    resetClient();
    const a = await newProfile("alpha");
    // Archive while one answers.
    const arch = await call("POST", "/rooms", { workspaceId });
    const archId = arch.body.sessionId;
    await call("PATCH", `/rooms/${archId}`, { add: [a.id] });
    mock.enqueue({ text: "never archived", delayMs: 800 });
    await send(archId, "archived");
    await waitFor(
      () => sessions.isTurnRunning(archId),
      (value) => value === true,
      15_000,
      25
    );
    expect(
      (
        await call("POST", `/workspaces/sessions/${archId}/archive`, {
          stopActivity: true,
        })
      ).status
    ).toBeLessThan(300);
    await waitFor(
      () => sessions.isTurnRunning(archId),
      (value) => value === false,
      15_000,
      25
    );
    const afterArchive = (await sessions.history(archId)).length;
    await sleep(900);
    const archivedEvents = await sessions.history(archId);
    expect(archivedEvents.length).toBe(afterArchive);
    expect(
      archivedEvents.some((event) => event.type === "assistant/message")
    ).toBe(false);

    // Delete while one answers.
    const del = await call("POST", "/rooms", { workspaceId });
    const delId = del.body.sessionId;
    await call("PATCH", `/rooms/${delId}`, { add: [a.id] });
    mock.enqueue({ text: "never deleted", delayMs: 800 });
    await send(delId, "deleted");
    await waitFor(
      () => sessions.isTurnRunning(delId),
      (value) => value === true,
      15_000,
      25
    );
    expect(
      (await call("PUT", "/workspace-settings", { deleteConversations: true }))
        .status
    ).toBe(200);
    expect(
      (await call("DELETE", `/sessions/${encodeURIComponent(delId)}?stopActivity=true`)).status
    ).toBeLessThan(300);
    await waitFor(
      () => sessions.isTurnRunning(delId),
      (value) => value === false,
      15_000,
      25
    );

    // Fork copies the room.
    const forkSource = await call("POST", "/rooms", { workspaceId });
    const forkId = forkSource.body.sessionId;
    await call("PATCH", `/rooms/${forkId}`, { add: [a.id] });
    mock.enqueue({ text: "forked answer" });
    await send(forkId, "forked question");
    await settled(forkId);
    const forked = await call("POST", `/sessions/${encodeURIComponent(forkId)}/fork`, {});
    expect(forked.status, forked.text).toBe(200);
    expect((await sessions.getSession(forked.body.sessionId)).room?.members).toEqual([
      a.id,
    ]);

    // Rewind while one answers: the new room copies the room and has no open answer.
    const rew = await call("POST", "/rooms", { workspaceId });
    const rewId = rew.body.sessionId;
    await call("PATCH", `/rooms/${rewId}`, { add: [a.id] });
    mock.enqueue({ text: "first rewound answer" });
    const firstSent = await send(rewId, "first message");
    await settled(rewId);
    mock.enqueue({ text: "second rewound answer" });
    const secondSent = await send(rewId, "second message");
    await settled(rewId);
    mock.enqueue({ text: "third never finishes", delayMs: 800 });
    await send(rewId, "third message");
    await waitFor(
      () => sessions.isTurnRunning(rewId),
      (value) => value === true,
      15_000,
      25
    );
    const rewind = Service.get<RewindService>("harness-rewind");
    const rewound = await rewind.rewind(rewId, {
      retractedUserMessageId: secondSent.messageId,
    });
    const child = rewound.newSessionId;
    expect((await sessions.getSession(child)).room?.members).toEqual([a.id]);
    await waitFor(
      () => sessions.isTurnRunning(rewId),
      (value) => value === false,
      15_000,
      25
    );
    expect(sessions.isTurnRunning(child)).toBe(false);
    await sleep(300);
    const childEvents = await sessions.history(child);
    expect(
      childEvents.some((event) => event.type === "assistant/message")
    ).toBe(true);
    expect(
      childEvents.some((event) =>
        JSON.stringify(event.payload ?? {}).includes("third never finishes")
      )
    ).toBe(false);
    expect(firstSent.messageId).toBeTruthy();

    // Rewind between two answers: an open talk with no turn is cancelled too.
    const rewBetween = await call("POST", "/rooms", { workspaceId });
    const betweenId = rewBetween.body.sessionId;
    await call("PATCH", `/rooms/${betweenId}`, { add: [a.id] });
    mock.enqueue({ text: "between answer one" });
    await send(betweenId, "between first");
    await settled(betweenId);
    mock.enqueue({ text: "between answer two" });
    const retracted = await send(betweenId, "between second");
    await settled(betweenId);
    const pending = await tasks.createTalk({
      title: "pending between",
      description: "waiting",
      agentProfileId: a.id,
      requesterSessionId: betweenId,
      workspaceId,
      chain: `${betweenId}:pending`,
      chainDepth: 1,
    });
    const rewoundBetween = await rewind.rewind(betweenId, {
      retractedUserMessageId: retracted.messageId,
    });
    const betweenChild = rewoundBetween.newSessionId;
    expect((await tasks.get(pending.id)).status).toBe("cancelled");
    expect(
      (await sessions.getSession(betweenChild)).room?.members
    ).toEqual([a.id]);
    expect(sessions.isTurnRunning(betweenId)).toBe(false);
    expect(sessions.isTurnRunning(betweenChild)).toBe(false);
    const childTalks = (await tasks.list({ kinds: ["talk"] })).filter(
      (task) => task.requesterSessionId === betweenChild
    );
    expect(childTalks).toHaveLength(0);
  });

  const sendWithMock = async (
    roomId: string,
    content: string
  ): Promise<void> => {
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(roomId)}/messages`,
      { content }
    );
    expect(sent.status, sent.text).toBe(201);
  };
});
