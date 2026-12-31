/**
 * @module harness/tests/integration/core/task/task-room.test
 * @summary A room in the real server: the agents answer in turn, read what was said,
 * call one another, fail, are stopped and recover after a restart.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { DEFAULT_ENABLED_PLUGINS } from "../../../../src/backend/core/config";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { LlmRequest } from "../../../../src/backend/core/llm/LlmService";
import type { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { TaskService } from "../../../../src/backend/core/task/TaskService";
import type { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { TaskView } from "../../../../src/backend/core/task/types";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  bootHarness,
  request,
  serverUrl,
} from "../../server/server-support";
import { removeDir, sleep, waitFor } from "../../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const root = mkdtempSync(join(tmpdir(), "harness-task-room-"));
const workspaceRoot = join(root, "workspace-root");
const harnessHome = join(root, "home");
for (const dir of [workspaceRoot, harnessHome]) mkdirSync(dir, { recursive: true });

const TOKEN = "task-room-token";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

describe("a room in the server", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let mock: MockLlmService;
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let tasks: TaskService;
  let flow: TaskFlowService;
  let workspaceId: string;
  let counter = 0;
  const requests: Array<{ text: string; tools: string[] }> = [];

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

  function textOf(message: any): string {
    if (typeof message?.content === "string") return message.content;
    if (!Array.isArray(message?.content)) return "";
    return message.content
      .map((block: any) => (typeof block?.text === "string" ? block.text : ""))
      .join("");
  }

  async function newProfile(prefix: string, extra: Record<string, unknown> = {}): Promise<any> {
    counter += 1;
    const name = `${prefix} ${counter}`;
    return profiles.create({
      name,
      description: `${prefix} description`,
      persona: `${prefix.toUpperCase()}_${counter}_PERSONA`,
      provider: "mock",
      model: "mock-model",
      tools: [],
      ...extra,
    });
  }

  async function newRoom(members: string[], title = "New room"): Promise<any> {
    const created = await call("POST", "/rooms", { workspaceId, title });
    expect(created.status, created.text).toBe(201);
    const room = created.body;
    if (members.length) {
      const patched = await call("PATCH", `/rooms/${room.sessionId}`, {
        add: members,
      });
      expect(patched.status, patched.text).toBe(200);
    }
    return room;
  }

  async function send(roomId: string, content: string): Promise<any> {
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(roomId)}/messages`,
      { content }
    );
    expect(sent.status, sent.text).toBe(201);
    return sent.body;
  }

  const history = async (sessionId: string): Promise<any[]> =>
    sessions.history(sessionId);

  const talksOf = async (roomId: string): Promise<TaskView[]> =>
    (await tasks.list({ kinds: ["talk"] })).filter(
      (task) => task.requesterSessionId === roomId
    );

  const settled = async (roomId: string, count: number): Promise<void> => {
    await waitFor(
      async () => {
        const talks = await talksOf(roomId);
        const open = talks.filter(
          (task) => task.status !== "done" && task.status !== "cancelled"
        );
        const due = talks.filter((task) => task.notice === "due");
        const events = await history(roomId);
        const starts = events.filter((event) => event.type === "turn/start");
        const ends = events.filter((event) => event.type === "turn/end");
        return open.length === 0 && due.length === 0 && talks.length >= count
          ? { done: starts.length === ends.length, ends: ends.length }
          : { done: false, ends: -1 };
      },
      (value) => value.done,
      60_000,
      50
    );
  };

  const answers = async (roomId: string): Promise<any[]> =>
    (await history(roomId)).filter(
      (event) => event.type === "assistant/message"
    );

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "task-room" },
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
    const bus = Service.get<EventBus>("harness-event-bus");
    bus.register("agent/request", "serial", (payload: LlmRequest) => {
      requests.push({
        text: (payload.messages ?? [])
          .filter((message) => message.role === "user")
          .map(textOf)
          .join("\n"),
        tools: (payload.tools ?? []).map((tool) => tool.name),
      });
      return undefined;
    });
    const dir = join(root, `workspace-${Date.now()}`);
    mkdirSync(dir, { recursive: true });
    const created = await call("POST", "/workspaces", {
      path: dir,
      title: "main",
    });
    expect(created.status, created.text).toBe(201);
    workspaceId =
      created.body.workspace?.workspaceId ?? created.body.workspaceId;
  });

  afterEach(async () => {
    const client = mock.mockClient as unknown as {
      responses?: unknown[];
      cursor?: number;
    };
    if (client.responses) client.responses.length = 0;
    if (typeof client.cursor === "number") client.cursor = 0;
    requests.length = 0;
    await call("PUT", "/agents/settings", { chainDepth: 4 });
    await sleep(20);
  });

  afterAll(async () => {
    delete process.env.HARNESS__AUTH__TOKEN;
    await server?.close();
    await removeDir(root);
  });

  it("each one named answers in turn", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    mock.enqueue({ text: "first answer" });
    mock.enqueue({ text: "second answer" });
    await send(room.sessionId, `@agent:alpha-${counter - 1} @agent:beta-${counter} go`);
    await settled(room.sessionId, 2);
    const list = await answers(room.sessionId);
    expect(list.map((event) => event.payload.message.content[0].text)).toEqual([
      "first answer",
      "second answer",
    ]);
    expect(list[0].payload.source.agentProfileId).toBe(a.id);
    expect(list[1].payload.source.agentProfileId).toBe(b.id);
    const events = await history(room.sessionId);
    expect(events.filter((event) => event.type === "turn/start")).toHaveLength(2);
    expect(events.filter((event) => event.type === "turn/end")).toHaveLength(2);
    expect(events.some((event) => event.type === "user/message")).toBe(true);
    const second = requests.find((entry) => entry.text.includes("first answer"));
    expect(second).toBeTruthy();
  });

  it("nobody named: the first member answers", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([b.id, a.id]);
    mock.enqueue({ text: "from the first" });
    await send(room.sessionId, "hello room");
    await settled(room.sessionId, 1);
    const list = await answers(room.sessionId);
    expect(list).toHaveLength(1);
    expect(list[0].payload.source.agentProfileId).toBe(b.id);
    const stored = await sessions.getSession(room.sessionId);
    expect(stored.title).toBe("hello room");
  });

  it("one agent calls another, and the depth limit becomes a notice", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    const bName = `@agent:beta-${counter}`;
    mock.enqueue({ text: `calling ${bName}` });
    mock.enqueue({ text: "called answer" });
    await send(room.sessionId, `@agent:alpha-${counter - 1} start`);
    await settled(room.sessionId, 2);
    const list = await answers(room.sessionId);
    expect(list.map((event) => event.payload.source.agentProfileId)).toEqual([
      a.id,
      b.id,
    ]);
    const talks = await talksOf(room.sessionId);
    expect(talks).toHaveLength(2);
    const called = talks.find((talk) => talk.agentProfileId === b.id);
    expect(called?.chainDepth).toBe(2);

    const limited = await call("PUT", "/agents/settings", { chainDepth: 1 });
    expect(limited.status, limited.text).toBe(200);
    mock.enqueue({ text: `again ${bName}` });
    await send(room.sessionId, `@agent:alpha-${counter - 1} again`);
    await settled(room.sessionId, 3);
    const events = await history(room.sessionId);
    const notice = events.find(
      (event) =>
        event.type === "user/message" &&
        event.payload?.source?.kind === "task" &&
        String(event.payload?.content ?? "").includes("line of requests")
    );
    expect(notice).toBeTruthy();
    expect((await talksOf(room.sessionId)).length).toBe(3);
  });

  it("two messages while one answers wait their turn", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    mock.enqueue({ text: "slow first", delayMs: 500 });
    mock.enqueue({ text: "second message answer" });
    await send(room.sessionId, `@agent:alpha-${counter - 1} one`);
    await send(room.sessionId, `@agent:beta-${counter} two`);
    await settled(room.sessionId, 2);
    const talks = await talksOf(room.sessionId);
    const inProgress = talks.filter((talk) => talk.status === "in_progress");
    expect(inProgress).toHaveLength(0);
    const events = await history(room.sessionId);
    const starts = events.filter((event) => event.type === "turn/start");
    const ends = events.filter((event) => event.type === "turn/end");
    expect(starts).toHaveLength(2);
    expect(ends).toHaveLength(2);
    for (let index = 1; index < starts.length; index += 1) {
      expect(starts[index].seq).toBeGreaterThan(ends[index - 1].seq);
    }
  });

  it("one fails three times and the next answers", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    mock.enqueue({ error: "first boom" });
    mock.enqueue({ error: "second boom" });
    mock.enqueue({ error: "third boom" });
    mock.enqueue({ text: "the next one" });
    await send(room.sessionId, `@agent:alpha-${counter - 1} @agent:beta-${counter} try`);
    await settled(room.sessionId, 2);
    const events = await history(room.sessionId);
    const failed = events.find(
      (event) =>
        event.type === "turn/end" && event.payload?.status === "failed"
    );
    expect(failed).toBeTruthy();
    expect(failed.payload.error.name).toBe("RoomAnswerError");
    expect(String(failed.payload.error.message)).toContain("third boom");
    const list = await answers(room.sessionId);
    expect(list).toHaveLength(1);
    expect(list[0].payload.source.agentProfileId).toBe(b.id);
  });

  it("an agent of the room that was deleted", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    await profiles.remove(a.id);
    mock.enqueue({ text: "still here" });
    await send(room.sessionId, `@agent:alpha-${counter - 1} @agent:beta-${counter} hi`);
    await settled(room.sessionId, 1);
    const list = await answers(room.sessionId);
    expect(list).toHaveLength(1);
    expect(list[0].payload.source.agentProfileId).toBe(b.id);

    const gone = await newProfile("gamma");
    const empty = await newRoom([gone.id]);
    await profiles.remove(gone.id);
    const before = (await history(empty.sessionId)).length;
    const refused = await call(
      "POST",
      `/sessions/${encodeURIComponent(empty.sessionId)}/messages`,
      { content: "nobody" }
    );
    expect(refused.status).toBe(404);
    expect(refused.text).toContain("This agent does not exist any more");
    expect((await history(empty.sessionId)).length).toBe(before);
  });

  it("a paused agent is refused before the message is stored", async () => {
    const a = await newProfile("alpha");
    const room = await newRoom([a.id]);
    await profiles.pause(a.id, "test pause");
    const before = (await history(room.sessionId)).length;
    const refused = await call(
      "POST",
      `/sessions/${encodeURIComponent(room.sessionId)}/messages`,
      { content: "hello" }
    );
    expect(refused.status).toBe(409);
    expect((await history(room.sessionId)).length).toBe(before);
    await profiles.resume(a.id);
  });

  it("the stop ends the round while one answers", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    mock.enqueue({ text: "never seen", delayMs: 1500 });
    await send(room.sessionId, `@agent:alpha-${counter - 1} @agent:beta-${counter} long`);
    await waitFor(
      async () => (await talksOf(room.sessionId)).length,
      (value) => value === 2,
      15_000,
      25
    );
    await waitFor(
      () => sessions.isTurnRunning(room.sessionId),
      (value) => value === true,
      15_000,
      25
    );
    const cancelled = await call(
      "POST",
      `/sessions/${encodeURIComponent(room.sessionId)}/turns/current/cancel`,
      {}
    );
    expect(cancelled.status, cancelled.text).toBe(201);
    await waitFor(
      () => sessions.isTurnRunning(room.sessionId),
      (value) => value === false,
      15_000,
      25
    );
    const events = await history(room.sessionId);
    const ends = events.filter(
      (event) => event.type === "turn/end" && event.payload?.status === "cancelled"
    );
    expect(ends).toHaveLength(1);
    expect(
      (await talksOf(room.sessionId)).every(
        (talk) => talk.status === "cancelled"
      )
    ).toBe(true);
  });

  it("the first answer is in the room before the second agent starts", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    mock.enqueue({ text: "answer A" });
    mock.enqueue({ text: "answer B" });
    await send(room.sessionId, `@agent:alpha-${counter - 1} @agent:beta-${counter} go`);
    await settled(room.sessionId, 2);
    const events = await history(room.sessionId);
    const firstAnswer = events.find(
      (event) =>
        event.type === "assistant/message" &&
        event.payload?.source?.agentProfileId === a.id
    );
    const bTalk = (await talksOf(room.sessionId)).find(
      (talk) => talk.agentProfileId === b.id
    );
    const secondStart = events.find(
      (event) =>
        event.type === "turn/start" &&
        event.payload?.turnId === `room-${bTalk?.id}`
    );
    expect(firstAnswer).toBeTruthy();
    expect(secondStart).toBeTruthy();
    expect(firstAnswer.seq).toBeLessThan(secondStart.seq);
  });

  it("an agent taken out ends its answer and is called no more", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    mock.enqueue({ text: "later", delayMs: 800 });
    await send(room.sessionId, `@agent:alpha-${counter - 1} go`);
    await waitFor(
      () => sessions.isTurnRunning(room.sessionId),
      (value) => value === true,
      15_000,
      25
    );
    const patched = await call("PATCH", `/rooms/${room.sessionId}`, {
      remove: [a.id],
    });
    expect(patched.status, patched.text).toBe(200);
    await sleep(1200);
    expect(sessions.isTurnRunning(room.sessionId)).toBe(false);
    const stored = await sessions.getSession(room.sessionId);
    expect(stored.room?.members).toEqual([b.id]);
    requests.length = 0;
    mock.enqueue({ text: `asking @agent:alpha-${counter - 1}` });
    await send(room.sessionId, `@agent:beta-${counter} again`);
    await settled(room.sessionId, 2);
    const talks = await talksOf(room.sessionId);
    expect(talks.filter((talk) => talk.agentProfileId === a.id)).toHaveLength(1);
    expect(talks.filter((talk) => talk.agentProfileId === b.id)).toHaveLength(1);
  });

  it("the same agent reads only what was new", async () => {
    const a = await newProfile("alpha");
    const room = await newRoom([a.id]);
    mock.enqueue({ text: "first reply" });
    await send(room.sessionId, `@agent:alpha-${counter} FIRST_UNIQUE_TOKEN`);
    await settled(room.sessionId, 1);
    mock.enqueue({ text: "second reply" });
    await send(room.sessionId, `@agent:alpha-${counter} SECOND_UNIQUE_TOKEN`);
    await settled(room.sessionId, 2);
    const talks = await talksOf(room.sessionId);
    expect(talks).toHaveLength(2);
    const [first, second] = [...talks].sort(
      (left, right) => left.createdAt - right.createdAt
    );
    expect(first.runId).toBeTruthy();
    expect(second.runId).toBe(first.runId);
    const prompts = (await history(second.runId!))
      .filter(
        (event) =>
          event.type === "user/message" &&
          typeof event.payload?.content === "string" &&
          String(event.payload.content).includes("What was said since")
      )
      .map((event) => String(event.payload.content));
    const lastPrompt = prompts[prompts.length - 1] ?? "";
    expect(lastPrompt).toContain("SECOND_UNIQUE_TOKEN");
    expect(lastPrompt).not.toContain("FIRST_UNIQUE_TOKEN");
    expect(lastPrompt).not.toContain("first reply");
  });

  it("two messages of the same agent while another answers answer once", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    mock.enqueue({ text: "slow beta", delayMs: 600 });
    mock.enqueue({ text: "one answer for both lines" });
    await send(room.sessionId, `@agent:beta-${counter} hold`);
    await sleep(100);
    await send(room.sessionId, `@agent:alpha-${counter - 1} ONE_LINE`);
    await send(room.sessionId, `@agent:alpha-${counter - 1} TWO_LINE`);
    await settled(room.sessionId, 3);
    await sleep(200);
    const talks = await talksOf(room.sessionId);
    expect(talks).toHaveLength(3);
    const alphaTalks = talks.filter((talk) => talk.agentProfileId === a.id);
    expect(alphaTalks).toHaveLength(2);
    const list = await answers(room.sessionId);
    expect(list).toHaveLength(2);
    const events = await history(room.sessionId);
    const starts = events.filter((event) => event.type === "turn/start");
    expect(starts).toHaveLength(2);
    const laterAlpha = alphaTalks.find((talk) => !talk.runId);
    expect(laterAlpha).toBeTruthy();
    expect(
      starts.some(
        (event) => event.payload?.turnId === `room-${laterAlpha!.id}`
      )
    ).toBe(false);
    const prompts = (await history(alphaTalks.find((talk) => talk.runId)!.runId!))
      .filter(
        (event) =>
          event.type === "user/message" &&
          typeof event.payload?.content === "string" &&
          String(event.payload.content).includes("What was said since")
      )
      .map((event) => String(event.payload.content));
    const firstPrompt = prompts[0] ?? "";
    expect(firstPrompt).toContain("ONE_LINE");
    expect(firstPrompt).toContain("TWO_LINE");
  });

  it("an agent changed between two messages has a new conversation and reads the last lines", async () => {
    const a = await newProfile("alpha");
    const room = await newRoom([a.id]);
    mock.enqueue({ text: "reply one" });
    await send(room.sessionId, `@agent:alpha-${counter} EARLIER_LINE`);
    await settled(room.sessionId, 1);
    await profiles.update(a.id, { description: "changed between messages" });
    mock.enqueue({ text: "reply two" });
    await send(room.sessionId, `@agent:alpha-${counter} LATER_LINE`);
    await settled(room.sessionId, 2);
    const talks = await talksOf(room.sessionId);
    const [first, second] = [...talks].sort(
      (left, right) => left.createdAt - right.createdAt
    );
    expect(second.runId).toBeTruthy();
    expect(second.runId).not.toBe(first.runId);
    const work = JSON.stringify(await history(second.runId!));
    expect(work).toContain("LATER_LINE");
    expect(work).toContain("EARLIER_LINE");
  });

  it("the team of an agent does not matter in a room", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta", { askCode: true });
    const hierarchies = Service.get<AgentHierarchyService>(
      "harness-agent-hierarchies"
    );
    await hierarchies.create({
      name: "room team",
      rootAgentId: a.id,
      nodes: [{ agentProfileId: b.id, parentAgentProfileId: a.id }],
    });
    const room = await newRoom([a.id, b.id]);
    mock.enqueue({ text: "team ignored" });
    await send(room.sessionId, `@agent:beta-${counter} hi`);
    await settled(room.sessionId, 1);
    const list = await answers(room.sessionId);
    expect(list).toHaveLength(1);
    expect(list[0].payload.source.agentProfileId).toBe(b.id);
    const asked = requests.find((entry) =>
      entry.text.includes("You are beta")
    );
    expect(asked).toBeTruthy();
    expect(asked?.tools).not.toContain("task_talk");
    expect(asked?.tools).toContain("task_code");
  });

  it("the answer comes after a restart", async () => {
    const a = await newProfile("alpha");
    const room = await newRoom([a.id]);
    const roomId = room.sessionId;
    const open = async (id: string): Promise<any> => {
      const talk = await tasks.createTalk({
        title: "restart talk",
        description: "please answer",
        agentProfileId: a.id,
        requesterSessionId: roomId,
        workspaceId,
        chain: `${roomId}:${id}`,
        chainDepth: 1,
      });
      await tasks.say(
        {
          id: `room-open-${talk.id}`,
          taskId: talk.id,
          kind: "status",
          author: "program",
          text: "Opened by the room",
          facts: { roomMessage: id },
        }
      );
      await sessions.append(roomId, "user/message", {
        id,
        role: "user",
        content: `line ${id}`,
      });
      return talk;
    };
    const internal = flow as unknown as {
      beginRoomTurn: (...args: any[]) => Promise<void>;
      deliverInRoom: (...args: any[]) => Promise<void>;
      roomTurns: Map<string, { release: () => void }>;
    };

    // Stopped before the run began: nothing is written and the notice settles.
    const before = await tasks.createTalk({
      title: "never began",
      description: "x",
      agentProfileId: a.id,
      requesterSessionId: roomId,
      workspaceId,
      chain: `${roomId}:none`,
      chainDepth: 1,
    });
    await tasks.say({
      id: `end-${before.id}`,
      taskId: before.id,
      kind: "report",
      author: "program",
      text: "The agent failed: stopped.",
    });
    await tasks.settle(before.id, {
      status: "done",
      endedBy: "failed",
      holder: null,
      waiting: null,
      notice: "due",
    });
    await flow.wake(roomId);
    const eventsBefore = await history(roomId);
    expect(
      eventsBefore.some(
        (event) => event.payload?.turnId === `room-${before.id}`
      )
    ).toBe(false);
    expect((await tasks.get(before.id)).notice).toBe("sent");

    // Stopped during the answer: the missing answer end is written once.
    const during = await open("m-during");
    const session = await sessions.createSession({
      title: "during run",
      model: "mock-model",
      workspaceId,
      agentProfileId: a.id,
      taskId: during.id,
    });
    await tasks.settle(during.id, {
      sessionId: session.sessionId,
      status: "in_progress",
    });
    await internal.beginRoomTurn(roomId, await tasks.get(during.id), "m-during");
    const turn = await tasks.get(during.id);
    const turnId = `room-${turn.id}`;
    await tasks.say(
      {
        id: `report-during`,
        taskId: turn.id,
        kind: "report",
        author: a.id,
        text: "answer after restart",
      }
    );
    await tasks.settle(turn.id, {
      status: "done",
      holder: null,
      waiting: null,
      notice: "due",
    });
    const held = internal.roomTurns.get(roomId);
    internal.roomTurns.clear();
    held?.release();
    await flow.recover();
    let events = await history(roomId);
    expect(events.filter((event) => event.type === "turn/start" && event.payload?.turnId === turnId)).toHaveLength(1);
    expect(events.filter((event) => event.type === "assistant/message" && event.payload?.turnId === turnId)).toHaveLength(1);
    expect(events.filter((event) => event.type === "turn/end" && event.payload?.turnId === turnId)).toHaveLength(1);

    // After the end was stored: another wake writes nothing more.
    await tasks.settle(turn.id, { notice: "due" });
    await flow.wake(roomId);
    events = await history(roomId);
    expect(events.filter((event) => event.type === "assistant/message" && event.payload?.turnId === turnId)).toHaveLength(1);
    expect(events.filter((event) => event.type === "turn/end" && event.payload?.turnId === turnId)).toHaveLength(1);
  });

  it("the stop between two answers ends the next one before it starts", async () => {
    const a = await newProfile("alpha");
    const b = await newProfile("beta");
    const room = await newRoom([a.id, b.id]);
    const pending = await tasks.createTalk({
      title: "pending talk",
      description: "waits its turn",
      agentProfileId: a.id,
      requesterSessionId: room.sessionId,
      workspaceId,
      chain: `${room.sessionId}:pending`,
      chainDepth: 1,
    });
    const before = (await history(room.sessionId)).filter(
      (event) => event.type === "turn/start"
    ).length;
    const cancelled = await call(
      "POST",
      `/sessions/${encodeURIComponent(room.sessionId)}/turns/current/cancel`,
      {}
    );
    expect(cancelled.status, cancelled.text).toBe(201);
    expect(cancelled.body.cancelled).toBe(true);
    expect((await tasks.get(pending.id)).status).toBe("cancelled");
    await sleep(200);
    const events = await history(room.sessionId);
    expect(
      events.filter((event) => event.type === "turn/start").length
    ).toBe(before);
    expect(sessions.isTurnRunning(room.sessionId)).toBe(false);
  });

  it("code asked in a room is a card, and its end is a notice", async () => {
    const a = await newProfile("alpha", { askCode: true });
    const room = await newRoom([a.id]);
    mock.enqueue({
      toolCalls: [
        {
          id: "code-call-1",
          name: "task_code",
          arguments: JSON.stringify({
            title: "Change the file",
            description: "Change the file and say what changed",
          }),
        },
      ],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "asked for the change" });
    await send(room.sessionId, `@agent:alpha-${counter} change it`);
    await settled(room.sessionId, 1);
    const cards = await waitFor(
      async () =>
        (await tasks.list({ kinds: ["code"] })).filter(
          (task) => task.requesterSessionId === room.sessionId
        ),
      (list) => list.length === 1,
      30_000,
      50
    );
    const card = cards[0];
    expect(card.title).toBe("Change the file");
    await flow.cancel({ sessionId: room.sessionId }, {
      taskId: card.id,
      reason: "test",
    } as any).catch(() => undefined);
    await tasks.transition(card.id, "cancelled").catch(() => undefined);
    await tasks.settle(card.id, { notice: "due" });
    await flow.wake(room.sessionId);
    const events = await history(room.sessionId);
    const notice = events.find(
      (event) =>
        event.type === "user/message" &&
        event.payload?.source?.kind === "task" &&
        String(event.payload?.content ?? "").includes("Change the file")
    );
    expect(notice).toBeTruthy();
  });
});
